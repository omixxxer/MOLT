import { colorFamily } from '../ai/colors'
import { suggestUsage } from '../ai/usageRules'
import { matchLabel } from '../ml/taxonomy'
import { dressLevels, type DressLevel, type Garment, type GarmentRole, type Outfit, type OutfitFeedback, type OutfitFeedbackType, type Season, type UserPreferences } from '../types/domain'

// The outfit engine: scores a set of garments the way someone dressing would look at it (does it suit the plan, will
// I be warm enough, do the colours go together, have I just worn it, do I like it), searches the wardrobe for the best
// sets, and answers which garment goes best in a slot of the outfit being put together. Everything runs on the device.

export type OutfitTemplate = 'Diario' | 'Arreglado' | 'Formal' | 'Deportivo' | 'Frío y capas' | 'Calor y pocas capas'

export interface OutfitContext {
  occasion: string
  desiredStyle?: string
  temperatureCelsius?: number
  /** The day's range: a warm afternoon can have a cool morning. */
  temperatureLow?: number
  temperatureHigh?: number
  weatherConditions?: string[]
  /** The season now, for when there is no forecast: no shorts in November just because the weather is unknown. */
  season?: Season
  includeGarmentIds?: string[]
  excludeGarmentIds?: string[]
}

export interface OutfitCandidate {
  garments: Garment[]
  score: number
  scores: {
    occasion: number
    visualStyle: number
    thermal: number
    preference: number
    rotation: number
  }
  /** Why this outfit, in the user's words; only what is true of it. */
  explanation: string[]
  /** What may not work, such as being too warm for the day. */
  warnings: string[]
}

/** Garments worn on a day. */
export interface WearEvent {
  garmentIds: string[]
  at: string
  /** Not worn: planned for a day near the one being dressed (see wearAround). */
  planned?: boolean
}

export interface OutfitGenerationOptions {
  preferences?: UserPreferences
  /** Outfits just proposed, most recent first, so a trip does not repeat itself. */
  recentOutfits?: Outfit[]
  feedback?: OutfitFeedback[]
  /** What has been worn, to rest what was worn lately and bring back what has been forgotten. */
  wear?: WearEvent[]
  limit?: number
  /** Combinations not to propose (outfitKey), so asking again gives other ones. */
  skip?: Set<string>
  /** A different seed gives a slightly different order among similar outfits: today's is not yesterday's. */
  seed?: string
  now?: Date
}

export const OUTFIT_SCORE_WEIGHTS = {
  occasion: 0.25,
  visualStyle: 0.25,
  thermal: 0.25,
  preference: 0.13,
  rotation: 0.12
} as const

const TEMPLATE_LEVEL: Record<OutfitTemplate, DressLevel | undefined> = {
  Diario: 'Diario',
  Arreglado: 'Arreglado',
  Formal: 'Formal',
  Deportivo: 'Deportivo',
  'Frío y capas': undefined,
  'Calor y pocas capas': undefined
}

// The garments of each role that enter the search, chosen by rankForRole; the rest wait their turn. Their product,
// about 1800 combinations, keeps generating instant on a phone with any wardrobe.
const MAX_PER_ROLE: Record<GarmentRole, number> = { Top: 7, Bottom: 7, 'Una pieza': 7, Capa: 3, Calzado: 3, Accesorio: 2, Joya: 3 }
const MAX_RESULTS = 5
const DAY = 86_400_000
const FEEDBACK_HALF_LIFE_DAYS = 60
/** The same clothes are not proposed again within these days, as long as something else suits about as well. */
const REPEAT_DAYS = 7
/** How many points worse something else may be and still be preferred to repeating: not going cold for a change. */
const REPEAT_COST = 5

// Scoring an outfit compares the same few words (colours, styles, conditions) thousands of times per search: each is
// normalised once. The texts come from the wardrobe and the weather, so the cache stays small.
const normalized = new Map<string, string>()

function normalize(value: string) {
  let result = normalized.get(value)
  if (result === undefined) {
    result = value.toLocaleLowerCase('es').normalize('NFD').replace(/[̀-ͯ]/g, '').trim()
    if (normalized.size > 5000) normalized.clear()
    normalized.set(value, result)
  }
  return result
}

function isAvailable(garment: Garment) {
  return garment.availability !== 'laundry' && garment.availability !== 'unavailable'
}

// Warmth

/** How much each type of garment warms, in rough units: a T-shirt is 1, a down jacket 5. */
const WARMTH: Record<string, number> = {
  'camiseta-tirantes': 0.5, top: 0.6, camiseta: 1, polo: 1.2, blusa: 1.2, 'prenda-deportiva': 1, 'camiseta-manga-larga': 1.5, camisa: 1.5,
  sudadera: 3, 'sudadera-capucha': 3.2, jersey: 3.5,
  'pantalon-corto': 0.5, falda: 1, leggings: 1.2, medias: 0.8, vaqueros: 2, pantalon: 2, 'pantalon-chandal': 2.2,
  vestido: 1.5, mono: 2,
  chaleco: 1.5, chubasquero: 1.5, cardigan: 1.8, blazer: 2, chaqueta: 2.5, abrigo: 4.5, plumifero: 5,
  chanclas: 0, sandalias: 0, zuecos: 0.3, tacones: 0.3, zapatillas: 0.4, zapatos: 0.4, botas: 0.8,
  bufanda: 0.5, gorro: 0.4
}
const WARMTH_BY_ROLE: Record<GarmentRole, number> = { Top: 1.5, Bottom: 2, 'Una pieza': 1.8, Capa: 2.5, Calzado: 0.4, Accesorio: 0, Joya: 0 }
const WARM_FIBRES = /lana|cachemira|alpaca|mohair|plumón|pluma/i
const COOL_FIBRES = /lino|seda/i
const OPEN_SHOES = new Set(['sandalias', 'chanclas'])
const RAIN_LAYERS = new Set(['chubasquero', 'abrigo', 'plumifero'])

// The same for the taxonomy id of each subcategory, read several times per outfit.
const subcategoryIds = new Map<string, string | null>()

function subcategoryId(garment: Garment) {
  let id = subcategoryIds.get(garment.subcategory)
  if (id === undefined) {
    id = matchLabel('subcategory', garment.subcategory)
    if (subcategoryIds.size > 5000) subcategoryIds.clear()
    subcategoryIds.set(garment.subcategory, id)
  }
  return id
}

// Tops in layers: a T-shirt (or a top) under a jumper, a sweatshirt or an open shirt. The outfit stays a list of
// garments; which top is under comes from their types.
/** From this temperature down, a T-shirt under a jumper is proposed even if it adds a little too much warmth. */
const COLD_FOR_LAYERS = 12
/** How much warmth score a T-shirt underneath may cost in that weather: about 0.7 units of warmth too many. */
const LAYERING_COST = 12

/**
 * Weather for layers: 12 °C or less, or autumn and winter when there is no forecast (autumn dresses for 15 °C, but
 * its mornings and evenings are cool, and a T-shirt under a sweatshirt is how it is worn).
 */
function layeringWeather(context: OutfitContext) {
  if (context.occasion === 'Frío y capas') return true
  if (context.temperatureCelsius === undefined && (context.season === 'Otoño' || context.season === 'Invierno')) return true
  const temperature = dressingTemperature(context)
  return temperature !== undefined && temperature <= COLD_FOR_LAYERS
}
const UNDER_TOPS = new Set(['camiseta', 'camiseta-manga-larga', 'camiseta-tirantes', 'top'])
// A jacket worn as a top («Parte superior · Chaqueta») goes over a T-shirt too.
const OVER_TOPS = new Set(['jersey', 'sudadera', 'sudadera-capucha', 'camisa', 'chaqueta'])

/** Layers that are jackets themselves: none of them goes over a jacket worn as a top. */
const JACKET_LAYERS = new Set(['chaqueta', 'blazer', 'cardigan', 'chaleco'])

/** A jacket worn as a top («Parte superior · Chaqueta»): a top for the outfit, never its coat. */
export function isJacketTop(garment: Garment): boolean {
  return garment.role === 'Top' && subcategoryId(garment) === 'chaqueta'
}

/** A top that can be worn under another (a T-shirt). */
export function goesUnder(garment: Garment): boolean {
  return garment.role === 'Top' && UNDER_TOPS.has(subcategoryId(garment) ?? '')
}

/** A top that can go over a T-shirt (a jumper, a sweatshirt, a shirt). */
export function goesOver(garment: Garment): boolean {
  return garment.role === 'Top' && OVER_TOPS.has(subcategoryId(garment) ?? '')
}

/** The tops of an outfit: the one seen (`outer`) and, when there is one, the T-shirt under it. */
export function topLayers(garments: Garment[]): { outer?: Garment; under?: Garment } {
  const tops = garments.filter((garment) => garment.role === 'Top')
  if (tops.length < 2) return { outer: tops[0] }
  const under = tops.find(goesUnder)
  const outer = tops.find((top) => top !== under && goesOver(top))
  return outer && under ? { outer, under } : { outer: tops[0] }
}

function warmth(garment: Garment) {
  const base = WARMTH[subcategoryId(garment) ?? ''] ?? WARMTH_BY_ROLE[garment.role]
  const fibres = garment.composition ?? ''
  return base + (WARM_FIBRES.test(fibres) ? 0.5 : COOL_FIBRES.test(fibres) ? -0.3 : 0)
}

/** The warmth to wear at a temperature: about a T-shirt and shorts at 30 °C, a coat over a jumper at 0 °C. */
function warmthNeeded(temperature: number) {
  return Math.max(1.2, 9 - temperature * 0.25)
}

/** The temperature to dress for: the forecast, or what the plan or the season suggest. */
function dressingTemperature(context: OutfitContext): number | undefined {
  if (context.occasion === 'Frío y capas') return Math.min(context.temperatureCelsius ?? 5, 8)
  if (context.occasion === 'Calor y pocas capas') return Math.max(context.temperatureCelsius ?? 28, 25)
  if (context.temperatureCelsius !== undefined) return context.temperatureCelsius
  return context.season ? { Invierno: 8, Primavera: 17, Otoño: 15, Verano: 27 }[context.season] : undefined
}

function hasRain(context: OutfitContext) {
  return (context.weatherConditions ?? []).some((condition) => /lluvia|llovizna|chubasco|tormenta|nieve/.test(normalize(condition)))
}

/** How warm the outfit is to wear: on a day that cools down a layer spends most of the day in the hand. */
function wornWarmth(garments: Garment[], context: OutfitContext) {
  const carried = coolsDown(context) ? 0.3 : 1
  // A T-shirt under a jumper is a thin layer, covered: half of what it warms on its own.
  const under = topLayers(garments).under
  return garments.reduce((sum, garment) => sum + warmth(garment) * (garment.role === 'Capa' ? carried : garment === under ? 0.5 : 1), 0)
}

/**
 * How much warmer (positive) or colder than needed the outfit is. In weather for layers, a T-shirt under a jumper is
 * how it is worn, not too much: it adds what is missing and never makes the outfit too warm.
 */
function warmthDifference(garments: Garment[], context: OutfitContext, temperature: number) {
  const difference = wornWarmth(garments, context) - warmthNeeded(temperature)
  const under = topLayers(garments).under
  if (!under || difference <= 0 || !layeringWeather(context)) return difference
  return Math.max(0, difference - warmth(under) * 0.5)
}

function thermalScore(garments: Garment[], context: OutfitContext) {
  const temperature = dressingTemperature(context)
  let score = 72
  if (temperature !== undefined) {
    const difference = warmthDifference(garments, context, temperature)
    // Being cold is worse than being warm: a layer can come off. Warmth that is no more than what a layer adds (a
    // jacket over a T-shirt) is the lightest case: take the jacket off and it fits.
    const removable = Math.max(0, ...garments.filter((garment) => garment.role === 'Capa').map(warmth))
    score = 100 - (difference < 0
      ? -difference * 24
      : Math.min(difference, removable) * 9 + Math.max(0, difference - removable) * 18)
  }
  if (hasRain(context)) {
    if (garments.some((garment) => RAIN_LAYERS.has(subcategoryId(garment) ?? ''))) score += 8
    if (garments.some((garment) => OPEN_SHOES.has(subcategoryId(garment) ?? ''))) score -= 20
  }
  const signals = (context.weatherConditions ?? []).map(normalize)
  if (signals.some((condition) => condition.includes('viento'))) score += garments.some((garment) => garment.role === 'Capa') ? 8 : -8
  if (coolsDown(context)) score += garments.some((garment) => garment.role === 'Capa') ? 6 : -6
  return Math.max(0, Math.min(100, score))
}

/** A day that starts or ends cool even if it warms up: something to take off beats being cold. */
function coolsDown(context: OutfitContext) {
  const { temperatureLow: low, temperatureHigh: high } = context
  return low !== undefined && high !== undefined && low <= 14 && high - low >= 7
}

// The occasion is what the user asked for: «Frío y capas» on a hot day still means layers, and the other way round.
function isWarmOutfit(context: OutfitContext) {
  if (context.occasion === 'Frío y capas') return false
  return context.occasion === 'Calor y pocas capas' || (context.temperatureCelsius !== undefined && context.temperatureCelsius >= 25 && !coolsDown(context))
}

/** The season of a date (northern hemisphere). */
export function seasonOfDate(date: Date): Season {
  const month = date.getMonth()
  return month < 2 || month === 11 ? 'Invierno' : month < 5 ? 'Primavera' : month < 8 ? 'Verano' : 'Otoño'
}

/** The seasons whose clothes suit this context, or undefined when nothing says. */
function suitableSeasons(context: OutfitContext): Season[] | undefined {
  if (context.occasion === 'Frío y capas') return ['Invierno', 'Otoño']
  if (context.occasion === 'Calor y pocas capas') return ['Verano']
  const temperature = context.temperatureCelsius
  if (temperature !== undefined) {
    return temperature >= 25 ? ['Verano'] : temperature <= 8 ? ['Invierno'] : temperature < 16 ? ['Otoño', 'Primavera', 'Invierno'] : ['Primavera', 'Otoño', 'Verano']
  }
  if (context.season === 'Invierno') return ['Invierno', 'Otoño']
  if (context.season === 'Verano') return ['Verano', 'Primavera']
  return context.season ? ['Primavera', 'Otoño', context.season === 'Otoño' ? 'Invierno' : 'Verano'] : undefined
}

/** Garments only for real heat: tagged «Primavera» too, but a cool spring day is no day for them. */
const HEAT_ONLY = new Set(['pantalon-corto'])
const HEAT_FROM = 20

/**
 * Shorts are proposed from 20 °C, or in spring and summer when there is no forecast: their «Primavera» would let them
 * into a cool day of autumn (which takes spring clothes) or into November without a forecast. Pinned, they go anyway.
 */
function tooColdFor(garment: Garment, context: OutfitContext) {
  if (!HEAT_ONLY.has(subcategoryId(garment) ?? '') || context.occasion === 'Calor y pocas capas') return false
  const temperature = context.temperatureHigh ?? context.temperatureCelsius
  if (temperature !== undefined) return temperature < HEAT_FROM
  return context.season === 'Otoño' || context.season === 'Invierno'
}

/** The garment's seasons; for one saved without them, those its type suggests (a hoodie is not for summer). */
export function garmentSeasons(garment: Garment): Season[] {
  return garment.seasons.length ? garment.seasons : suggestUsage({ category: garment.category, subcategory: garment.subcategory }).seasons
}

/**
 * The seasons an outfit is for: those every garment with known seasons fits (the rule the generator follows to
 * propose it). None when its garments do not share one, as a coat with shorts.
 */
export function outfitSeasons(garments: Garment[]): Season[] {
  const known = garments.map(garmentSeasons).filter((seasons) => seasons.length)
  const all: Season[] = ['Primavera', 'Verano', 'Otoño', 'Invierno']
  return all.filter((season) => known.every((seasons) => seasons.includes(season)))
}

// Colours

// Gold and silver (jewellery, buckles) go with anything, like the neutrals; so do camel, khaki and burgundy, the
// quiet colours of a wardrobe's basics.
const NEUTRALS = new Set(['negro', 'blanco', 'gris', 'gris claro', 'beige', 'crema', 'camel', 'marron', 'azul marino', 'caqui', 'burdeos', 'dorado', 'plateado'])
const HUES: Record<string, number> = { rojo: 0, naranja: 30, mostaza: 48, amarillo: 55, verde: 130, turquesa: 180, 'azul claro': 210, azul: 215, morado: 275, lila: 285, rosa: 335 }
/** Neutrals that sit too close to look intended. */
const DULL_PAIRS = [['negro', 'azul marino'], ['negro', 'marron'], ['azul marino', 'marron']]

/** A preferred colour also takes in its shades: preferring «Rojo» includes «Burdeos», preferring «Burdeos» only that. */
function sameColor(color: string, preferred: string) {
  const wanted = normalize(preferred)
  return normalize(color) === wanted || (normalize(colorFamily(preferred)) === wanted && normalize(colorFamily(color)) === wanted)
}

function hueDistance(first: string, second: string) {
  const distance = Math.abs((HUES[first] ?? 0) - (HUES[second] ?? 0))
  return Math.min(distance, 360 - distance)
}

/** How the main colours of the garments go together, and what to say about it. */
function colorHarmony(garments: Garment[]): { score: number; reason: string } {
  const main = garments.map((garment) => normalize(garment.colors[0] ?? '')).filter(Boolean)
  if (main.length < 2) return { score: 70, reason: '' }
  const accents = main.filter((color) => !NEUTRALS.has(color))
  const distinct = [...new Set(accents)]
  // A secondary colour that picks up another garment's main one ties the outfit together.
  const echoes = garments.some((garment) => garment.colors.slice(1).some((color) => main.includes(normalize(color)) && !NEUTRALS.has(normalize(color))))
  const echo = echoes ? 4 : 0
  if (distinct.includes('multicolor')) return distinct.length === 1 && accents.length === 1 ? { score: 88, reason: 'Una prenda protagonista' } : { score: 55, reason: '' }
  if (!distinct.length) {
    const unique = new Set(main)
    const dull = DULL_PAIRS.some(([first, second]) => unique.has(first!) && unique.has(second!))
    if (dull) return { score: 70, reason: '' }
    return unique.size === 1 ? { score: 76, reason: 'Todo en un mismo tono' } : { score: 84, reason: 'Neutros que combinan' }
  }
  if (distinct.length === 1) return accents.length === 1 ? { score: 94, reason: 'Un color protagonista' } : { score: 84 + echo, reason: 'Tonos de un mismo color' }
  if (distinct.length === 2) {
    const distance = hueDistance(distinct[0]!, distinct[1]!)
    if (distance <= 45) return { score: 82 + echo, reason: 'Colores vecinos' }
    if (distance >= 150) return { score: 74 + echo, reason: 'Colores complementarios' }
    return { score: 58 + echo, reason: '' }
  }
  return { score: 44, reason: '' }
}

function styleCompatibility(garments: Garment[], desiredStyle?: string) {
  const styles = garments.flatMap((garment) => garment.styles.map(normalize))
  const defined = new Set(styles)
  // Garments without a style (a basic T-shirt, plain trousers) go with any: one styled piece among them is not a
  // clash, only different styles side by side are.
  let score = defined.size === 0 ? 72 : defined.size === 1 ? (styles.length > 1 ? 92 : 78) : styles.length > defined.size ? 84 : 66
  if (desiredStyle) {
    const target = normalize(desiredStyle)
    const known = garments.filter((garment) => garment.styles.length > 0)
    if (known.length) score = (score + known.filter((garment) => garment.styles.some((style) => normalize(style) === target)).length / known.length * 100) / 2
  }
  return score
}

/** One print with plain garments is the safe combination; the same print twice is bold, two different ones clash. */
function patternCompatibility(garments: Garment[]) {
  const patterns = garments.map((garment) => normalize(garment.pattern ?? '')).filter(Boolean)
  if (patterns.length < 2) return 68
  const prints = patterns.filter((pattern) => pattern !== 'liso')
  if (prints.length < 2) return 88
  return new Set(prints).size === 1 ? 70 : 48
}

// Occasion

/** 100 when the garment suits the level, 62 one step away (Diario for Arreglado), 35 further; 72 when unknown. */
function levelFit(garment: Garment, target: DressLevel) {
  if (!garment.dressLevels.length) return 72
  const distance = Math.min(...garment.dressLevels.map((level) => Math.abs(dressLevels.indexOf(level) - dressLevels.indexOf(target))))
  return distance === 0 ? 100 : distance === 1 ? 62 : 35
}

/** Whether the garments belong together: tracksuit bottoms and heels share no level. */
function levelCoherence(garments: Garment[]) {
  const known = garments.filter((garment) => garment.dressLevels.length)
  if (known.length < 2) return 80
  if (dressLevels.some((level) => known.every((garment) => garment.dressLevels.includes(level)))) return 96
  const lows = known.map((garment) => Math.max(...garment.dressLevels.map((level) => dressLevels.indexOf(level))))
  const highs = known.map((garment) => Math.min(...garment.dressLevels.map((level) => dressLevels.indexOf(level))))
  return Math.max(...highs) - Math.min(...lows) <= 1 ? 72 : 40
}

function occasionScore(garments: Garment[], context: OutfitContext) {
  const coherence = levelCoherence(garments)
  const target = TEMPLATE_LEVEL[context.occasion as OutfitTemplate]
  if (!target || !garments.length) return 50 + coherence * 0.45
  const fits = garments.map((garment) => levelFit(garment, target))
  // The garment that fits worst counts: one out-of-place piece spoils the outfit.
  const fit = fits.reduce((sum, value) => sum + value, 0) / fits.length * 0.6 + Math.min(...fits) * 0.4
  return fit * 0.75 + coherence * 0.25
}

// Taste

function eventWeight(event: OutfitFeedback, now: number) {
  const age = Math.max(0, now - Date.parse(event.createdAt)) / DAY
  const strength = event.type === 'saved' ? 1.2 : event.type === 'like' ? 1 : event.type === 'worn' ? 0.6 : event.type === 'dislike' ? -1 : 0
  return strength * 0.5 ** (age / FEEDBACK_HALF_LIFE_DAYS)
}

/** What the history says, worked out once per search instead of once per outfit scored. */
interface History {
  feedback: OutfitFeedback[] | undefined
  wear: WearEvent[] | undefined
  now: number
  /** The weight today of each piece of feedback that still counts. */
  weights: number[]
  /** The feedback (positions in weights) that mentions each garment. */
  eventsOf: Map<string, number[]>
  /** Feedback weight of each garment, for who enters the search. */
  byGarment: Map<string, number>
  /** Days since each garment was last worn. */
  worn: Map<string, number>
  /** Garments that rest because of a plan for a near day, rather than for being worn. */
  planned: Set<string>
  /** Combinations worn in the last two weeks. */
  recentlyWorn: Set<string>
}

// A trip plans every day with the same history (in copies of the options): the last one worked out is kept.
let lastHistory: History | undefined

function historyOf(options: OutfitGenerationOptions): History {
  const now = (options.now ?? new Date()).getTime()
  const cached = lastHistory
  // Reused while the lists are the same and, without a fixed date, for a minute.
  if (cached && cached.feedback === options.feedback && cached.wear === options.wear
    && (options.now ? cached.now === now : Math.abs(now - cached.now) < 60_000)) return cached
  const weights: number[] = []
  const eventsOf = new Map<string, number[]>()
  const byGarment = new Map<string, number>()
  for (const event of options.feedback ?? []) {
    const weight = eventWeight(event, now)
    const ids = new Set(event.garmentIds)
    for (const id of ids) byGarment.set(id, (byGarment.get(id) ?? 0) + weight * 8)
    if (!weight) continue
    for (const id of ids) {
      const list = eventsOf.get(id)
      if (list) list.push(weights.length)
      else eventsOf.set(id, [weights.length])
    }
    weights.push(weight)
  }
  const worn = new Map<string, number>()
  const planned = new Set<string>()
  const recentlyWorn = new Set<string>()
  for (const event of options.wear ?? []) {
    const age = Math.max(0, now - Date.parse(event.at)) / DAY
    for (const id of event.garmentIds) {
      if (worn.has(id) && age >= worn.get(id)!) continue
      worn.set(id, age)
      if (event.planned) planned.add(id)
      else planned.delete(id)
    }
    if (now - Date.parse(event.at) < 14 * DAY) recentlyWorn.add([...event.garmentIds].sort().join('|'))
  }
  lastHistory = { feedback: options.feedback, wear: options.wear, now, weights, eventsOf, byGarment, worn, planned, recentlyWorn }
  return lastHistory
}

function preferenceScore(garments: Garment[], options: OutfitGenerationOptions) {
  const ids = garments.map((garment) => garment.id)
  const { weights, eventsOf } = historyOf(options)
  // Only the feedback that mentions one of these garments, counted in its original order.
  const present = new Map<number, number>()
  for (const id of new Set(ids)) for (const index of eventsOf.get(id) ?? []) present.set(index, (present.get(index) ?? 0) + 1)
  let signal = 0
  for (const index of [...present.keys()].sort((a, b) => a - b)) {
    const weight = weights[index]!
    const count = present.get(index)!
    // What went together counts for the pair: disliking an outfit says little about each garment alone.
    signal += weight * (count / Math.max(1, ids.length)) * (weight < 0 ? 4 : 6)
    if (count >= 2) signal += weight * (count - 1) * 8
  }
  let score = 55 + signal
  const preferences = options.preferences
  if (preferences && garments.length) {
    let taste = 0
    for (const garment of garments) {
      if (preferences.preferredColors.length && garment.colors.length) {
        taste += garment.colors.some((color) => preferences.preferredColors.some((preferred) => sameColor(color, preferred))) ? 5 : -2
      }
      if (preferences.preferredStyles.length && garment.styles.length) {
        taste += garment.styles.some((style) => preferences.preferredStyles.some((preferred) => normalize(style) === normalize(preferred))) ? 5 : -2
      }
      if (preferences.preferredDressLevel && garment.dressLevels.length) taste += garment.dressLevels.includes(preferences.preferredDressLevel) ? 4 : -2
    }
    // Per garment, at the scale of a usual three-piece outfit: otherwise each extra piece (a jacket over a T-shirt,
    // a watch) would move the score just for being there.
    score += taste / garments.length * 3
  }
  return Math.max(0, Math.min(100, score))
}

/** Days since each garment was last worn. */
function lastWorn(options: OutfitGenerationOptions) {
  return historyOf(options).worn
}

function rotationScore(garments: Garment[], options: OutfitGenerationOptions) {
  const worn = lastWorn(options)
  let score = 80
  for (const garment of garments) {
    const days = worn.get(garment.id)
    if (days === undefined) continue
    // Fewer points for accessories and shoes: nobody minds repeating them.
    const weight = garment.role === 'Calzado' || garment.role === 'Accesorio' || garment.role === 'Joya' ? 0.4 : 1
    score += (days < 1.5 ? -22 : days < 3.5 ? -12 : days < 7.5 ? -5 : days > 21 ? 5 : 0) * weight
  }
  const key = outfitKey(garments)
  if (historyOf(options).recentlyWorn.has(key)) score -= 25
  // A plan in the making (a trip): the days just proposed.
  const ids = new Set(garments.map((garment) => garment.id))
  const recent = (options.recentOutfits ?? []).slice(0, 12)
  const match = recent.findIndex((outfit) => outfit.garmentIds.length === ids.size && outfit.garmentIds.every((id) => ids.has(id)))
  if (match >= 0) score -= Math.max(0, 50 - match * 6)
  score -= Math.min(20, recent.reduce((count, outfit) => count + outfit.garmentIds.filter((id) => ids.has(id)).length, 0) / Math.max(1, garments.length) * 2)
  return Math.max(0, Math.min(100, score))
}

// The whole outfit

function climateNotes(garments: Garment[], context: OutfitContext, thermal: number) {
  const reasons: string[] = []
  const warnings: string[] = []
  const temperature = context.temperatureCelsius
  const at = temperature !== undefined ? ` a ${temperature} °C` : ''
  const target = dressingTemperature(context)
  if (target !== undefined) {
    const difference = warmthDifference(garments, context, target)
    if (difference > 1.5) warnings.push(`Puede darte calor${at}`)
    else if (difference < -1.5) warnings.push(`Puede darte frío${at}`)
    else if (temperature !== undefined && thermal >= 70) reasons.push(`Bien para ${temperature} °C`)
  }
  if (hasRain(context)) {
    if (garments.some((garment) => RAIN_LAYERS.has(subcategoryId(garment) ?? ''))) reasons.push('Preparado para la lluvia')
    if (garments.some((garment) => OPEN_SHOES.has(subcategoryId(garment) ?? ''))) warnings.push('Calzado abierto con lluvia')
  }
  if (coolsDown(context)) {
    const range = `de ${context.temperatureLow} a ${context.temperatureHigh} °C`
    if (garments.some((garment) => garment.role === 'Capa')) reasons.push(`Con capa para un día ${range}`)
    else warnings.push(`Sin capa para un día ${range}`)
  }
  return { reasons, warnings }
}

function styledReason(garments: Garment[], style?: string) {
  if (!style) return ''
  const count = garments.filter((garment) => isMainPiece(garment) && hasStyle(garment, style)).length
  return count === 0 ? '' : count === 1 ? `Una prenda de estética «${style}»` : `Estética «${style}» en ${count} prendas`
}

/** Scores any set of garments, generated or put together by the user. */
export function scoreOutfit(garments: Garment[], context: OutfitContext, options: OutfitGenerationOptions = {}): OutfitCandidate {
  const harmony = colorHarmony(garments)
  const patterns = patternCompatibility(garments)
  const layered = topLayers(garments).under
  const scores = {
    occasion: occasionScore(garments, context),
    // An aesthetic asked for («Por estilo») weighs as much as the colours: it is what the user came for.
    visualStyle: context.desiredStyle
      ? harmony.score * 0.35 + styleCompatibility(garments, context.desiredStyle) * 0.4 + patterns * 0.25
      : harmony.score * 0.5 + styleCompatibility(garments, context.desiredStyle) * 0.2 + patterns * 0.3,
    thermal: thermalScore(garments, context),
    preference: preferenceScore(garments, options),
    rotation: rotationScore(garments, options)
  }
  // Gold and silver together on the jewellery look unplanned: a small cost, and a word about it.
  const metals = new Set(garments.filter((garment) => garment.role === 'Joya').flatMap((garment) => garment.colors.filter((colour) => colour === 'Dorado' || colour === 'Plateado')))
  const mixedMetals = metals.size > 1
  const score = Math.round(((Object.keys(OUTFIT_SCORE_WEIGHTS) as Array<keyof typeof OUTFIT_SCORE_WEIGHTS>).reduce((total, key) => total + scores[key] * OUTFIT_SCORE_WEIGHTS[key], 0) - (mixedMetals ? 4 : 0)) * 10) / 10
  const climate = climateNotes(garments, context, scores.thermal)
  const worn = lastWorn(options)
  const forgotten = garments.find((garment) => (worn.get(garment.id) ?? 0) > 21 && garment.role !== 'Accesorio' && garment.role !== 'Joya')
  const justWorn = garments.find((garment) => (worn.get(garment.id) ?? 99) < 3.5 && (garment.role === 'Top' || garment.role === 'Bottom' || garment.role === 'Una pieza'))
  const explanation = [
    TEMPLATE_LEVEL[context.occasion as OutfitTemplate] && scores.occasion >= 80 ? `Encaja con ${context.occasion.toLocaleLowerCase('es')}` : '',
    context.occasion === 'Frío y capas' && garments.some((garment) => garment.role === 'Capa') ? 'Lleva capa de abrigo' : '',
    layered ? `Con ${layered.subcategory.toLocaleLowerCase('es')} debajo` : '',
    ...climate.reasons,
    harmony.reason,
    garments.filter((garment) => garment.pattern && normalize(garment.pattern) !== 'liso').length === 1 && patterns === 88 ? 'Un solo estampado' : '',
    styledReason(garments, context.desiredStyle),
    forgotten ? 'Recupera una prenda que hace tiempo que no usas' : ''
  ].filter(Boolean)
  const warnings = [
    ...climate.warnings,
    levelCoherence(garments) <= 40 ? 'Mezcla prendas de estilos muy distintos' : '',
    mixedMetals ? 'Mezcla joyas doradas y plateadas' : '',
    justWorn ? repeatWarning(justWorn, historyOf(options).planned.has(justWorn.id)) : ''
  ].filter(Boolean)
  return { garments, score, scores, explanation, warnings }
}

function repeatWarning(garment: Garment, planned: boolean) {
  const name = garment.subcategory ? garment.subcategory.toLocaleLowerCase('es') : 'esta prenda'
  return planned ? `Tienes ${name} en un outfit planificado para un día cercano` : `Llevaste ${name} hace poco`
}

/** The score in words: three digits would promise more precision than rules like these have. */
export function fitLabel(score: number) {
  return score >= 82 ? 'Encaje excelente' : score >= 72 ? 'Muy buen encaje' : score >= 60 ? 'Buen encaje' : 'Encaje justo'
}

function fitsFormal(garment: Garment) {
  return !garment.dressLevels.length || garment.dressLevels.includes('Formal')
}

/** Whether the garment carries the aesthetic asked for («Minimalista»…). */
function hasStyle(garment: Garment, style: string) {
  const target = normalize(style)
  return garment.styles.some((item) => normalize(item) === target)
}

/** The pieces that make an outfit's look; accessories and jewellery only finish it. */
function isMainPiece(garment: Garment) {
  return garment.role !== 'Accesorio' && garment.role !== 'Joya'
}

/** Two levels or more away from the plan: tracksuit bottoms to dress up, a suit for sport. Unknown is no misfit. */
function farFromPlan(garment: Garment, context: OutfitContext) {
  const target = TEMPLATE_LEVEL[context.occasion as OutfitTemplate]
  return Boolean(target && garment.dressLevels.length && levelFit(garment, target) <= 35)
}

/** Identifies a combination of garments, whatever their order. */
export function outfitKey(garments: Garment[]): string {
  return garments.map((garment) => garment.id).sort().join('|')
}

function tally(idLists: string[][]) {
  const counts = new Map<string, number>()
  for (const ids of idLists) for (const id of ids) counts.set(id, (counts.get(id) ?? 0) + 1)
  return counts
}

/** A small repeatable number for a text, to vary the order from one day to the next. */
function jitter(text: string) {
  let hash = 0
  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) | 0
  return (Math.abs(hash) % 1000) / 1000
}

/**
 * Who gets a place in the search: what suits the occasion, what the user likes, and what has not been worn lately or
 * shown already, so that asking again reaches the whole wardrobe.
 */
function rankForRole(garment: Garment, context: OutfitContext, options: OutfitGenerationOptions, shown: Map<string, number>, worn: Map<string, number>) {
  const target = TEMPLATE_LEVEL[context.occasion as OutfitTemplate]
  const wanted = context.desiredStyle && garment.styles.some((style) => normalize(style) === normalize(context.desiredStyle!))
  const days = worn.get(garment.id)
  return (target ? levelFit(garment, target) : 72)
    + (wanted ? 30 : 0)
    + (historyOf(options).byGarment.get(garment.id) ?? 0)
    - (days === undefined ? 0 : days < 3.5 ? 25 : days < 7.5 ? 8 : 0)
    - (shown.get(garment.id) ?? 0) * 12
    + (options.seed ? jitter(options.seed + garment.id) * 10 : 0)
}

export function generateOutfitCandidates(allGarments: Garment[], context: OutfitContext, options: OutfitGenerationOptions = {}): OutfitCandidate[] {
  const excludedIds = new Set(context.excludeGarmentIds ?? [])
  const includedIds = new Set(context.includeGarmentIds ?? [])
  if ([...includedIds].some((id) => excludedIds.has(id))) return []
  const garments = allGarments.filter((garment) => !excludedIds.has(garment.id) && (isAvailable(garment) || includedIds.has(garment.id)))
  if ([...includedIds].some((id) => !garments.some((garment) => garment.id === id))) return []

  // Out of season only when known and there is something else to wear for that role; a pinned garment always stays.
  const seasons = suitableSeasons(context)
  const inSeason = (garment: Garment) => {
    if (tooColdFor(garment, context)) return false
    const known = garmentSeasons(garment)
    return !seasons || !known.length || known.some((season) => seasons.includes(season))
  }
  const shown = tally([...(options.skip ?? [])].map((key) => key.split('|')))
  const worn = lastWorn(options)
  const disliked = new Set((options.feedback ?? []).filter((event) => event.type === 'dislike').map((event) => [...event.garmentIds].sort().join('|')))
  const byRole = (role: GarmentRole) => {
    const ofRole = garments.filter((garment) => garment.role === role)
    const suitable = ofRole.filter((garment) => includedIds.has(garment.id) || inSeason(garment))
    const pool = suitable.length ? suitable : ofRole
    const rank = new Map(pool.map((garment) => [garment.id, rankForRole(garment, context, options, shown, worn)]))
    const sorted = [...pool].sort((a, b) => Number(includedIds.has(b.id)) - Number(includedIds.has(a.id)) || rank.get(b.id)! - rank.get(a.id)! || a.id.localeCompare(b.id))
    const chosen = sorted.slice(0, Math.max(MAX_PER_ROLE[role], sorted.filter((item) => includedIds.has(item.id)).length))
    // With an aesthetic asked for, a few more of its garments get a place even when others rank higher.
    const style = context.desiredStyle
    const styled = style ? sorted.filter((item) => !chosen.includes(item) && hasStyle(item, style)).slice(0, 3) : []
    return [...chosen, ...styled]
  }
  const tops = byRole('Top')
  const bottoms = byRole('Bottom')
  const onePieces = byRole('Una pieza')
  const layers = byRole('Capa')
  const shoes = byRole('Calzado')
  const accessories = byRole('Accesorio')
  // Accessories go several at once (earrings, a watch and a bag): everything pinned goes together.
  const pinnedAccessories = garments.filter((garment) => garment.role === 'Accesorio' && includedIds.has(garment.id))
  const hasPinnedRole = (role: GarmentRole) => garments.some((garment) => includedIds.has(garment.id) && garment.role === role)
  // Jewellery is not searched with the rest (it would multiply the combinations): what is pinned goes in every
  // outfit, and otherwise one piece is added at the end to the outfits it suits.
  const pinnedJewels = garments.filter((garment) => garment.role === 'Joya' && includedIds.has(garment.id))
  const candidates: OutfitCandidate[] = []
  const seen = new Set<string>()

  const add = (base: Garment[], layer?: Garment, shoe?: Garment, extras: Garment[] = []) => {
    const selected = [...base, layer, shoe, ...extras, ...pinnedJewels].filter((item): item is Garment => Boolean(item))
    // What the user pins is respected; the rules below are about what Molt proposes on its own.
    const proposed = selected.filter((item) => !includedIds.has(item.id))
    if (context.occasion === 'Formal' && proposed.some((item) => !fitsFormal(item))) return
    if (isWarmOutfit(context) && proposed.some((item) => item.role === 'Capa')) return
    if ([...includedIds].some((id) => !selected.some((garment) => garment.id === id))) return
    // A jacket worn as a top (an overshirt) goes over a T-shirt when there is one, and under no other jacket: a coat, a
    // puffer or a raincoat can go over it, a jacket, blazer, cardigan or waistcoat cannot.
    const { outer, under } = topLayers(selected)
    const jacketTop = outer && isJacketTop(outer) ? outer : undefined
    if (jacketTop) {
      if (!under && unders.length && !includedIds.has(jacketTop.id)) return
      if (proposed.some((item) => item.role === 'Capa' && JACKET_LAYERS.has(subcategoryId(item) ?? ''))) return
    }
    // A T-shirt underneath only when it suits the weather better than the top alone, or, on a cold day (where it is how
    // most people wear a jumper), when it costs little (unless it is pinned). Under a jacket worn as a top, always.
    if (under && !includedIds.has(under.id) && !jacketTop) {
      const gain = thermalScore(selected, context) - thermalScore(selected.filter((item) => item !== under), context)
      if (gain <= 0 && !(layeringWeather(context) && gain > -LAYERING_COST)) return
    }
    const key = outfitKey(selected)
    if (seen.has(key) || options.skip?.has(key) || disliked.has(key)) return
    seen.add(key)
    candidates.push(scoreOutfit(selected, context, options))
  }

  const optional = (base: Garment[]) => {
    // Layers are optional, and warmth decides: only «Frío y capas» insists on one.
    const layerOptions: Array<Garment | undefined> = hasPinnedRole('Capa')
      ? layers.filter((layer) => includedIds.has(layer.id))
      : context.occasion === 'Frío y capas' ? layers
        : isWarmOutfit(context) ? [undefined] : [undefined, ...layers]
    // An outfit is not finished without shoes: when there are any that suit it, it wears them.
    const suitableShoes = context.occasion === 'Formal' ? shoes.filter(fitsFormal) : shoes
    const shoeOptions: Array<Garment | undefined> = hasPinnedRole('Calzado')
      ? shoes.filter((shoe) => includedIds.has(shoe.id))
      : suitableShoes.length ? suitableShoes : [undefined]
    const accessoryOptions: Garment[][] = pinnedAccessories.length ? [pinnedAccessories] : [[], ...accessories.map((item) => [item])]
    for (const layer of layerOptions) {
      for (const shoe of shoeOptions) {
        for (const extras of accessoryOptions) add(base, layer, shoe, extras)
      }
    }
  }

  // A T-shirt under a top that goes over one, when the day is not warm: the best two, and any pinned. Warmth
  // decides whether it is worth it (a sweatshirt alone may be enough).
  // Its season does not count: a summer T-shirt goes under a jumper in winter.
  const underRank = new Map(garments.filter(goesUnder).map((garment) => [garment.id, rankForRole(garment, context, options, shown, worn)]))
  const bestUnders = garments.filter(goesUnder).sort((a, b) => underRank.get(b.id)! - underRank.get(a.id)! || a.id.localeCompare(b.id)).slice(0, 2)
  const unders = [...new Set([...bestUnders, ...garments.filter((garment) => goesUnder(garment) && includedIds.has(garment.id))])]
  const underOptions = (top: Garment): Array<Garment | undefined> => goesOver(top) && !isWarmOutfit(context) ? [undefined, ...unders] : [undefined]
  const requiresOnePiece = hasPinnedRole('Una pieza') && (hasPinnedRole('Top') || hasPinnedRole('Bottom'))
  if (!requiresOnePiece) {
    for (const top of tops) {
      for (const under of underOptions(top)) {
        for (const bottom of bottoms) optional([...(under ? [under] : []), top, bottom])
      }
    }
  }
  if (!hasPinnedRole('Top') && !hasPinnedRole('Bottom')) {
    for (const onePiece of onePieces) optional([onePiece])
  }
  const rested = withoutRepeats(planFiltered(candidates, context, includedIds), allGarments, options)
  const picked = pickVaried(rested, Math.max(1, Math.min(options.limit ?? MAX_RESULTS, MAX_RESULTS)), shown, options.seed)
  if (pinnedJewels.length) return picked
  return withJewellery(picked, byRole('Joya'), context, options, (key) => Boolean(options.skip?.has(key) || disliked.has(key)))
}

/**
 * What a plan asks for, when the wardrobe can give it, and otherwise the closest: nothing Molt proposes two levels or
 * more from the plan (Formal is stricter still, above), and with an aesthetic, outfits where it shows in at least one
 * main piece. What the user pinned does not count against an outfit.
 */
function planFiltered(candidates: OutfitCandidate[], context: OutfitContext, pinned: Set<string>) {
  const proposed = (candidate: OutfitCandidate) => candidate.garments.filter((garment) => !pinned.has(garment.id))
  const fitting = candidates.filter((candidate) => !proposed(candidate).some((garment) => farFromPlan(garment, context)))
  let list = fitting.length ? fitting : candidates
  const style = context.desiredStyle
  if (style) {
    const styled = list.filter((candidate) => candidate.garments.some((garment) => isMainPiece(garment) && hasStyle(garment, style)))
    if (styled.length) list = styled
  }
  return list
}

/**
 * Without the clothes of the last days (the same ones with another accessory are the same outfit), unless everything
 * else suits clearly worse: with one jumper in the cold, the jumper again.
 */
function withoutRepeats(candidates: OutfitCandidate[], allGarments: Garment[], options: OutfitGenerationOptions) {
  const now = (options.now ?? new Date()).getTime()
  const accessories = new Set(allGarments.filter(isAccessory).map((garment) => garment.id))
  const clothes = (ids: string[]) => ids.filter((id) => !accessories.has(id)).sort().join('|')
  const recent = new Set((options.wear ?? []).filter((event) => now - Date.parse(event.at) < REPEAT_DAYS * DAY).map((event) => clothes(event.garmentIds)))
  if (!recent.size) return candidates
  const isRepeat = (candidate: OutfitCandidate) => recent.has(clothes(candidate.garments.map((garment) => garment.id)))
  const best = (list: OutfitCandidate[]) => list.reduce((top, candidate) => Math.max(top, candidate.score), -Infinity)
  const fresh = candidates.filter((candidate) => !isRepeat(candidate))
  return fresh.length && best(fresh) >= best(candidates.filter(isRepeat)) - REPEAT_COST ? fresh : candidates
}

/**
 * One piece of jewellery for each outfit that suits one: not for sport, only formal ones for «Formal», a different
 * piece for each outfit when there are several, and only when it does not lower the outfit's score.
 */
function withJewellery(outfits: OutfitCandidate[], jewels: Garment[], context: OutfitContext, options: OutfitGenerationOptions, skipped: (key: string) => boolean) {
  if (!jewels.length || context.occasion === 'Deportivo') return outfits
  const suitable = context.occasion === 'Formal' ? jewels.filter(fitsFormal) : jewels
  if (!suitable.length) return outfits
  return outfits.map((outfit, index) => {
    const jewel = suitable[index % suitable.length]!
    const garments = [...outfit.garments, jewel]
    if (skipped(outfitKey(garments))) return outfit
    const adorned = scoreOutfit(garments, context, options)
    return adorned.score >= outfit.score - 1 ? adorned : outfit
  })
}

/**
 * The best outfits that also differ from each other: each pick weighs its score against how many of its garments are
 * already in the list and how often they have been shown, or the list reads as one outfit five times.
 */
function pickVaried(candidates: OutfitCandidate[], limit: number, shown: Map<string, number>, seed?: string) {
  const base = new Map(candidates.map((candidate) => [
    candidate,
    candidate.score
      - candidate.garments.reduce((sum, garment) => sum + (shown.get(garment.id) ?? 0), 0) * 3
      + (seed ? jitter(seed + outfitKey(candidate.garments)) * 2 : 0)
  ]))
  const used = new Map<string, number>()
  const picked: OutfitCandidate[] = []
  const remaining = [...candidates].sort((a, b) => base.get(b)! - base.get(a)! || outfitKey(a.garments).localeCompare(outfitKey(b.garments)))
  while (picked.length < limit && remaining.length) {
    let best = 0
    let bestValue = -Infinity
    for (let index = 0; index < remaining.length; index += 1) {
      const candidate = remaining[index]!
      const overlap = candidate.garments.reduce((sum, garment) => sum + (used.get(garment.id) ?? 0) * (garment.role === 'Top' || garment.role === 'Bottom' || garment.role === 'Una pieza' ? 9 : 4), 0)
      const value = base.get(candidate)! - overlap
      if (value > bestValue) {
        bestValue = value
        best = index
      }
    }
    const [chosen] = remaining.splice(best, 1)
    picked.push(chosen!)
    for (const garment of chosen!.garments) used.set(garment.id, (used.get(garment.id) ?? 0) + 1)
  }
  return picked
}

/** Accessories and jewellery: one place in the outfit where any number of them go (earrings, a watch, a bag…). */
export function isAccessory(garment: Pick<Garment, 'role'>): boolean {
  return garment.role === 'Accesorio' || garment.role === 'Joya'
}

/**
 * The outfit with this garment in its place: same role replaced; a dress takes the place of a top and a bottom. An
 * accessory is added to the others, or takes the place of `replacing` (the one the user touched).
 */
export function withGarment(outfit: Garment[], garment: Garment, replacing?: Garment): Garment[] {
  if (isAccessory(garment)) {
    return [...outfit.filter((item) => item.id !== garment.id && item.id !== replacing?.id), garment]
  }
  if (garment.role === 'Top') {
    const { under } = topLayers(outfit)
    // In the place of the T-shirt underneath (the one touched).
    if (under && replacing?.id === under.id) return withUnder(outfit, garment)
    // Another top on top: the T-shirt underneath stays if the new one also goes over it.
    const keepUnder = under && goesOver(garment) && under.id !== garment.id ? under : undefined
    return [...outfit.filter((item) => item === keepUnder || (item.role !== 'Top' && item.role !== 'Una pieza')), garment]
  }
  const replaced = (item: Garment) => item.role === garment.role
    || (garment.role === 'Una pieza' && (item.role === 'Top' || item.role === 'Bottom'))
    || ((garment.role === 'Top' || garment.role === 'Bottom') && item.role === 'Una pieza')
  return [...outfit.filter((item) => !replaced(item)), garment]
}

/** The outfit with this T-shirt under its top, instead of the one there was. */
export function withUnder(outfit: Garment[], garment: Garment): Garment[] {
  const { under } = topLayers(outfit)
  return [...outfit.filter((item) => item !== under && item.id !== garment.id), garment]
}

export interface GarmentOption {
  garment: Garment
  candidate: OutfitCandidate
}

/**
 * The garments that could take a role in this outfit, best first: what the picker shows and «cambiar» goes through.
 * For an accessory, accessories and jewellery alike, added to those worn or in the place of `replacing`.
 */
export function optionsForRole(role: GarmentRole, outfit: Garment[], allGarments: Garment[], context: OutfitContext, options: OutfitGenerationOptions = {}, replacing?: Garment): GarmentOption[] {
  if (replacing && replacing.id === topLayers(outfit).under?.id) return optionsUnder(outfit, allGarments, context, options)
  const fits = (garment: Garment) => isAccessory({ role }) ? isAccessory(garment) : garment.role === role
  return allGarments
    .filter((garment) => fits(garment) && isAvailable(garment) && !outfit.some((item) => item.id === garment.id))
    .map((garment) => ({ garment, candidate: scoreOutfit(withGarment(outfit, garment, replacing), context, options) }))
    .sort((a, b) => b.candidate.score - a.candidate.score || a.garment.id.localeCompare(b.garment.id))
}

/** The T-shirts that could go under this outfit's top, best first (none when the top does not go over one). */
export function optionsUnder(outfit: Garment[], allGarments: Garment[], context: OutfitContext, options: OutfitGenerationOptions = {}): GarmentOption[] {
  const { outer } = topLayers(outfit)
  if (!outer || !goesOver(outer)) return []
  return allGarments
    .filter((garment) => goesUnder(garment) && isAvailable(garment) && !outfit.some((item) => item.id === garment.id))
    .map((garment) => ({ garment, candidate: scoreOutfit(withUnder(outfit, garment), context, options) }))
    .sort((a, b) => b.candidate.score - a.candidate.score || a.garment.id.localeCompare(b.garment.id))
}

/** Why there is nothing to propose, in terms of what the user can change. */
export function explainNoOutfits(allGarments: Garment[], context: OutfitContext): string {
  const garments = allGarments.filter((garment) => isAvailable(garment) && !context.excludeGarmentIds?.includes(garment.id))
  const count = (role: GarmentRole, items = garments) => items.filter((garment) => garment.role === role).length
  const pinned = allGarments.filter((garment) => context.includeGarmentIds?.includes(garment.id))
  // Accessories and jewellery can be several; every other role, one.
  // Two tops only as a T-shirt under a top that goes over it.
  const pinnedTops = pinned.filter((garment) => garment.role === 'Top')
  const pinnedConflict = (['Bottom', 'Calzado', 'Capa', 'Una pieza'] as GarmentRole[]).some((role) => count(role, pinned) > 1)
    || pinnedTops.length > 2 || (pinnedTops.length === 2 && !topLayers(pinnedTops).under)
    || (pinned.some((garment) => garment.role === 'Una pieza') && pinned.some((garment) => garment.role === 'Top' || garment.role === 'Bottom'))
  if (pinnedConflict) return 'Las prendas fijadas no pueden ir juntas en un mismo outfit. Suelta alguna.'
  const offered = (role: GarmentRole) => context.occasion === 'Formal' ? garments.filter((garment) => garment.role === role && fitsFormal(garment)).length : count(role)
  if (context.occasion === 'Formal' && !offered('Una pieza') && (!offered('Top') || !offered('Bottom'))) return 'Para un outfit formal hacen falta prendas marcadas como «Formal»: una parte de arriba y una de abajo, o un vestido. Puedes marcarlas en el Estilo de cada prenda.'
  if (!offered('Una pieza') && (!offered('Top') || !offered('Bottom'))) return 'Hace falta al menos una parte de arriba y una de abajo disponibles, o un vestido. Revisa las que están en la lavadora.'
  if (context.occasion === 'Frío y capas' && !count('Capa')) return 'Para este plan hace falta una capa de abrigo disponible, y ahora no hay ninguna.'
  return 'No quedan combinaciones con estas condiciones. Suelta alguna prenda fijada o prueba otro plan.'
}

export function createOutfitRecord(candidate: Pick<OutfitCandidate, 'garments' | 'score'>, context: OutfitContext, now = new Date().toISOString()): Outfit {
  return {
    id: crypto.randomUUID(),
    garmentIds: candidate.garments.map((garment) => garment.id),
    occasion: context.occasion,
    kind: 'generated',
    weather: context.temperatureCelsius === undefined && !context.weatherConditions?.length
      ? undefined
      : { temperatureCelsius: context.temperatureCelsius, conditions: context.weatherConditions },
    score: candidate.score,
    createdAt: now,
    favorite: false
  }
}

export function createOutfitFeedback(
  type: OutfitFeedbackType,
  garmentIds: string[],
  outfitId?: string,
  now = new Date().toISOString()
): OutfitFeedback {
  return { id: crypto.randomUUID(), type, garmentIds: [...new Set(garmentIds)], outfitId, createdAt: now }
}
