import { BRANDS, normalizeText } from '../../ai/brands'
import type { Garment } from '../../types/domain'

/**
 * The brands offered while typing one: first those already in the wardrobe, the most used first and spelled as they
 * are written most often there, then the known brands the wardrobe does not have yet, in alphabetical order.
 */
export function brandOptions(wardrobe: readonly Garment[] = []): string[] {
  const spellings = new Map<string, Map<string, number>>()
  for (const garment of wardrobe) {
    const written = garment.brand?.trim()
    const key = written && normalizeText(written)
    if (!written || !key) continue
    const counts = spellings.get(key) ?? new Map<string, number>()
    counts.set(written, (counts.get(written) ?? 0) + 1)
    spellings.set(key, counts)
  }
  const owned = [...spellings.values()]
    .map((counts) => {
      const [spelling] = [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es'))[0]!
      return { spelling, total: [...counts.values()].reduce((sum, count) => sum + count, 0) }
    })
    .sort((a, b) => b.total - a.total || a.spelling.localeCompare(b.spelling, 'es'))
    .map(({ spelling }) => spelling)
  const known = BRANDS.map((brand) => brand.name)
    .filter((name) => !spellings.has(normalizeText(name)))
    .sort((a, b) => a.localeCompare(b, 'es'))
  return [...owned, ...known]
}

/**
 * The brand as offered when what was typed is the same name written another way («zara», «LEVIS» → «Zara», «Levi's»);
 * anything else stays as typed, without the spaces around it.
 */
export function canonicalBrand(typed: string, options: readonly string[]): string {
  const trimmed = typed.trim()
  const key = normalizeText(trimmed)
  if (!key) return trimmed
  return options.find((option) => normalizeText(option) === key) ?? trimmed
}
