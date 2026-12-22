import { describe, expect, it } from 'vitest'
import type { Garment, Outfit, OutfitFeedback } from '../types/domain'
import { explainNoOutfits, fitLabel, generateOutfitCandidates, optionsForRole, optionsUnder, outfitKey, scoreOutfit, seasonOfDate, topLayers, withGarment, withUnder } from './outfitGenerator'

const garment = (id: string, role: Garment['role'], extras: Partial<Garment> = {}): Garment => ({
  id,
  name: id,
  category: role === 'Top' ? 'Parte superior' : role === 'Bottom' ? 'Parte inferior' : role === 'Capa' ? 'Abrigo' : role === 'Calzado' ? 'Calzado' : role === 'Una pieza' ? 'Vestido / mono' : 'Accesorio',
  subcategory: '',
  colors: [],
  seasons: [],
  styles: [],
  dressLevels: ['Diario'],
  role,
  width: 100,
  height: 100,
  confirmedAttributes: [],
  suggestedAttributes: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extras
})

const now = new Date('2026-11-02T12:00:00.000Z')
const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString()
const event = (type: OutfitFeedback['type'], garmentIds: string[], days = 1): OutfitFeedback => ({ id: `${type}-${garmentIds}`, type, garmentIds, createdAt: daysAgo(days) })
const basicWardrobe = () => [garment('top', 'Top'), garment('bottom', 'Bottom'), garment('coat', 'Capa'), garment('shoe', 'Calzado')]
const diario = { occasion: 'Diario' }

describe('not repeating the last days', () => {
  const pairs = [garment('a', 'Top'), garment('b', 'Top'), garment('x', 'Bottom'), garment('y', 'Bottom'), garment('reloj', 'Accesorio')]
  const looks = (wear: Array<{ garmentIds: string[]; at: string }>, wardrobe = pairs, context: Parameters<typeof generateOutfitCandidates>[1] = diario, skip?: Set<string>) =>
    generateOutfitCandidates(wardrobe, context, { wear, now, skip }).map((look) => look.garments.map((item) => item.id).filter((id) => id !== 'reloj').sort().join('|'))

  it('leaves out what was worn this week, also with another accessory, and brings it back afterwards', () => {
    expect(looks([])).toContain('a|x')
    expect(looks([{ garmentIds: ['a', 'x'], at: daysAgo(6) }])).not.toContain('a|x')
    expect(looks([{ garmentIds: ['a', 'x', 'reloj'], at: daysAgo(1) }])).not.toContain('a|x')
    expect(looks([{ garmentIds: ['a', 'x'], at: daysAgo(30) }])).toContain('a|x')
  })

  it('repeats when there is nothing else, or everything else would be cold', () => {
    expect(looks([{ garmentIds: ['a', 'x'], at: daysAgo(1) }], [garment('a', 'Top'), garment('x', 'Bottom')])).toEqual(['a|x'])
    const winter = [garment('jersey', 'Top', { subcategory: 'Jersey' }), garment('tirantes', 'Top', { subcategory: 'Camiseta de tirantes', seasons: ['Invierno'] }), garment('x', 'Bottom')]
    expect(looks([{ garmentIds: ['jersey', 'x'], at: daysAgo(1) }], winter, { occasion: 'Diario', temperatureCelsius: 6 })[0]).toContain('jersey')
  })
})

describe('searching the wardrobe', () => {
  it('builds outfits only from available garments, with what is pinned and without what is excluded', () => {
    const wardrobe = [...basicWardrobe(), garment('laundry-top', 'Top', { availability: 'laundry' })]
    const results = generateOutfitCandidates(wardrobe, { occasion: 'Frío y capas', includeGarmentIds: ['top'], excludeGarmentIds: ['shoe'] })
    expect(results.length).toBeGreaterThan(0)
    for (const result of results) {
      const ids = result.garments.map((item) => item.id)
      expect(ids).toContain('top')
      expect(ids).toContain('coat')
      expect(ids).not.toContain('shoe')
      expect(ids).not.toContain('laundry-top')
    }
  })

  it('needs a base of top and bottom or a one-piece', () => {
    expect(generateOutfitCandidates([garment('shoe', 'Calzado')], diario)).toEqual([])
    expect(generateOutfitCandidates([], diario)).toEqual([])
    expect(generateOutfitCandidates([garment('dress', 'Una pieza'), garment('shoe', 'Calzado')], diario)[0]?.garments.map((item) => item.id)).toEqual(['dress', 'shoe'])
  })

  it('finishes the outfit with shoes when there are any that suit it', () => {
    const wardrobe = [garment('top', 'Top'), garment('bottom', 'Bottom'), garment('trainers', 'Calzado'), garment('heels', 'Calzado', { dressLevels: ['Formal'] })]
    expect(generateOutfitCandidates(wardrobe, diario).every((candidate) => candidate.garments.some((item) => item.role === 'Calzado'))).toBe(true)
    const formal = [garment('top', 'Top', { dressLevels: ['Formal'] }), garment('bottom', 'Bottom', { dressLevels: ['Formal'] }), garment('trainers', 'Calzado')]
    expect(generateOutfitCandidates(formal, { occasion: 'Formal' })[0]?.garments.map((item) => item.id)).toEqual(['top', 'bottom'])
  })

  it('keeps casual garments out of a formal outfit and layers out of a hot one, unless pinned', () => {
    expect(generateOutfitCandidates(basicWardrobe(), { occasion: 'Formal' })).toEqual([])
    const wardrobe = [...basicWardrobe(), garment('coat-2', 'Capa')]
    expect(generateOutfitCandidates(wardrobe, { occasion: 'Calor y pocas capas' }).every((result) => result.garments.every((item) => item.role !== 'Capa'))).toBe(true)
    expect(generateOutfitCandidates(wardrobe, { occasion: 'Calor y pocas capas', includeGarmentIds: ['coat'] })[0]?.garments.map((item) => item.id)).toContain('coat')
    expect(generateOutfitCandidates(wardrobe, { occasion: 'Frío y capas', temperatureCelsius: 30 }).length).toBeGreaterThan(0)
  })

  it('gives outfits that differ from each other', () => {
    const wardrobe = [garment('t1', 'Top'), garment('t2', 'Top'), garment('t3', 'Top'), garment('b1', 'Bottom'), garment('b2', 'Bottom'), garment('b3', 'Bottom'), garment('jacket', 'Capa'), garment('coat', 'Capa')]
    const main = generateOutfitCandidates(wardrobe, diario).slice(0, 3).map((candidate) => candidate.garments.filter((item) => item.role === 'Top' || item.role === 'Bottom').map((item) => item.id))
    expect(new Set(main.flat()).size).toBe(6)
  })

  it('reaches every garment of a large wardrobe when asked again', () => {
    const wardrobe = Array.from({ length: 40 }, (_, index) => [garment(`top-${index}`, 'Top'), garment(`bottom-${index}`, 'Bottom')]).flat()
    const skip = new Set<string>()
    const seen = new Set<string>()
    for (let round = 0; round < 12; round += 1) {
      for (const candidate of generateOutfitCandidates(wardrobe, diario, { skip })) {
        skip.add(outfitKey(candidate.garments))
        candidate.garments.forEach((item) => seen.add(item.id))
      }
    }
    expect(seen.size).toBe(80)
  })

  it('does not propose a discarded combination again, but does propose its garments', () => {
    const wardrobe = [garment('top', 'Top'), garment('bottom', 'Bottom'), garment('other', 'Bottom')]
    const results = generateOutfitCandidates(wardrobe, diario, { feedback: [event('dislike', ['bottom', 'top'])], now })
    expect(results.map((candidate) => outfitKey(candidate.garments))).toEqual(['other|top'])
  })

  it('varies the order from one seed to another', () => {
    const wardrobe = Array.from({ length: 8 }, (_, index) => [garment(`top-${index}`, 'Top'), garment(`bottom-${index}`, 'Bottom')]).flat()
    const first = (seed: string) => outfitKey(generateOutfitCandidates(wardrobe, diario, { seed })[0]!.garments)
    expect(new Set(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04'].map(first)).size).toBeGreaterThan(1)
    expect(first('2026-11-02')).toBe(first('2026-11-02'))
  })
})

describe('warmth', () => {
  const tee = garment('tee', 'Top', { subcategory: 'Camiseta' })
  const hoodie = garment('hoodie', 'Top', { subcategory: 'Sudadera con capucha' })
  const shorts = garment('shorts', 'Bottom', { subcategory: 'Pantalón corto' })
  const jeans = garment('jeans', 'Bottom', { subcategory: 'Vaqueros' })
  const coat = garment('coat', 'Capa', { subcategory: 'Abrigo' })
  const thermal = (garments: Garment[], temperatureCelsius: number) => scoreOutfit(garments, { occasion: 'Diario', temperatureCelsius }).scores.thermal

  it('matches what the garments give to what the temperature asks', () => {
    expect(thermal([tee, shorts], 30)).toBeGreaterThan(thermal([hoodie, jeans], 30))
    expect(thermal([hoodie, jeans, coat], 2)).toBeGreaterThan(thermal([hoodie, jeans], 2))
    expect(thermal([hoodie, jeans], 15)).toBeGreaterThan(thermal([hoodie, jeans, coat], 15))
    expect(thermal([hoodie, jeans], 15)).toBeGreaterThan(thermal([tee, shorts], 15))
  })

  it('adds a coat when the cold asks for it and not otherwise', () => {
    const wardrobe = [tee, hoodie, jeans, coat]
    const has = (temperatureCelsius: number) => generateOutfitCandidates(wardrobe, { occasion: 'Diario', temperatureCelsius })[0]!.garments.some((item) => item.id === 'coat')
    expect(has(2)).toBe(true)
    expect(has(20)).toBe(false)
  })

  it('counts warm and cool fibres', () => {
    const wool = garment('wool', 'Top', { subcategory: 'Camiseta', composition: '100 % lana' })
    expect(thermal([wool, jeans], 15)).toBeGreaterThan(thermal([tee, jeans], 15))
  })

  it('warns when nothing fits the weather instead of claiming it does', () => {
    const hot = scoreOutfit([hoodie, jeans], { occasion: 'Diario', temperatureCelsius: 30 })
    expect(hot.warnings.join()).toMatch(/Puede darte calor a 30 °C/)
    expect(hot.explanation.join()).not.toMatch(/30 °C/)
    expect(scoreOutfit([tee, shorts], { occasion: 'Diario', temperatureCelsius: 30 }).explanation.join()).toMatch(/Bien para 30 °C/)
    expect(scoreOutfit([tee, shorts], { occasion: 'Diario', temperatureCelsius: 2 }).warnings.join()).toMatch(/Puede darte frío a 2 °C/)
  })

  it('prepares for rain', () => {
    const raincoat = garment('raincoat', 'Capa', { subcategory: 'Chubasquero' })
    const sandals = garment('sandals', 'Calzado', { subcategory: 'Sandalias' })
    const rainy = { occasion: 'Diario', temperatureCelsius: 18, weatherConditions: ['lluvia'] }
    expect(scoreOutfit([tee, jeans, raincoat], rainy).explanation.join()).toMatch(/lluvia/)
    expect(scoreOutfit([tee, jeans, sandals], rainy).warnings.join()).toMatch(/Calzado abierto/)
    expect(scoreOutfit([tee, jeans, sandals], rainy).scores.thermal).toBeLessThan(scoreOutfit([tee, jeans, sandals], { ...rainy, weatherConditions: [] }).scores.thermal)
  })

  it('keeps garments out of season out, unless there is nothing else or they are pinned', () => {
    const wardrobe = [garment('summer', 'Bottom', { seasons: ['Verano'] }), garment('wool', 'Bottom', { seasons: ['Otoño', 'Invierno'] }), hoodie]
    const ids = (context: Parameters<typeof generateOutfitCandidates>[1]) => generateOutfitCandidates(wardrobe, context).flatMap((candidate) => candidate.garments.map((item) => item.id))
    expect(ids({ occasion: 'Diario', temperatureCelsius: 2 })).not.toContain('summer')
    expect(ids({ occasion: 'Diario', season: 'Invierno' })).not.toContain('summer')
    expect(ids({ occasion: 'Diario', temperatureCelsius: 2, includeGarmentIds: ['summer'] })).toContain('summer')
    expect(ids({ occasion: 'Diario', temperatureCelsius: 30 })).toContain('summer')
    expect(ids({ occasion: 'Diario', temperatureCelsius: 30 })).not.toContain('wool')
    expect(seasonOfDate(new Date(2026, 10, 2))).toBe('Otoño')
    expect(seasonOfDate(new Date(2026, 0, 15))).toBe('Invierno')
  })
})

describe('how the outfit looks', () => {
  const visual = (first: Partial<Garment>, second: Partial<Garment>, third?: Partial<Garment>) =>
    scoreOutfit([garment('top', 'Top', first), garment('bottom', 'Bottom', second), ...(third ? [garment('shoe', 'Calzado', third)] : [])], diario).scores.visualStyle

  it('prefers one accent over neutrals, and clashing accents least', () => {
    const accent = visual({ colors: ['Rojo'] }, { colors: ['Negro'] })
    const neutrals = visual({ colors: ['Blanco'] }, { colors: ['Negro'] })
    const neighbours = visual({ colors: ['Rojo'] }, { colors: ['Naranja'] })
    const clash = visual({ colors: ['Rojo'] }, { colors: ['Verde'] }, { colors: ['Morado'] })
    const off = visual({ colors: ['Amarillo'] }, { colors: ['Morado'] })
    expect(accent).toBeGreaterThan(neutrals)
    expect(neutrals).toBeGreaterThan(off)
    expect(neighbours).toBeGreaterThan(off)
    expect(off).toBeGreaterThan(clash)
  })

  it('finds black with navy duller than black with white', () => {
    expect(visual({ colors: ['Blanco'] }, { colors: ['Negro'] })).toBeGreaterThan(visual({ colors: ['Azul marino'] }, { colors: ['Negro'] }))
  })

  it('compares main colours and rewards one that echoes another garment', () => {
    expect(visual({ colors: ['Rojo', 'Verde'] }, { colors: ['Negro'] })).toBe(visual({ colors: ['Rojo'] }, { colors: ['Negro'] }))
    expect(visual({ colors: ['Rojo', 'Naranja'] }, { colors: ['Naranja'] })).toBeGreaterThan(visual({ colors: ['Rojo'] }, { colors: ['Naranja'] }))
  })

  it('values one print with plain garments over two different prints', () => {
    const pattern = (first: string, second: string) => visual({ pattern: first }, { pattern: second })
    expect(pattern('Rayas', 'Liso')).toBeGreaterThan(pattern('Rayas', 'Rayas'))
    expect(pattern('Rayas', 'Rayas')).toBeGreaterThan(pattern('Rayas', 'Cuadros'))
  })

  it('explains the outfit in words', () => {
    expect(scoreOutfit([garment('top', 'Top', { colors: ['Rojo'], pattern: 'Liso' }), garment('bottom', 'Bottom', { colors: ['Negro'], pattern: 'Rayas' })], diario).explanation)
      .toEqual(expect.arrayContaining(['Encaja con diario', 'Un color protagonista', 'Un solo estampado']))
    expect(fitLabel(90)).toBe('Encaje excelente')
    expect(fitLabel(50)).toBe('Encaje justo')
  })
})

describe('occasion', () => {
  const occasion = (context: string, ...garments: Garment[]) => scoreOutfit(garments, { occasion: context }).scores.occasion

  it('prefers garments whose range of levels reaches the occasion', () => {
    const jeans = garment('jeans', 'Bottom', { dressLevels: ['Diario', 'Arreglado'] })
    const suit = garment('suit', 'Bottom', { dressLevels: ['Arreglado', 'Formal'] })
    const shirt = garment('shirt', 'Top', { dressLevels: ['Diario', 'Arreglado', 'Formal'] })
    expect(occasion('Diario', shirt, jeans)).toBeGreaterThan(occasion('Diario', shirt, suit))
    const formal = generateOutfitCandidates([shirt, jeans, suit], { occasion: 'Formal' })
    expect(formal.every((candidate) => !candidate.garments.some((item) => item.id === 'jeans'))).toBe(true)
  })

  it('notices a piece out of place, and pieces that do not belong together', () => {
    const shirt = garment('shirt', 'Top', { dressLevels: ['Arreglado'] })
    const trousers = garment('trousers', 'Bottom', { dressLevels: ['Arreglado'] })
    const tracksuit = garment('tracksuit', 'Bottom', { dressLevels: ['Deportivo'] })
    const heels = garment('heels', 'Calzado', { dressLevels: ['Formal'] })
    expect(occasion('Arreglado', shirt, trousers)).toBeGreaterThan(occasion('Arreglado', shirt, tracksuit))
    expect(scoreOutfit([tracksuit, shirt, heels], { occasion: 'Diario' }).warnings.join()).toMatch(/estilos muy distintos/)
  })
})

describe('what the user does', () => {
  const pair = [garment('top', 'Top'), garment('bottom', 'Bottom')]

  it('learns from likes and dislikes, forgetting with time', () => {
    const score = (feedback: OutfitFeedback[]) => scoreOutfit(pair, diario, { feedback, now }).scores.preference
    expect(score([event('like', ['top', 'bottom'])])).toBeGreaterThan(score([]))
    expect(score([event('dislike', ['top', 'bottom'])])).toBeLessThan(score([]))
    expect(score([event('like', ['top', 'bottom'], 300)])).toBeLessThan(score([event('like', ['top', 'bottom'], 1)]))
  })

  it('values a pair that went well over its garments separately', () => {
    const score = (feedback: OutfitFeedback[]) => scoreOutfit(pair, diario, { feedback, now }).scores.preference
    expect(score([event('saved', ['top', 'bottom'])])).toBeGreaterThan(score([event('saved', ['top', 'other'])]))
  })

  it('ignores pinning or excluding a garment, which says nothing about liking it', () => {
    const score = (feedback: OutfitFeedback[]) => scoreOutfit(pair, diario, { feedback, now }).scores.preference
    expect(score([event('included', ['top']), event('excluded', ['bottom'])])).toBe(score([]))
  })

  it('applies personal preferences', () => {
    const coloured = [garment('top', 'Top', { colors: ['Azul'] }), garment('bottom', 'Bottom', { colors: ['Negro'] })]
    const preferences = { id: 'current' as const, preferredColors: ['Azul'], preferredStyles: [], feedbackWeights: {}, updatedAt: '' }
    expect(scoreOutfit(coloured, diario, { preferences }).scores.preference).toBeGreaterThan(scoreOutfit(coloured, diario).scores.preference)
  })

  it('rests what was just worn, and says so', () => {
    const rotation = (days: number) => scoreOutfit(pair, diario, { wear: [{ garmentIds: ['top'], at: daysAgo(days) }], now })
    expect(rotation(1).scores.rotation).toBeLessThan(rotation(5).scores.rotation)
    expect(rotation(5).scores.rotation).toBeLessThan(rotation(30).scores.rotation)
    expect(rotation(1).warnings.join()).toMatch(/hace poco/)
    expect(rotation(30).explanation.join()).toMatch(/hace tiempo/)
    expect(scoreOutfit(pair, diario, { wear: [{ garmentIds: ['top', 'bottom'], at: daysAgo(10) }], now }).scores.rotation)
      .toBeLessThan(scoreOutfit(pair, diario, { wear: [{ garmentIds: ['top'], at: daysAgo(10) }, { garmentIds: ['bottom'], at: daysAgo(10) }], now }).scores.rotation)
  })

  it('prefers what has not been worn lately when there is a choice', () => {
    const wardrobe = [garment('worn-top', 'Top'), garment('rested-top', 'Top'), garment('bottom', 'Bottom')]
    const [best] = generateOutfitCandidates(wardrobe, diario, { wear: [{ garmentIds: ['worn-top'], at: daysAgo(1) }], now })
    expect(best!.garments.map((item) => item.id)).toContain('rested-top')
  })

  it('avoids repeating a day of a plan in the making', () => {
    const outfit: Outfit = { id: 'recent', garmentIds: ['top', 'bottom'], occasion: 'Diario', score: 80, createdAt: daysAgo(0), favorite: false }
    expect(scoreOutfit(pair, diario, { recentOutfits: [outfit] }).scores.rotation).toBeLessThan(scoreOutfit(pair, diario).scores.rotation)
  })
})

describe('putting an outfit together piece by piece', () => {
  it('replaces the garment of the same role, and a dress takes the place of top and bottom', () => {
    const top = garment('top', 'Top')
    const bottom = garment('bottom', 'Bottom')
    const shoe = garment('shoe', 'Calzado')
    const dress = garment('dress', 'Una pieza')
    expect(withGarment([top, bottom, shoe], garment('other', 'Top')).map((item) => item.id)).toEqual(['bottom', 'shoe', 'other'])
    expect(withGarment([top, bottom, shoe], dress).map((item) => item.id)).toEqual(['shoe', 'dress'])
    expect(withGarment([dress, shoe], top).map((item) => item.id)).toEqual(['shoe', 'top'])
  })

  it('offers the garments of a slot, the ones that go best first', () => {
    const top = garment('top', 'Top', { colors: ['Rojo'] })
    const black = garment('black', 'Bottom', { colors: ['Negro'] })
    const green = garment('green', 'Bottom', { colors: ['Verde'] })
    const washing = garment('washing', 'Bottom', { colors: ['Negro'], availability: 'laundry' })
    const options = optionsForRole('Bottom', [top, green], [top, black, green, washing], diario)
    expect(options.map((option) => option.garment.id)).toEqual(['black'])
    const fromScratch = optionsForRole('Bottom', [top], [top, green, black], diario)
    expect(fromScratch.map((option) => option.garment.id)).toEqual(['black', 'green'])
  })
})

describe('when there is nothing to propose', () => {
  const wardrobe = [garment('top', 'Top'), garment('bottom', 'Bottom'), garment('coat', 'Capa'), garment('coat-2', 'Capa')]

  it('says what the user can change', () => {
    expect(explainNoOutfits(wardrobe, { occasion: 'Diario', includeGarmentIds: ['coat', 'coat-2'] })).toMatch(/no pueden ir juntas/)
    expect(explainNoOutfits(wardrobe, { occasion: 'Formal' })).toMatch(/«Formal»/)
    expect(explainNoOutfits([garment('top', 'Top')], diario)).toMatch(/una parte de arriba y una de abajo/)
    expect(explainNoOutfits([garment('top', 'Top'), garment('bottom', 'Bottom')], { occasion: 'Frío y capas' })).toMatch(/capa de abrigo/)
  })
})

// Phase 4: validation with small, large, incomplete and random wardrobes, and extreme weather.

/** A repeatable sequence of numbers in [0, 1), so a failing case can be run again. */
function random(seed: number) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = state
    value = Math.imul(value ^ (value >>> 15), value | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296
  }
}

const ROLES: Garment['role'][] = ['Top', 'Top', 'Bottom', 'Bottom', 'Una pieza', 'Capa', 'Calzado', 'Accesorio']
const SUBCATEGORIES: Partial<Record<Garment['role'], string[]>> = {
  Top: ['Camiseta', 'Camisa', 'Jersey', 'Sudadera con capucha', 'Camiseta de tirantes', ''],
  Bottom: ['Vaqueros', 'Pantalón corto', 'Falda', 'Pantalón de chándal', ''],
  'Una pieza': ['Vestido', 'Mono', ''],
  Capa: ['Abrigo', 'Plumífero', 'Chubasquero', 'Blazer', 'Chaleco', ''],
  Calzado: ['Zapatillas', 'Sandalias', 'Botas', 'Tacones', ''],
  Accesorio: ['Bufanda', 'Gorro', '']
}
const COLOURS = ['Negro', 'Blanco', 'Gris', 'Azul marino', 'Rojo', 'Verde', 'Azul', 'Multicolor', 'Beige']
const SEASONS = ['Primavera', 'Verano', 'Otoño', 'Invierno'] as const
const LEVELS = ['Deportivo', 'Diario', 'Arreglado', 'Formal'] as const
const OCCASIONS = ['Diario', 'Arreglado', 'Formal', 'Deportivo', 'Frío y capas', 'Calor y pocas capas', 'Viaje']
const TEMPERATURES = [undefined, -25, -8, 0, 6, 12, 18, 24, 31, 38, 48]

function pick<T>(next: () => number, list: readonly T[]): T {
  return list[Math.floor(next() * list.length)]!
}

function some<T>(next: () => number, list: readonly T[], chance = 0.4): T[] {
  return list.filter(() => next() < chance)
}

/** A wardrobe as users leave it: many garments without some or all of their attributes, some in the wash. */
function randomWardrobe(next: () => number, size: number): Garment[] {
  return Array.from({ length: size }, (_, index) => {
    const role = pick(next, ROLES)
    const bare = next() < 0.25
    return garment(`g${index}`, role, {
      subcategory: bare ? '' : pick(next, SUBCATEGORIES[role] ?? ['']),
      colors: bare ? [] : some(next, COLOURS, 0.2),
      seasons: bare ? [] : some(next, SEASONS),
      styles: bare ? [] : some(next, ['Minimalista', 'Urbano', 'Clásico'], 0.3),
      dressLevels: bare ? [] : some(next, LEVELS, 0.5),
      pattern: bare || next() < 0.5 ? undefined : pick(next, ['Liso', 'Rayas', 'Cuadros']),
      composition: next() < 0.2 ? pick(next, ['100 % lana', '100 % lino', '95 % algodón']) : undefined,
      availability: next() < 0.15 ? pick(next, ['laundry', 'unavailable'] as const) : next() < 0.1 ? 'available' : undefined
    })
  })
}

function randomContext(next: () => number, garments: Garment[]) {
  const temperatureCelsius = pick(next, TEMPERATURES)
  const spread = Math.floor(next() * 14)
  const ids = garments.map((item) => item.id)
  return {
    occasion: pick(next, OCCASIONS),
    temperatureCelsius,
    ...(temperatureCelsius !== undefined && next() < 0.5 ? { temperatureLow: temperatureCelsius - spread / 2, temperatureHigh: temperatureCelsius + spread / 2 } : {}),
    weatherConditions: some(next, ['lluvia', 'viento', 'nieve', 'despejado', 'lluvia probable'], 0.25),
    season: next() < 0.5 ? pick(next, SEASONS) : undefined,
    includeGarmentIds: ids.length && next() < 0.3 ? [pick(next, ids)] : undefined,
    excludeGarmentIds: ids.length && next() < 0.3 ? some(next, ids, 0.1) : undefined,
    desiredStyle: next() < 0.2 ? 'Urbano' : undefined
  }
}

const inRange = (value: number) => Number.isFinite(value) && value >= 0 && value <= 100
const isAvailableGarment = (item: Garment) => item.availability !== 'laundry' && item.availability !== 'unavailable'

describe('validation with random wardrobes', () => {
  it('only proposes outfits that can be worn and respect what was asked, and explains when there are none', () => {
    let checked = 0
    let empty = 0
    for (let seed = 1; seed <= 300; seed += 1) {
      const next = random(seed)
      const garments = randomWardrobe(next, Math.floor(next() * 40))
      const context = randomContext(next, garments)
      const candidates = generateOutfitCandidates(garments, context, { now, seed: String(seed) })
      const label = `seed ${seed}: ${JSON.stringify(context)}`
      expect(candidates.length, label).toBeLessThanOrEqual(5)
      expect(new Set(candidates.map((candidate) => outfitKey(candidate.garments))).size, label).toBe(candidates.length)
      if (!candidates.length) {
        empty += 1
        expect(explainNoOutfits(garments, context), label).toMatch(/\S/)
      }
      const pinned = new Set(context.includeGarmentIds ?? [])
      for (const candidate of candidates) {
        checked += 1
        const ids = candidate.garments.map((item) => item.id)
        const roles = candidate.garments.map((item) => item.role)
        expect(inRange(candidate.score), label).toBe(true)
        for (const value of Object.values(candidate.scores)) expect(inRange(value), label).toBe(true)
        expect(new Set(ids).size, label).toBe(ids.length)
        // One garment per role (two tops only as a T-shirt under one that goes over it), and a base of top and
        // bottom or a one-piece, never both.
        const layered = topLayers(candidate.garments).under ? 1 : 0
        expect(roles.filter((role) => role === 'Top').length, label).toBeLessThanOrEqual(1 + layered)
        expect(new Set(roles).size, label).toBe(roles.length - layered)
        const onePiece = roles.includes('Una pieza')
        expect(onePiece ? !roles.includes('Top') && !roles.includes('Bottom') : roles.includes('Top') && roles.includes('Bottom'), label).toBe(true)
        for (const id of pinned) expect(ids, label).toContain(id)
        for (const id of context.excludeGarmentIds ?? []) expect(ids, label).not.toContain(id)
        for (const item of candidate.garments) {
          if (pinned.has(item.id)) continue
          expect(isAvailableGarment(item), label).toBe(true)
          if (context.occasion === 'Formal') expect(!item.dressLevels.length || item.dressLevels.includes('Formal'), label).toBe(true)
        }
        if (context.occasion === 'Frío y capas') expect(roles, label).toContain('Capa')
        if (context.occasion === 'Calor y pocas capas') expect(candidate.garments.some((item) => item.role === 'Capa' && !pinned.has(item.id)), label).toBe(false)
        expect(candidate.explanation.every((text) => text.trim().length > 0) && candidate.warnings.every((text) => text.trim().length > 0), label).toBe(true)
      }
    }
    // The sample covers both cases.
    expect(checked).toBeGreaterThan(300)
    expect(empty).toBeGreaterThan(10)
  })

  it('always proposes something when there is an available top and bottom and nothing pinned', () => {
    for (let seed = 1; seed <= 200; seed += 1) {
      const next = random(seed * 7)
      const garments = [...randomWardrobe(next, Math.floor(next() * 20)), garment('base-top', 'Top', { dressLevels: [] }), garment('base-bottom', 'Bottom', { dressLevels: [] })]
      const context = { ...randomContext(next, garments), includeGarmentIds: undefined, excludeGarmentIds: undefined }
      // Only «Frío y capas» insists on a layer, which may be missing.
      if (context.occasion === 'Frío y capas') continue
      expect(generateOutfitCandidates(garments, context, { now }).length, `seed ${seed * 7}: ${JSON.stringify(context)}`).toBeGreaterThan(0)
    }
  })
})

describe('validation with small and incomplete wardrobes', () => {
  const bare = (id: string, role: Garment['role']) => garment(id, role, { subcategory: '', colors: [], seasons: [], styles: [], dressLevels: [] })

  it('gives the single possible outfit once, and nothing more when it has been seen', () => {
    const only = [garment('top', 'Top'), garment('bottom', 'Bottom')]
    const [candidate, ...rest] = generateOutfitCandidates(only, diario)
    expect(rest).toEqual([])
    expect(candidate!.garments.map((item) => item.id).sort()).toEqual(['bottom', 'top'])
    expect(generateOutfitCandidates(only, diario, { skip: new Set([outfitKey(candidate!.garments)]) })).toEqual([])
  })

  it('dresses with a one-piece alone, and without shoes when there are none', () => {
    const [candidate] = generateOutfitCandidates([garment('dress', 'Una pieza')], diario)
    expect(candidate!.garments.map((item) => item.id)).toEqual(['dress'])
  })

  it('works with garments that have no attributes at all, for every occasion and temperature', () => {
    const garments = [bare('top', 'Top'), bare('bottom', 'Bottom'), bare('dress', 'Una pieza'), bare('coat', 'Capa'), bare('shoe', 'Calzado')]
    for (const occasion of OCCASIONS) {
      for (const temperatureCelsius of TEMPERATURES) {
        const candidates = generateOutfitCandidates(garments, { occasion, temperatureCelsius }, { now })
        const label = `${occasion} ${temperatureCelsius}`
        expect(candidates.length, label).toBeGreaterThan(0)
        for (const candidate of candidates) {
          expect(inRange(candidate.score), label).toBe(true)
          // Nothing is said about colours or levels the garments do not have.
          expect(candidate.explanation.join(' '), label).not.toMatch(/color|tono|neutros|estampado|Encaja con/i)
        }
      }
    }
  })

  it('leaves out what is in the wash, and says so when nothing is left', () => {
    const washed = [garment('top', 'Top', { availability: 'laundry' }), garment('bottom', 'Bottom'), garment('dress', 'Una pieza', { availability: 'unavailable' })]
    expect(generateOutfitCandidates(washed, diario)).toEqual([])
    expect(explainNoOutfits(washed, diario)).toMatch(/lavadora/)
    expect(optionsForRole('Top', [], washed, diario)).toEqual([])
    // A garment in the wash can still be worn if the user pins it.
    expect(generateOutfitCandidates(washed, { ...diario, includeGarmentIds: ['top'] })[0]!.garments.map((item) => item.id).sort()).toEqual(['bottom', 'top'])
  })

  it('finds no outfit for a pinned garment that is also excluded or no longer exists', () => {
    expect(generateOutfitCandidates(basicWardrobe(), { ...diario, includeGarmentIds: ['top'], excludeGarmentIds: ['top'] })).toEqual([])
    expect(generateOutfitCandidates(basicWardrobe(), { ...diario, includeGarmentIds: ['deleted'] })).toEqual([])
  })
})

describe('validation with extreme temperatures', () => {
  const wardrobe = [
    garment('tank', 'Top', { subcategory: 'Camiseta de tirantes' }),
    garment('jumper', 'Top', { subcategory: 'Jersey', composition: '100 % lana' }),
    garment('shorts', 'Bottom', { subcategory: 'Pantalón corto' }),
    garment('jeans', 'Bottom', { subcategory: 'Vaqueros' }),
    garment('down', 'Capa', { subcategory: 'Plumífero' }),
    garment('sandals', 'Calzado', { subcategory: 'Sandalias' }),
    garment('boots', 'Calzado', { subcategory: 'Botas' })
  ]

  it('dresses warmly at -20 °C and lightly at 45 °C', () => {
    const [cold] = generateOutfitCandidates(wardrobe, { occasion: 'Diario', temperatureCelsius: -20 }, { now })
    expect(cold!.garments.map((item) => item.id)).toEqual(expect.arrayContaining(['jumper', 'jeans', 'down', 'boots']))
    const [hot] = generateOutfitCandidates(wardrobe, { occasion: 'Diario', temperatureCelsius: 45 }, { now })
    expect(hot!.garments.map((item) => item.id)).toEqual(expect.arrayContaining(['tank', 'shorts']))
    expect(hot!.garments.some((item) => item.role === 'Capa')).toBe(false)
  })

  it('warns instead of praising when the wardrobe cannot cope with the weather', () => {
    const summer = [garment('tank', 'Top', { subcategory: 'Camiseta de tirantes' }), garment('shorts', 'Bottom', { subcategory: 'Pantalón corto' })]
    const [frozen] = generateOutfitCandidates(summer, { occasion: 'Diario', temperatureCelsius: -20 }, { now })
    expect(frozen!.warnings.join()).toMatch(/Puede darte frío a -20 °C/)
    expect(frozen!.explanation.join()).not.toMatch(/Bien para/)
    const winter = [garment('jumper', 'Top', { subcategory: 'Jersey', composition: '100 % lana' }), garment('jeans', 'Bottom', { subcategory: 'Vaqueros' })]
    expect(generateOutfitCandidates(winter, { occasion: 'Diario', temperatureCelsius: 45 }, { now })[0]!.warnings.join()).toMatch(/Puede darte calor a 45 °C/)
  })

  it('asks for a layer for «Frío y capas» and explains when there is none', () => {
    const noLayer = wardrobe.filter((item) => item.role !== 'Capa')
    expect(generateOutfitCandidates(noLayer, { occasion: 'Frío y capas', temperatureCelsius: -20 })).toEqual([])
    expect(explainNoOutfits(noLayer, { occasion: 'Frío y capas' })).toMatch(/capa de abrigo/)
  })
})

describe('validation with large wardrobes', () => {
  it('generates from 2000 garments quickly and still within the rules', () => {
    const garments = randomWardrobe(random(2026), 2000)
    const started = performance.now()
    const candidates = generateOutfitCandidates(garments, { occasion: 'Diario', temperatureCelsius: 12, weatherConditions: ['lluvia'] }, { now, seed: 'large' })
    const elapsed = performance.now() - started
    expect(candidates).toHaveLength(5)
    expect(candidates.every((candidate) => candidate.garments.every(isAvailableGarment))).toBe(true)
    // Generous: the search keeps a few garments per role, so its time barely depends on the size of the wardrobe.
    expect(elapsed).toBeLessThan(1500)
  })
})

describe('jewellery (its own role since taxonomy v6)', () => {
  const base = () => [
    garment('camisa', 'Top', { colors: ['Blanco'] }),
    garment('pantalon', 'Bottom', { colors: ['Negro'] }),
    garment('zapatos', 'Calzado', { colors: ['Negro'] })
  ]
  const jewel = (id: string, colour: string, extras: Partial<Garment> = {}) => garment(id, 'Joya', { category: 'Joyería', subcategory: 'Collar', colors: [colour], dressLevels: ['Diario', 'Arreglado', 'Formal'], ...extras })

  it('adds a piece to the outfit, without competing with a bag, and none for sport', () => {
    const wardrobe = [...base(), garment('bolso', 'Accesorio', { category: 'Accesorio', subcategory: 'Bolso', colors: ['Negro'] }), jewel('collar', 'Plateado')]
    const [best] = generateOutfitCandidates(wardrobe, { occasion: 'Arreglado', temperatureCelsius: 18 })
    expect(best!.garments.map((item) => item.id)).toContain('collar')
    const sport = generateOutfitCandidates(wardrobe, { occasion: 'Deportivo', temperatureCelsius: 18 })
    expect(sport.flatMap((outfit) => outfit.garments).some((item) => item.role === 'Joya')).toBe(false)
  })

  it('puts the pinned pieces in every outfit, and warns when gold and silver are mixed', () => {
    const wardrobe = [...base(), jewel('collar', 'Dorado'), jewel('pulsera', 'Plateado', { subcategory: 'Pulsera' })]
    const found = generateOutfitCandidates(wardrobe, { occasion: 'Diario', temperatureCelsius: 18, includeGarmentIds: ['collar', 'pulsera'] })
    expect(found.length).toBeGreaterThan(0)
    for (const outfit of found) expect(outfit.garments.map((item) => item.id)).toEqual(expect.arrayContaining(['collar', 'pulsera']))
    expect(found[0]!.warnings).toContain('Mezcla joyas doradas y plateadas')
    const matched = scoreOutfit([...base(), jewel('collar', 'Dorado')], { occasion: 'Diario', temperatureCelsius: 18 })
    expect(matched.warnings).not.toContain('Mezcla joyas doradas y plateadas')
    expect(found[0]!.score).toBeLessThan(scoreOutfit([...base(), jewel('collar', 'Dorado'), jewel('pulsera', 'Dorado', { subcategory: 'Pulsera' })], { occasion: 'Diario', temperatureCelsius: 18 }).score)
  })
})

describe('shorts only for heat', () => {
  const wardrobe = () => [
    garment('camiseta', 'Top', { subcategory: 'Camiseta', seasons: ['Primavera', 'Verano', 'Otoño', 'Invierno'] }),
    garment('vaqueros', 'Bottom', { subcategory: 'Vaqueros', seasons: ['Primavera', 'Verano', 'Otoño', 'Invierno'] }),
    garment('short', 'Bottom', { subcategory: 'Pantalón corto', seasons: ['Primavera', 'Verano'] })
  ]
  const bottoms = (context: Parameters<typeof generateOutfitCandidates>[1]) => new Set(generateOutfitCandidates(wardrobe(), context).flatMap((outfit) => outfit.garments.filter((item) => item.role === 'Bottom').map((item) => item.id)))

  it('leaves shorts out of a cool day, and of autumn and winter without a forecast', () => {
    expect(bottoms({ occasion: 'Diario', temperatureCelsius: 14 })).toEqual(new Set(['vaqueros']))
    expect(bottoms({ occasion: 'Diario', season: 'Otoño' })).toEqual(new Set(['vaqueros']))
    expect(bottoms({ occasion: 'Diario', season: 'Invierno' })).toEqual(new Set(['vaqueros']))
  })

  it('proposes them in the heat, in summer without a forecast, and when pinned', () => {
    expect(bottoms({ occasion: 'Diario', temperatureCelsius: 26 })).toContain('short')
    expect(bottoms({ occasion: 'Diario', season: 'Verano' })).toContain('short')
    expect(bottoms({ occasion: 'Diario', temperatureCelsius: 12, includeGarmentIds: ['short'] })).toEqual(new Set(['short']))
  })
})

describe('basic garments', () => {
  // A plain white T-shirt has no style and needs a jacket in autumn: none of that should keep it out.
  const tee = garment('tee', 'Top', { subcategory: 'Camiseta', colors: ['Blanco'], pattern: 'Liso' })
  const sweatshirt = garment('sweatshirt', 'Top', { subcategory: 'Sudadera', colors: ['Azul marino'], pattern: 'Liso', styles: ['Urbano'] })
  const trousers = garment('trousers', 'Bottom', { subcategory: 'Pantalón', colors: ['Gris'], pattern: 'Liso' })
  const trainers = garment('trainers', 'Calzado', { subcategory: 'Zapatillas', colors: ['Negro'], pattern: 'Liso', styles: ['Urbano'] })
  const jacket = garment('jacket', 'Capa', { subcategory: 'Chaqueta', colors: ['Beige'], pattern: 'Liso' })
  const autumn = { occasion: 'Diario', season: 'Otoño' as const }

  it('one styled piece among garments without style is not a clash of styles', () => {
    const oneStyled = scoreOutfit([tee, trousers, trainers], autumn).scores.visualStyle
    const noneStyled = scoreOutfit([tee, trousers, garment('plain-shoes', 'Calzado', { subcategory: 'Zapatillas', colors: ['Negro'], pattern: 'Liso' })], autumn).scores.visualStyle
    expect(oneStyled).toBeGreaterThanOrEqual(noneStyled)
  })

  it('taste counts per garment: an extra piece in no preferred colour does not lower it', () => {
    const preferences = { id: 'current' as const, preferredColors: ['Rojo'], preferredStyles: [], feedbackWeights: {}, updatedAt: '' }
    const three = scoreOutfit([tee, trousers, trainers], autumn, { preferences }).scores.preference
    const four = scoreOutfit([tee, trousers, jacket, trainers], autumn, { preferences }).scores.preference
    expect(four).toBe(three)
  })

  it('a T-shirt under a jacket, a little warm for the day, is close to a sweatshirt that is just right', () => {
    const withJacket = scoreOutfit([tee, trousers, jacket, trainers], autumn)
    const sweat = scoreOutfit([sweatshirt, trousers, trainers], autumn)
    expect(withJacket.scores.thermal).toBeGreaterThanOrEqual(92)
    expect(sweat.score - withJacket.score).toBeLessThan(2)
    // Too warm without anything to take off is still a real cost.
    const heavy = garment('heavy', 'Top', { subcategory: 'Jersey', composition: '100% lana', colors: ['Gris'] })
    expect(scoreOutfit([heavy, trousers, trainers], { ...autumn, temperatureCelsius: 22 }).scores.thermal).toBeLessThan(85)
  })

  it('says «Un solo estampado» only when there is one print', () => {
    expect(scoreOutfit([tee, trousers, trainers], autumn).explanation).not.toContain('Un solo estampado')
    const printed = { ...tee, pattern: 'Rayas' }
    expect(scoreOutfit([printed, trousers, trainers], autumn).explanation).toContain('Un solo estampado')
  })

  it('come out in autumn about as often as the other tops', () => {
    const tops = ['a', 'b', 'c', 'd'].map((id) => ({ ...sweatshirt, id: `sweat-${id}` }))
    const wardrobe = [tee, ...tops, trousers, garment('jeans', 'Bottom', { subcategory: 'Vaqueros', colors: ['Azul'], pattern: 'Liso' }), trainers, jacket]
    let withTee = 0
    for (const day of ['1', '2', '3', '4', '5', '6']) {
      withTee += generateOutfitCandidates(wardrobe, autumn, { seed: day }).filter((outfit) => outfit.garments.includes(tee)).length
    }
    // One top in five: about 6 of the 30 outfits.
    expect(withTee).toBeGreaterThanOrEqual(4)
  })
})

describe('accessories and jewellery', () => {
  const base = [garment('top', 'Top'), garment('bottom', 'Bottom'), garment('shoe', 'Calzado')]
  const earrings = garment('earrings', 'Joya', { subcategory: 'Pendientes', colors: ['Dorado'] })
  const hoops = garment('hoops', 'Joya', { subcategory: 'Pendientes', colors: ['Dorado'] })
  const watch = garment('watch', 'Joya', { subcategory: 'Reloj', colors: ['Plateado'] })
  const bag = garment('bag', 'Accesorio', { subcategory: 'Bolso' })
  const belt = garment('belt', 'Accesorio', { subcategory: 'Cinturón' })

  it('are added to those worn, as many as wanted, or take the place of the one touched', () => {
    const worn = withGarment(withGarment(withGarment(base, earrings), hoops), bag)
    expect(worn.map((item) => item.id)).toEqual(['top', 'bottom', 'shoe', 'earrings', 'hoops', 'bag'])
    expect(withGarment(worn, belt, bag).map((item) => item.id)).toEqual(['top', 'bottom', 'shoe', 'earrings', 'hoops', 'belt'])
    // The same piece is not worn twice.
    expect(withGarment(worn, hoops).filter((item) => item.id === 'hoops')).toHaveLength(1)
  })

  it('are offered together in the accessory place, without those already worn', () => {
    const offered = optionsForRole('Accesorio', [...base, earrings], [...base, earrings, hoops, watch, bag], diario).map((option) => option.garment.id)
    expect(offered.sort()).toEqual(['bag', 'hoops', 'watch'])
    // Each is scored added to what is worn, not instead of it.
    const withHoops = optionsForRole('Joya', [...base, earrings], [...base, earrings, hoops], diario)[0]!
    expect(withHoops.candidate.garments.map((item) => item.id)).toContain('earrings')
  })

  it('pinned several at once, all of them go in every outfit proposed', () => {
    const wardrobe = [...base, garment('top-2', 'Top'), earrings, hoops, bag, belt]
    const context = { occasion: 'Diario', includeGarmentIds: ['earrings', 'hoops', 'bag', 'belt'] }
    const results = generateOutfitCandidates(wardrobe, context)
    expect(results.length).toBeGreaterThan(0)
    for (const result of results) expect(result.garments.map((item) => item.id)).toEqual(expect.arrayContaining(['earrings', 'hoops', 'bag', 'belt']))
    expect(explainNoOutfits(wardrobe, context)).not.toMatch(/no pueden ir juntas/)
  })
})

describe('tops in layers', () => {
  const tee = garment('tee', 'Top', { subcategory: 'Camiseta', colors: ['Blanco'], pattern: 'Liso' })
  const longTee = garment('long-tee', 'Top', { subcategory: 'Camiseta de manga larga', colors: ['Gris'], pattern: 'Liso' })
  const sweatshirt = garment('sweatshirt', 'Top', { subcategory: 'Sudadera', colors: ['Azul marino'], pattern: 'Liso' })
  const jumper = garment('jumper', 'Top', { subcategory: 'Jersey', colors: ['Gris'], pattern: 'Liso' })
  const polo = garment('polo', 'Top', { subcategory: 'Polo', colors: ['Blanco'], pattern: 'Liso' })
  const jeans = garment('jeans', 'Bottom', { subcategory: 'Vaqueros', colors: ['Azul'], pattern: 'Liso' })
  const trainers = garment('trainers', 'Calzado', { subcategory: 'Zapatillas', colors: ['Blanco'], pattern: 'Liso' })
  const wardrobe = [tee, sweatshirt, jeans, trainers]

  it('tells the top seen from the T-shirt under it', () => {
    expect(topLayers([tee, sweatshirt, jeans])).toEqual({ outer: sweatshirt, under: tee })
    expect(topLayers([sweatshirt, jeans])).toEqual({ outer: sweatshirt })
    // A polo does not go over a T-shirt, and two T-shirts are not layers.
    expect(topLayers([tee, polo]).under).toBeUndefined()
    expect(topLayers([tee, longTee]).under).toBeUndefined()
  })

  it('puts a T-shirt under the sweatshirt on a cold day, and not on a warm one', () => {
    const cold = generateOutfitCandidates(wardrobe, { occasion: 'Diario', temperatureCelsius: 10 })
    expect(cold[0]!.garments.map((item) => item.id).sort()).toEqual(['jeans', 'sweatshirt', 'tee', 'trainers'])
    expect(cold[0]!.explanation).toContain('Con camiseta debajo')
    const warm = generateOutfitCandidates(wardrobe, { occasion: 'Diario', temperatureCelsius: 24 })
    expect(warm.every((outfit) => !topLayers(outfit.garments).under)).toBe(true)
    // Layered, it is warmer than the sweatshirt alone.
    expect(scoreOutfit([tee, sweatshirt, jeans, trainers], { occasion: 'Diario', temperatureCelsius: 10 }).scores.thermal)
      .toBeGreaterThan(scoreOutfit([sweatshirt, jeans, trainers], { occasion: 'Diario', temperatureCelsius: 10 }).scores.thermal)
  })

  it('a summer T-shirt still goes under a jumper in winter', () => {
    const summerTee = { ...tee, seasons: ['Primavera' as const, 'Verano' as const] }
    const winter = generateOutfitCandidates([summerTee, jumper, jeans, trainers, garment('coat', 'Capa', { subcategory: 'Abrigo', colors: ['Negro'] })], { occasion: 'Diario', temperatureCelsius: 4 })
    expect(winter.some((outfit) => topLayers(outfit.garments).under?.id === 'tee')).toBe(true)
    // Underneath it warms less than on its own: a thin layer, covered.
    const alone = scoreOutfit([jumper, jeans, trainers], { occasion: 'Diario', temperatureCelsius: 4 }).scores.thermal
    expect(scoreOutfit([summerTee, jumper, jeans, trainers], { occasion: 'Diario', temperatureCelsius: 4 }).scores.thermal).toBeGreaterThan(alone)
  })

  it('in autumn and winter without a forecast a T-shirt goes under the sweatshirt, never in summer', () => {
    const tees = [tee, longTee, garment('tee-2', 'Top', { subcategory: 'Camiseta', colors: ['Negro'], pattern: 'Liso' })]
    const sweatshirts = ['a', 'b', 'c'].map((id) => ({ ...sweatshirt, id: `sweatshirt-${id}` }))
    const wardrobe = [...tees, ...sweatshirts, jeans, garment('trousers', 'Bottom', { subcategory: 'Pantalón', colors: ['Gris'], pattern: 'Liso' }), trainers]
    const layered = (season: 'Otoño' | 'Invierno' | 'Verano') => ['1', '2', '3', '4', '5'].reduce((count, seed) =>
      count + generateOutfitCandidates(wardrobe, { occasion: 'Diario', season }, { seed }).filter((outfit) => topLayers(outfit.garments).under).length, 0)
    expect(layered('Otoño')).toBeGreaterThan(0)
    expect(layered('Invierno')).toBeGreaterThan(0)
    expect(layered('Verano')).toBe(0)
    // In that weather a T-shirt underneath is how a sweatshirt is worn: it never makes the outfit «too warm».
    const autumn = { occasion: 'Diario', season: 'Otoño' as const }
    expect(scoreOutfit([tee, sweatshirt, jeans, trainers], autumn).scores.thermal).toBe(scoreOutfit([sweatshirt, jeans, trainers], autumn).scores.thermal)
    expect(scoreOutfit([tee, sweatshirt, jeans, trainers], autumn).warnings).not.toContain('Puede darte calor')
  })

  it('a pinned T-shirt can get a sweatshirt over it when it is cold', () => {
    const outfits = generateOutfitCandidates(wardrobe, { occasion: 'Diario', temperatureCelsius: 8, includeGarmentIds: ['tee'] })
    expect(outfits.some((outfit) => topLayers(outfit.garments).under?.id === 'tee')).toBe(true)
    expect(explainNoOutfits(wardrobe, { occasion: 'Diario', includeGarmentIds: ['tee', 'sweatshirt'] })).not.toMatch(/no pueden ir juntas/)
    expect(explainNoOutfits([...wardrobe, jumper], { occasion: 'Diario', includeGarmentIds: ['jumper', 'sweatshirt'] })).toMatch(/no pueden ir juntas/)
  })

  it('keeps the T-shirt under a new top that also goes over it, and lets it be changed apart', () => {
    const layered = [tee, sweatshirt, jeans]
    expect(withGarment(layered, jumper).map((item) => item.id).sort()).toEqual(['jeans', 'jumper', 'tee'])
    expect(withGarment(layered, polo).map((item) => item.id).sort()).toEqual(['jeans', 'polo'])
    expect(withGarment(layered, longTee, tee).map((item) => item.id).sort()).toEqual(['jeans', 'long-tee', 'sweatshirt'])
    expect(withUnder([sweatshirt, jeans], tee).map((item) => item.id).sort()).toEqual(['jeans', 'sweatshirt', 'tee'])
    // What can go under: T-shirts only, and nothing under a polo.
    expect(optionsUnder([sweatshirt, jeans], [tee, longTee, polo, jumper, sweatshirt, jeans], diario).map((option) => option.garment.id).sort()).toEqual(['long-tee', 'tee'])
    expect(optionsUnder([polo, jeans], [tee, polo, jeans], diario)).toEqual([])
    expect(optionsForRole('Top', layered, [tee, longTee, sweatshirt, jeans], diario, {}, tee).map((option) => option.garment.id)).toEqual(['long-tee'])
  })
})

describe('a jacket worn as a top', () => {
  const overshirt = garment('overshirt', 'Top', { category: 'Parte superior', subcategory: 'Chaqueta', colors: ['Beige'], pattern: 'Liso' })
  const tee = garment('tee', 'Top', { subcategory: 'Camiseta', colors: ['Blanco'], pattern: 'Liso' })
  const jeans = garment('jeans', 'Bottom', { subcategory: 'Vaqueros', colors: ['Azul'], pattern: 'Liso' })
  const boots = garment('boots', 'Calzado', { subcategory: 'Botas', colors: ['Marrón'], pattern: 'Liso' })
  const denimJacket = garment('denim-jacket', 'Capa', { subcategory: 'Chaqueta', colors: ['Azul'], pattern: 'Liso' })
  const blazer = garment('blazer', 'Capa', { subcategory: 'Blazer', colors: ['Negro'], pattern: 'Liso' })
  const coat = garment('coat', 'Capa', { subcategory: 'Abrigo', colors: ['Negro'], pattern: 'Liso' })
  const withOvershirt = (outfits: ReturnType<typeof generateOutfitCandidates>) => outfits.filter((outfit) => outfit.garments.includes(overshirt))

  it('is the top of the outfit, with a T-shirt under it, never its coat', () => {
    const outfits = withOvershirt(generateOutfitCandidates([overshirt, tee, jeans, boots], { occasion: 'Diario', temperatureCelsius: 16 }))
    expect(outfits.length).toBeGreaterThan(0)
    for (const outfit of outfits) expect(topLayers(outfit.garments)).toEqual({ outer: overshirt, under: tee })
  })

  it('takes a coat over it on a cold day, but no other jacket, blazer or cardigan', () => {
    const outfits = withOvershirt(generateOutfitCandidates([overshirt, tee, jeans, boots, denimJacket, blazer, coat], { occasion: 'Frío y capas', temperatureCelsius: 2 }))
    expect(outfits.length).toBeGreaterThan(0)
    for (const outfit of outfits) {
      const layer = outfit.garments.find((item) => item.role === 'Capa')
      expect(layer?.id).toBe('coat')
    }
  })

  it('goes alone when there is no T-shirt in the wardrobe, and not on a hot day', () => {
    expect(withOvershirt(generateOutfitCandidates([overshirt, jeans, boots], { occasion: 'Diario', temperatureCelsius: 14 })).length).toBeGreaterThan(0)
    expect(withOvershirt(generateOutfitCandidates([overshirt, tee, jeans, boots], { occasion: 'Diario', temperatureCelsius: 28 }))).toEqual([])
  })
})

describe('ideas by style', () => {
  it('puts the aesthetic asked for in every idea when the wardrobe has it', () => {
    const plainTops = ['t1', 't2', 't3', 't4', 't5', 't6', 't7', 't8'].map((id) => garment(id, 'Top', { styles: ['Clásico'] }))
    const minimal = garment('minimal', 'Top', { styles: ['Minimalista'] })
    const bottoms = [garment('b1', 'Bottom'), garment('b2', 'Bottom')]
    const ideas = generateOutfitCandidates([...plainTops, minimal, ...bottoms], { occasion: 'Diario', desiredStyle: 'Minimalista', temperatureCelsius: 18 })
    expect(ideas.length).toBeGreaterThan(0)
    for (const idea of ideas) expect(idea.garments.map((item) => item.id)).toContain('minimal')
    expect(ideas[0]!.explanation.join(' ')).toMatch(/minimalista/i)
  })

  it('gives the closest ideas when nothing has the aesthetic', () => {
    const ideas = generateOutfitCandidates(basicWardrobe(), { occasion: 'Diario', desiredStyle: 'Minimalista', temperatureCelsius: 18 })
    expect(ideas.length).toBeGreaterThan(0)
  })

  it('leaves out what is only for the other end of the plan, when there is something else', () => {
    const tracksuit = garment('tracksuit', 'Bottom', { dressLevels: ['Deportivo'] })
    const chinos = garment('chinos', 'Bottom', { dressLevels: ['Diario', 'Arreglado'] })
    const shirt = garment('shirt', 'Top', { dressLevels: ['Arreglado'] })
    const dressedUp = generateOutfitCandidates([shirt, tracksuit, chinos], { occasion: 'Arreglado', temperatureCelsius: 18 })
    expect(dressedUp.length).toBeGreaterThan(0)
    for (const idea of dressedUp) expect(idea.garments.map((item) => item.id)).not.toContain('tracksuit')
    // Only the tracksuit to go with it: still an idea, the closest one.
    expect(generateOutfitCandidates([shirt, tracksuit], { occasion: 'Arreglado', temperatureCelsius: 18 }).length).toBe(1)
  })
})
