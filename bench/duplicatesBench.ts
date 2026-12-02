// Measures «¿Ya la tienes?» (src/ai/duplicates.ts) on the user's own photos: every photo goes through what «Una
// prenda» does (analysis, cut-out, colours of the cut-out), then every pair is compared. A pair of photos of the same
// garment (same file name before the last _ or -) should be flagged; a pair of different garments should not.

import { analyzeGarmentImage, garmentFingerprint, labelSize, readGarmentLabels } from '../src/ai/clothingAnalyzer'
import { cutOutGarments, cutoutColors } from '../src/ai/cutout'
import { appCutoutOptions } from '../src/ai/cutoutOptions'
import { compareCutouts, compareTwoCutouts, cutoutColorsOf } from '../src/ai/duplicateImages'
import { cutoutsAgree, matchDuplicate, possibleDuplicates, wardrobeQuery, type DuplicateQuery } from '../src/ai/duplicates'
import { garmentRepository } from '../src/db/garmentRepository'
import type { Garment } from '../src/types/domain'

interface Item {
  file: File
  garment: string
  query: DuplicateQuery
  cutout?: Blob
}

interface PairResult {
  left: string
  right: string
  same: boolean
  /** Flagged by the rules of now. */
  flagged: boolean
  /** Flagged by the first version: same subcategory and colour name, no alternatives, no close look at the cut-outs. */
  flaggedBefore: boolean
  why: string
}

const status = document.querySelector('#status')!
const output = document.querySelector('#output')!
const download = document.querySelector<HTMLAnchorElement>('#download')!
const say = (text: string) => { status.textContent = text }

/** «sudadera-gris_2.jpg» → «sudadera-gris»; a name without a number is a garment of its own. */
export function garmentOf(name: string): string {
  const base = name.replace(/\.[^.]+$/, '')
  const match = base.match(/^(.*)[_-]\d+$/)
  return (match?.[1] ?? base).toLowerCase()
}

async function prepare(file: File): Promise<Item> {
  const suggestion = await analyzeGarmentImage([file])
  const map = suggestion.segmentations[0]
  const [main] = map ? await cutOutGarments(file, map, 'single', appCutoutOptions(suggestion.category)) : []
  const measured = main ? await cutoutColors(main.image).catch(() => []) : []
  const alternatives = suggestion.alternatives.filter((entry) => entry.subcategory).map(({ category, subcategory }) => ({ category, subcategory }))
  return {
    file,
    garment: garmentOf(file.name),
    cutout: main?.image,
    query: {
      category: suggestion.category,
      subcategory: suggestion.subcategory,
      colors: measured.length ? measured.map((entry) => entry.color) : suggestion.colors,
      ...(suggestion.pattern ? { pattern: suggestion.pattern.label } : {}),
      ...(suggestion.brand ? { brand: suggestion.brand.brand } : {}),
      ...(alternatives.length ? { alternatives } : {})
    }
  }
}

function describe(query: DuplicateQuery) {
  return [query.subcategory, query.colors.join('/'), query.pattern, query.brand].filter(Boolean).join(' · ')
}

/** Why a pair was not flagged (or was), in a few words. */
function reason(left: Item, right: Item, flagged: boolean): string {
  const [a, b] = [left.query, right.query]
  if (flagged) return describe(a) === describe(b) ? 'mismos datos' : `${describe(a)} ↔ ${describe(b)}`
  if (a.category !== b.category) return `categoría ${a.category} ↔ ${b.category}`
  if (a.subcategory !== b.subcategory) return `tipo ${a.subcategory} ↔ ${b.subcategory}`
  if (a.pattern && b.pattern && a.pattern !== b.pattern) return `estampado ${a.pattern} ↔ ${b.pattern}`
  if (a.brand && b.brand && a.brand !== b.brand) return `marca ${a.brand} ↔ ${b.brand}`
  if (!a.colors.slice(0, 2).some((color) => b.colors.slice(0, 2).includes(color))) return `colores ${a.colors.join('/')} ↔ ${b.colors.join('/')}`
  return 'los recortes no se parecen'
}

/** In the first version two known patterns that differ ruled the pair out. */
function patternsClash(left: DuplicateQuery, right: DuplicateQuery) {
  return Boolean(left.pattern && right.pattern && left.pattern !== right.pattern)
}

async function comparePair(left: Item, right: Item): Promise<PairResult> {
  const match = matchDuplicate(left.query, right.query)
  const cutouts = match ? await compareTwoCutouts(left.cutout, right.cutout, match.needsCutout) : { agree: false }
  const flagged = Boolean(match && cutouts.agree)
  const strip = ({ alternatives: _alternatives, ...query }: DuplicateQuery) => query
  const before = matchDuplicate(strip(left.query), strip(right.query))
  const flaggedBefore = Boolean(before && !before.needsCutout && !patternsClash(left.query, right.query) && (await compareTwoCutouts(left.cutout, right.cutout)).agree)
  return { left: left.file.name, right: right.file.name, same: left.garment === right.garment, flagged, flaggedBefore, why: reason(left, right, flagged) }
}

function thumbnail(item: Item) {
  const image = document.createElement('img')
  image.src = URL.createObjectURL(item.cutout ?? item.file)
  image.alt = item.file.name
  return image
}

function summary(pairs: PairResult[], key: 'flagged' | 'flaggedBefore') {
  const same = pairs.filter((pair) => pair.same)
  const different = pairs.filter((pair) => !pair.same)
  return {
    found: same.filter((pair) => pair[key]).length,
    same: same.length,
    falseAlarms: different.filter((pair) => pair[key]).length,
    different: different.length
  }
}

function render(items: Item[], pairs: PairResult[]) {
  const now = summary(pairs, 'flagged')
  const before = summary(pairs, 'flaggedBefore')
  const byName = new Map(items.map((item) => [item.file.name, item]))
  const percent = (part: number, total: number) => total ? `${Math.round(part / total * 100)} %` : '—'
  output.innerHTML = `
    <table>
      <tr><th></th><th>Misma prenda, avisada</th><th>Prendas distintas, avisadas (falsas alarmas)</th></tr>
      <tr><td>Reglas de ahora</td><td>${now.found} de ${now.same} (${percent(now.found, now.same)})</td><td>${now.falseAlarms} de ${now.different} (${percent(now.falseAlarms, now.different)})</td></tr>
      <tr><td>Primera versión</td><td>${before.found} de ${before.same} (${percent(before.found, before.same)})</td><td>${before.falseAlarms} de ${before.different} (${percent(before.falseAlarms, before.different)})</td></tr>
    </table>
    <h2>Lo que ve en cada foto</h2>`
  const seen = document.createElement('table')
  for (const item of items) {
    const row = seen.insertRow()
    row.insertCell().append(thumbnail(item))
    row.insertCell().textContent = item.file.name
    row.insertCell().textContent = describe(item.query)
  }
  output.append(seen)
  const sections: Array<[string, PairResult[]]> = [
    ['Misma prenda sin aviso', pairs.filter((pair) => pair.same && !pair.flagged)],
    ['Falsas alarmas', pairs.filter((pair) => !pair.same && pair.flagged)],
    ['Misma prenda avisada', pairs.filter((pair) => pair.same && pair.flagged)]
  ]
  for (const [title, list] of sections) {
    const heading = document.createElement('h2')
    heading.textContent = `${title} (${list.length})`
    output.append(heading)
    const table = document.createElement('table')
    for (const pair of list) {
      const row = table.insertRow()
      row.insertCell().append(thumbnail(byName.get(pair.left)!), thumbnail(byName.get(pair.right)!))
      row.insertCell().textContent = `${pair.left} · ${pair.right}`
      row.insertCell().textContent = pair.why
      if (pair.flagged !== pair.flaggedBefore) row.insertCell().textContent = pair.flaggedBefore ? '(la primera versión sí avisaba)' : '(la primera versión no avisaba)'
    }
    output.append(table)
  }
  const blob = new Blob([JSON.stringify({ measuredAt: new Date().toISOString(), now, before, photos: items.map((item) => ({ name: item.file.name, garment: item.garment, ...item.query })), pairs }, null, 2)], { type: 'application/json' })
  download.href = URL.createObjectURL(blob)
  download.download = 'duplicates-eval.json'
  download.hidden = false
}

export async function run(files: File[]) {
  const items: Item[] = []
  for (const [index, file] of files.entries()) {
    say(`Analizando ${index + 1} de ${files.length}: ${file.name}`)
    try {
      items.push(await prepare(file))
    } catch (error) {
      console.warn('No se pudo analizar', file.name, error)
    }
  }
  say('Comparando parejas…')
  const pairs: PairResult[] = []
  for (let left = 0; left < items.length; left += 1) {
    for (let right = left + 1; right < items.length; right += 1) pairs.push(await comparePair(items[left]!, items[right]!))
  }
  render(items, pairs)
  say(`${items.length} fotos, ${pairs.length} parejas.`)
  return { items, pairs }
}

// ?wardrobe: with the garments saved in this browser (read only). Two measures: which pairs of the wardrobe would
// warn of each other, and whether each garment, added again from its own photo as «Una prenda» does, finds itself.

interface ReAdd {
  code: string
  name: string
  /** Where the garment itself is among the garments shown (1–3), or undefined when it is not shown. */
  rank?: number
  rankBefore?: number
  /** The others shown with it. */
  others: string[]
  /** How alike the fingerprints of the new cut-out and the saved one are. */
  selfFingerprint?: number
  seen: string
  saved: string
  why?: string
}

const label = (garment: Garment) => `${garment.code ?? ''} ${garment.name}`.trim()
const savedDescription = (garment: Garment) => describe(wardrobeQuery(garment))

async function reAdd(garment: Garment, wardrobe: Garment[]): Promise<ReAdd | undefined> {
  const photos = await garmentRepository.photos(garment.id)
  if (!photos) return undefined
  const suggestion = await analyzeGarmentImage([photos.image])
  const map = suggestion.segmentations[0]
  const [main] = map ? await cutOutGarments(photos.image, map, 'single', appCutoutOptions(suggestion.category)) : []
  const measured = main ? await cutoutColors(main.image).catch(() => []) : []
  const labels = [photos.labelImage, ...(photos.additionalLabelImages ?? [])].filter((image): image is Blob => Boolean(image))
  const reading = labels.length ? await readGarmentLabels(labels).catch(() => undefined) : undefined
  const brand = reading?.brand?.brand ?? suggestion.brand?.brand
  const size = labelSize(reading, suggestion.category)?.value
  const alternatives = suggestion.alternatives.filter((entry) => entry.subcategory).map(({ category, subcategory }) => ({ category, subcategory }))
  const query: DuplicateQuery = {
    category: suggestion.category,
    subcategory: suggestion.subcategory,
    colors: measured.length ? measured.map((entry) => entry.color) : suggestion.colors,
    ...(suggestion.pattern ? { pattern: suggestion.pattern.label } : {}),
    ...(brand ? { brand } : {}),
    ...(size ? { size } : {}),
    ...(reading?.composition ? { composition: reading.composition.value } : {}),
    ...(alternatives.length ? { alternatives } : {})
  }
  const shown = await compareCutouts(main?.image, possibleDuplicates(query, wardrobe))
  // The first version: no alternatives on either side, no composition, colour names must agree.
  const { alternatives: _alternatives, composition: _composition, ...strict } = query
  const before = await compareCutouts(main?.image, possibleDuplicates(strict, wardrobe.map(({ analysis: _analysis, composition: _stored, ...entry }) => entry)).filter((entry) => !entry.needsCutout && !patternsClash(strict, entry.garment)))
  const saved = garment.hasCutout ? (await garmentRepository.thumbnails([garment.id])).get(garment.id) : undefined
  const self = main && saved ? (await compareTwoCutouts(main.image, saved)).fingerprint : undefined
  const rank = shown.findIndex((entry) => entry.garment.id === garment.id) + 1
  const rankBefore = before.findIndex((entry) => entry.garment.id === garment.id) + 1
  const itself: Item = { file: new File([], ''), garment: '', query: wardrobeQuery(garment) }
  return {
    code: garment.code ?? garment.id,
    name: garment.name,
    ...(rank ? { rank } : { why: matchDuplicate(query, wardrobeQuery(garment)) ? 'los recortes no se parecen, o quedó fuera de los 3' : reason({ ...itself, query }, itself, false) }),
    ...(self !== undefined ? { selfFingerprint: self } : {}),
    ...(rankBefore ? { rankBefore } : {}),
    others: shown.filter((entry) => entry.garment.id !== garment.id).map((entry) => label(entry.garment)),
    seen: describe(query),
    saved: savedDescription(garment)
  }
}

async function runWardrobe() {
  const wardrobe = await garmentRepository.list()
  const thumbnails = await garmentRepository.thumbnails(wardrobe.map((garment) => garment.id))
  // The fingerprints need the garment model, which the app has loaded by the time it asks «¿Ya la tienes?».
  const first = wardrobe.find((garment) => garment.hasCutout && thumbnails.get(garment.id))
  if (first) await garmentFingerprint(thumbnails.get(first.id)!, true)
  say(`Comparando las ${wardrobe.length} prendas guardadas entre sí…`)
  const flagged: Array<{ left: Garment; right: Garment; needsCutout: boolean; fingerprint?: number }> = []
  /** Pairs whose fields and colours agree but whose fingerprints do not: the false alarms the fingerprint takes away. */
  const byFingerprint: Array<{ left: Garment; right: Garment; fingerprint: number }> = []
  for (let left = 0; left < wardrobe.length; left += 1) {
    for (let right = left + 1; right < wardrobe.length; right += 1) {
      const [a, b] = [wardrobe[left]!, wardrobe[right]!]
      const match = matchDuplicate(wardrobeQuery(a), wardrobeQuery(b))
      if (!match) continue
      const [imageA, imageB] = [a.hasCutout ? thumbnails.get(a.id) : undefined, b.hasCutout ? thumbnails.get(b.id) : undefined]
      const cutouts = await compareTwoCutouts(imageA, imageB, match.needsCutout)
      if (cutouts.agree) flagged.push({ left: a, right: b, needsCutout: Boolean(match.needsCutout), ...(cutouts.fingerprint !== undefined ? { fingerprint: cutouts.fingerprint } : {}) })
      else if (cutouts.fingerprint !== undefined && imageA && imageB) {
        const [colorsA, colorsB] = await Promise.all([cutoutColorsOf(imageA), cutoutColorsOf(imageB)])
        if (colorsA && colorsB && cutoutsAgree(colorsA, colorsB, match.needsCutout).agree) byFingerprint.push({ left: a, right: b, fingerprint: cutouts.fingerprint })
      }
    }
  }
  const readds: ReAdd[] = []
  for (const [index, garment] of wardrobe.entries()) {
    say(`Volviendo a añadir ${index + 1} de ${wardrobe.length}: ${label(garment)}`)
    try {
      const result = await reAdd(garment, wardrobe)
      if (result) readds.push(result)
    } catch (error) {
      console.warn('No se pudo volver a añadir', label(garment), error)
    }
  }
  const found = readds.filter((entry) => entry.rank).length
  const foundBefore = readds.filter((entry) => entry.rankBefore).length
  const withOthers = readds.filter((entry) => entry.others.length).length
  const picture = (garment: Garment) => {
    const image = document.createElement('img')
    const thumbnail = thumbnails.get(garment.id)
    if (thumbnail) image.src = URL.createObjectURL(thumbnail)
    image.alt = ''
    return image
  }
  output.innerHTML = `
    <table>
      <tr><th>Volver a añadir cada prenda con su foto</th><td>se reconoce ${found} de ${readds.length} (primera versión: ${foundBefore}); con otras prendas en el aviso, ${withOthers}</td></tr>
      <tr><th>Parejas del armario que se avisarían</th><td>${flagged.length} de ${wardrobe.length * (wardrobe.length - 1) / 2}; sin la huella, ${flagged.length + byFingerprint.length}</td></tr>
    </table>
    <h2>Parejas del armario que se avisarían entre sí (${flagged.length})</h2>
    <p>Cada una es o una prenda guardada dos veces o una falsa alarma.</p>`
  const pairs = document.createElement('table')
  const huella = (value: number | undefined) => value === undefined ? 'sin huella' : `huella ${value.toFixed(3)}`
  for (const { left, right, needsCutout, fingerprint } of flagged) {
    const row = pairs.insertRow()
    row.insertCell().append(picture(left), picture(right))
    row.insertCell().textContent = `${label(left)} · ${label(right)}`
    row.insertCell().textContent = `${savedDescription(left)} ↔ ${savedDescription(right)}${needsCutout ? ' (por el color de los recortes)' : ''} · ${huella(fingerprint)}`
  }
  output.append(pairs)
  const droppedHeading = document.createElement('h2')
  droppedHeading.textContent = `Parejas que la huella del recorte deja sin aviso (${byFingerprint.length})`
  output.append(droppedHeading)
  const dropped = document.createElement('table')
  for (const { left, right, fingerprint } of byFingerprint) {
    const row = dropped.insertRow()
    row.insertCell().append(picture(left), picture(right))
    row.insertCell().textContent = `${label(left)} · ${label(right)}`
    row.insertCell().textContent = `${savedDescription(left)} ↔ ${savedDescription(right)} · ${huella(fingerprint)}`
  }
  output.append(dropped)
  const heading = document.createElement('h2')
  heading.textContent = 'Cada prenda, añadida otra vez'
  output.append(heading)
  const table = document.createElement('table')
  const head = table.insertRow()
  for (const title of ['Prenda', 'Guardada', 'Vista ahora', '¿Se reconoce?', 'Otras en el aviso', 'Huella con la guardada']) head.insertCell().textContent = title
  for (const entry of readds) {
    const row = table.insertRow()
    row.insertCell().textContent = `${entry.code} ${entry.name}`
    row.insertCell().textContent = entry.saved
    row.insertCell().textContent = entry.seen
    const cell = row.insertCell()
    cell.textContent = entry.rank ? `sí (${entry.rank}.ª)` : `no: ${entry.why}`
    if (!entry.rank) cell.className = 'miss'
    row.insertCell().textContent = entry.others.join(', ')
    row.insertCell().textContent = entry.selfFingerprint === undefined ? '' : `huella ${entry.selfFingerprint.toFixed(3)}`
  }
  output.append(table)
  const blob = new Blob([JSON.stringify({ measuredAt: new Date().toISOString(), found, foundBefore, total: readds.length, flagged: flagged.map(({ left, right, needsCutout, fingerprint }) => ({ left: label(left), right: label(right), needsCutout, fingerprint })), byFingerprint: byFingerprint.map(({ left, right, fingerprint }) => ({ left: label(left), right: label(right), fingerprint })), readds }, null, 2)], { type: 'application/json' })
  download.href = URL.createObjectURL(blob)
  download.download = 'duplicates-wardrobe.json'
  download.hidden = false
  say(`${wardrobe.length} prendas: se reconocen ${found} de ${readds.length}; ${flagged.length} parejas avisarían.`)
}

if (new URLSearchParams(location.search).has('wardrobe')) void runWardrobe()

document.querySelector<HTMLInputElement>('#photos')!.addEventListener('change', (event) => {
  const files = [...((event.currentTarget as HTMLInputElement).files ?? [])]
  if (files.length > 1) void run(files)
})
