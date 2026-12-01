// Measures «¿Ya la tienes?» (src/ai/duplicates.ts) on the user's own photos: every photo goes through what «Una
// prenda» does (analysis, cut-out, colours of the cut-out), then every pair is compared. A pair of photos of the same
// garment (same file name before the last _ or -) should be flagged; a pair of different garments should not.

import { analyzeGarmentImage } from '../src/ai/clothingAnalyzer'
import { cutOutGarments, cutoutColors } from '../src/ai/cutout'
import { appCutoutOptions } from '../src/ai/cutoutOptions'
import { compareTwoCutouts } from '../src/ai/duplicateImages'
import { matchDuplicate, type DuplicateQuery } from '../src/ai/duplicates'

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
  const alternatives = suggestion.alternatives.filter((entry) => entry.category === suggestion.category && entry.subcategory).map((entry) => entry.subcategory)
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
      ...(alternatives.length ? { alternativeSubcategories: alternatives } : {})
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

async function comparePair(left: Item, right: Item): Promise<PairResult> {
  const match = matchDuplicate(left.query, right.query)
  const cutouts = match ? await compareTwoCutouts(left.cutout, right.cutout, match.needsCutout) : { agree: false }
  const flagged = Boolean(match && cutouts.agree)
  const strip = ({ alternativeSubcategories: _alternatives, ...query }: DuplicateQuery) => query
  const before = matchDuplicate(strip(left.query), strip(right.query))
  const flaggedBefore = Boolean(before && !before.needsCutout && (await compareTwoCutouts(left.cutout, right.cutout)).agree)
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

document.querySelector<HTMLInputElement>('#photos')!.addEventListener('change', (event) => {
  const files = [...((event.currentTarget as HTMLInputElement).files ?? [])]
  if (files.length > 1) void run(files)
})
