import { describe, expect, it } from 'vitest'
import type { Garment } from '../types/domain'
import { colorHistogram, compositionKey, cutoutsAgree, cutoutScore, duplicateScore, fingerprintSimilarity, histogramSimilarity, labDistance, matchDuplicate, meanLab, possibleDuplicates, SAME_FINGERPRINT } from './duplicates'

const garment = (id: string, fields: Partial<Garment> = {}): Garment => ({
  id, name: id, category: 'Parte superior', subcategory: 'Sudadera', colors: ['Gris'], seasons: [], styles: [], dressLevels: [],
  role: 'Top', width: 10, height: 10, confirmedAttributes: [], suggestedAttributes: [],
  createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...fields
})
const query = { category: 'Parte superior', subcategory: 'Sudadera', colors: ['Gris'] }

describe('duplicateScore', () => {
  it('matches the same type and main colour, written either way', () => {
    expect(duplicateScore(query, garment('a', { subcategory: ' sudadera ', colors: ['Azul', 'gris'] }))).toBeGreaterThan(0)
  })

  it('needs the same category, subcategory and a main colour in common', () => {
    expect(duplicateScore(query, garment('a', { category: 'Abrigo' }))).toBeUndefined()
    expect(duplicateScore(query, garment('a', { subcategory: 'Jersey' }))).toBeUndefined()
    // Colour names that share nothing: only the cut-outs can keep it.
    expect(duplicateScore(query, garment('a', { colors: ['Negro'] }))).toBeUndefined()
    expect(matchDuplicate(query, garment('a', { colors: ['Negro'] }))?.needsCutout).toBe(true)
    // A third colour is often a detail: it does not count.
    expect(duplicateScore(query, garment('a', { colors: ['Negro', 'Blanco', 'Gris'] }))).toBeUndefined()
    expect(matchDuplicate(query, garment('a', { colors: [] }))).toBeUndefined()
    expect(duplicateScore({ ...query, subcategory: '' }, garment('a', { subcategory: '' }))).toBeUndefined()
  })

  it('is not the same garment with another brand or size, but missing ones say nothing', () => {
    expect(duplicateScore({ ...query, brand: 'Nike' }, garment('a', { brand: 'Adidas' }))).toBeUndefined()
    expect(duplicateScore({ ...query, size: 'M' }, garment('a', { size: 'L' }))).toBeUndefined()
    // The model reads one garment's pattern differently from one photo to the next: a doubt for the cut-outs.
    expect(duplicateScore({ ...query, pattern: 'Liso' }, garment('a', { pattern: 'Rayas' }))).toBeUndefined()
    expect(matchDuplicate({ ...query, pattern: 'Liso' }, garment('a', { pattern: 'Rayas' }))?.needsCutout).toBe(true)
    expect(matchDuplicate({ ...query, pattern: 'Liso' }, garment('a', { pattern: 'Rayas', colors: ['Negro'] }))).toBeUndefined()
    expect(duplicateScore({ ...query, brand: 'Nike', size: 'M' }, garment('a'))).toBeGreaterThan(0)
  })

  it('scores higher what agrees on more', () => {
    const plain = duplicateScore(query, garment('a'))!
    expect(duplicateScore({ ...query, brand: "Levi's" }, garment('a', { brand: 'LEVIS' }))!).toBeGreaterThan(plain)
    expect(duplicateScore({ ...query, size: 'm ' }, garment('a', { size: 'M' }))!).toBeGreaterThan(plain)
  })
})

describe('possibleDuplicates', () => {
  it('orders by score and leaves out the dismissed', () => {
    const wardrobe = [garment('plain'), garment('branded', { brand: 'Nike' }), garment('other', { subcategory: 'Camiseta' })]
    expect(possibleDuplicates({ ...query, brand: 'nike' }, wardrobe).map((entry) => entry.garment.id)).toEqual(['branded', 'plain'])
    expect(possibleDuplicates(query, wardrobe, new Set(['plain'])).map((entry) => entry.garment.id)).toEqual(['branded'])
  })
})

describe('colour histograms', () => {
  const pixels = (...colors: Array<[number, number, number, number]>) => new Uint8ClampedArray(colors.flat())

  it('counts only opaque pixels and sums 1', () => {
    const histogram = colorHistogram(pixels([200, 30, 30, 255], [200, 30, 30, 255], [0, 0, 255, 0]))!
    expect(histogram.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1)
    expect(Math.max(...histogram)).toBeCloseTo(1)
    expect(colorHistogram(pixels([10, 10, 10, 0]))).toBeUndefined()
  })

  it('finds the same colours alike, even a bit lighter, and other colours not', () => {
    const red = colorHistogram(pixels([200, 30, 30, 255], [30, 30, 30, 255]))!
    const lighterRed = colorHistogram(pixels([210, 40, 40, 255], [35, 35, 35, 255]))!
    const blue = colorHistogram(pixels([30, 30, 200, 255], [230, 230, 230, 255]))!
    expect(histogramSimilarity(red, lighterRed)).toBeCloseTo(1)
    expect(histogramSimilarity(red, blue)).toBe(0)
  })
})

describe('composition', () => {
  it('reads the same composition however it is written, and nothing from free text', () => {
    expect(compositionKey('95 % algodón, 5 % elastano')).toBe(compositionKey('ELASTANO 5% ALGODON 95%'))
    expect(compositionKey('Algodón')).toBe('')
    expect(compositionKey('60 % algodón')).toBe('')
  })

  it('tells garments apart with another composition and brings forward the same one', () => {
    const cotton = { ...query, composition: '100 % algodón' }
    expect(duplicateScore(cotton, garment('a', { composition: '80 % algodón, 20 % poliéster' }))).toBeUndefined()
    expect(duplicateScore(cotton, garment('a', { composition: 'Algodón 100%' }))!).toBeGreaterThan(duplicateScore(cotton, garment('a'))!)
  })
})

describe('alternative subcategories', () => {
  it('leaves a type the model also found likely, of any category, for the cut-outs to decide', () => {
    const doubtful = { ...query, alternatives: [{ category: 'Parte superior', subcategory: 'Jersey' }, { category: 'Abrigo', subcategory: 'Chaqueta' }] }
    const jumper = matchDuplicate(doubtful, garment('a', { subcategory: 'Jersey' }))
    expect(jumper?.needsCutout).toBe(true)
    expect(jumper!.score).toBeLessThan(duplicateScore(doubtful, garment('a'))!)
    expect(matchDuplicate(doubtful, garment('a', { category: 'Abrigo', subcategory: 'Chaqueta' }))?.needsCutout).toBe(true)
    expect(matchDuplicate(doubtful, garment('a', { subcategory: 'Camiseta' }))).toBeUndefined()
    // Two doubts are too many: another type and other colour names are not offered.
    expect(matchDuplicate(doubtful, garment('a', { subcategory: 'Jersey', colors: ['Negro'] }))).toBeUndefined()
  })

  it('uses the alternatives a saved garment was analysed with, while its type is still the suggested one', () => {
    const analysis = {
      modelId: 'm', modelVersion: 'v', analyzedAt: '', confidenceByAttribute: {}, sourcesByAttribute: {}, unknownAttributes: [], correctedAttributes: [],
      suggestions: { category: 'Parte superior' as const, subcategory: 'Jersey', colors: ['Gris'], alternatives: [{ category: 'Parte superior' as const, subcategory: 'Sudadera', score: 0.3 }] }
    }
    expect(possibleDuplicates(query, [garment('a', { subcategory: 'Jersey', analysis })])[0]?.needsCutout).toBe(true)
    expect(possibleDuplicates(query, [garment('a', { subcategory: 'Camisa', analysis })])).toHaveLength(0)
  })
})

describe('mean colour of a cut-out', () => {
  const pixels = (...colors: Array<[number, number, number, number]>) => new Uint8ClampedArray(colors.flat())

  it('measures only opaque pixels, with white near 100 and black near 0', () => {
    expect(meanLab(pixels([255, 255, 255, 255], [0, 0, 0, 0]))![0]).toBeCloseTo(100, 0)
    expect(meanLab(pixels([0, 0, 0, 255]))![0]).toBeCloseTo(0, 0)
    expect(meanLab(pixels([0, 0, 0, 0]))).toBeUndefined()
    expect(labDistance([50, 0, 0], [40, 0, 0])).toBe(5)
  })

  it('asks much more of two cut-outs whose colour names disagree', () => {
    const grey = { histogram: colorHistogram(pixels([60, 60, 60, 255]))!, lab: meanLab(pixels([60, 60, 60, 255]))! }
    const darker = { histogram: colorHistogram(pixels([50, 50, 50, 255]))!, lab: meanLab(pixels([50, 50, 50, 255]))! }
    const black = { histogram: colorHistogram(pixels([20, 20, 20, 255]))!, lab: meanLab(pixels([20, 20, 20, 255]))! }
    expect(cutoutsAgree(grey, darker, true).agree).toBe(true)
    expect(cutoutsAgree(grey, black, true).agree).toBe(false)
  })
})

describe('fingerprint of a cut-out', () => {
  const black = { histogram: colorHistogram(new Uint8ClampedArray([20, 20, 20, 255]))!, lab: [2, 0, 0] as [number, number, number] }
  /** A fingerprint of length 1 at this cosine from [1, 0]. */
  const at = (cosine: number) => new Float32Array([cosine, Math.sqrt(1 - cosine * cosine)])
  const reference = new Float32Array([1, 0])

  it('tells apart two cut-outs of the same colours that the model sees as other garments', () => {
    expect(fingerprintSimilarity(reference, at(0.95))).toBeCloseTo(0.95, 5)
    expect(cutoutsAgree({ ...black, fingerprint: reference }, { ...black, fingerprint: at(0.95) })).toMatchObject({ agree: true, similarity: 1 })
    // Two pairs of black shoes of the wardrobe, 0.889 apart.
    expect(cutoutsAgree({ ...black, fingerprint: reference }, { ...black, fingerprint: at(0.889) }).agree).toBe(false)
    expect(SAME_FINGERPRINT).toBeGreaterThan(0.889)
  })

  it('leaves the colours alone to decide when either has no fingerprint', () => {
    expect(cutoutsAgree({ ...black, fingerprint: reference }, black)).toEqual({ agree: true, similarity: 1 })
  })

  it('orders those that agree by colours and fingerprint', () => {
    expect(cutoutScore({ agree: true, similarity: 1, fingerprint: 0.95 })).toBeGreaterThan(cutoutScore({ agree: true, similarity: 1, fingerprint: 0.91 }))
    expect(cutoutScore({ agree: true, similarity: 0.5 })).toBe(1.5)
  })
})
