import { describe, expect, it } from 'vitest'
import type { Garment } from '../types/domain'
import { colorHistogram, duplicateScore, histogramSimilarity, possibleDuplicates } from './duplicates'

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
    expect(duplicateScore(query, garment('a', { colors: ['Negro'] }))).toBeUndefined()
    // A third colour is often a detail: it does not count.
    expect(duplicateScore(query, garment('a', { colors: ['Negro', 'Blanco', 'Gris'] }))).toBeUndefined()
    expect(duplicateScore({ ...query, subcategory: '' }, garment('a', { subcategory: '' }))).toBeUndefined()
  })

  it('is not the same garment with another brand, size or pattern, but missing ones say nothing', () => {
    expect(duplicateScore({ ...query, brand: 'Nike' }, garment('a', { brand: 'Adidas' }))).toBeUndefined()
    expect(duplicateScore({ ...query, size: 'M' }, garment('a', { size: 'L' }))).toBeUndefined()
    expect(duplicateScore({ ...query, pattern: 'Liso' }, garment('a', { pattern: 'Rayas' }))).toBeUndefined()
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
