import { describe, expect, it } from 'vitest'
import { brandOptions, canonicalBrand } from './brandOptions'
import type { Garment } from '../../types/domain'

const withBrand = (id: string, brand?: string) => ({ id, brand }) as Garment

describe('brandOptions', () => {
  it('offers the wardrobe brands first, most used first, each in its most frequent spelling', () => {
    const options = brandOptions([
      withBrand('a', 'Zara'), withBrand('b', 'zara'), withBrand('c', 'Zara'),
      withBrand('d', 'Mi Taller'), withBrand('e', 'Nike'), withBrand('f', 'NIKE '), withBrand('g'), withBrand('h', '  ')
    ])
    expect(options.slice(0, 3)).toEqual(['Zara', 'Nike', 'Mi Taller'])
    // The known brands follow, without repeating those already offered.
    expect(options).toContain('Adidas')
    expect(options.filter((option) => option.toLowerCase() === 'zara')).toHaveLength(1)
    expect(options.filter((option) => option.toLowerCase().trim() === 'nike')).toHaveLength(1)
  })

  it('offers only the known brands, in order, to an empty wardrobe', () => {
    const options = brandOptions()
    expect(options).toEqual([...options].sort((a, b) => a.localeCompare(b, 'es')))
    expect(options).toContain("Levi's")
  })
})

describe('canonicalBrand', () => {
  const options = brandOptions([withBrand('a', 'Mi Taller')])

  it('writes a known name as offered', () => {
    expect(canonicalBrand(' zara ', options)).toBe('Zara')
    expect(canonicalBrand('LEVIS', options)).toBe("Levi's")
    expect(canonicalBrand('mi taller', options)).toBe('Mi Taller')
  })

  it('keeps any other brand as typed', () => {
    expect(canonicalBrand('  Marca de mi abuela ', options)).toBe('Marca de mi abuela')
    expect(canonicalBrand('Zarautz', options)).toBe('Zarautz')
    expect(canonicalBrand('   ', options)).toBe('')
  })
})
