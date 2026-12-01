import { useEffect, useState } from 'react'
import { compareCutouts, compareTwoCutouts } from '../../ai/duplicateImages'
import { matchDuplicate, MAX_DUPLICATES, possibleDuplicates, type DuplicateQuery, type PossibleDuplicate } from '../../ai/duplicates'
import type { Garment } from '../../types/domain'
import { garmentLabel, garmentSize, garmentSubcategory, mainSuggestion, type BatchGarment, type BatchState } from './batchQueue'

// «¿Ya la tienes?» in «Varias prendas»: each garment against the wardrobe, and against the garments before it in the
// batch (the same garment photographed again later, or photos without capture time, which are never grouped).

export interface BatchDuplicates {
  /** Garments of the wardrobe it looks like. */
  wardrobe: PossibleDuplicate[]
  /** Garments earlier in this batch it looks like, most alike first. */
  batch: BatchGarment[]
}

/** What is known of a garment of the batch, as the duplicate check reads it. */
export function batchQuery(garment: BatchGarment): DuplicateQuery {
  const suggestion = mainSuggestion(garment)
  const label = garmentLabel(garment)
  const brand = label?.brand?.brand ?? suggestion?.brand?.brand
  const size = garmentSize(garment)?.value
  const composition = label?.composition?.value
  // While the type is the model's, the others it found likely in that category may be it too.
  const alternatives = suggestion && garment.subcategory === undefined && garment.category === suggestion.category
    ? suggestion.alternatives.filter((entry) => entry.category === garment.category && entry.subcategory).map((entry) => entry.subcategory)
    : []
  return {
    category: garment.category,
    subcategory: garmentSubcategory(garment),
    colors: garment.colors,
    ...(suggestion?.pattern ? { pattern: suggestion.pattern.label } : {}),
    ...(brand ? { brand } : {}),
    ...(size ? { size } : {}),
    ...(composition ? { composition } : {}),
    ...(alternatives.length ? { alternativeSubcategories: alternatives } : {})
  }
}

/** Analysed, to be added and with its cut-out settled, so a notice does not come and go while Molt works. */
function ready(garment: BatchGarment) {
  return garment.include && garment.photoIds.length > 0 && Boolean(mainSuggestion(garment))
    && garment.cutoutStatus !== 'waiting' && garment.cutoutStatus !== 'working'
}

const cutoutOf = (garment: BatchGarment) => garment.keepBackground ? undefined : garment.cutout

/** Possible duplicates of every garment of the batch that has any, by garment id. */
export async function findBatchDuplicates(garments: BatchGarment[], wardrobe: Garment[] = []): Promise<Map<string, BatchDuplicates>> {
  const found = new Map<string, BatchDuplicates>()
  const queries = new Map(garments.map((garment) => [garment.id, batchQuery(garment)]))
  await Promise.all(garments.map(async (garment, index) => {
    if (!ready(garment)) return
    const query = queries.get(garment.id)!
    const dismissed = new Set(garment.notDuplicates ?? [])
    const inWardrobe = await compareCutouts(cutoutOf(garment), possibleDuplicates(query, wardrobe, dismissed))
    const earlier = garments.slice(0, index)
      .filter((other) => ready(other) && !dismissed.has(other.id))
      .flatMap((other) => {
        const match = matchDuplicate(query, queries.get(other.id)!)
        return match ? [{ other, ...match }] : []
      })
    const alike = await Promise.all(earlier.map(async (entry) => {
      const { agree, similarity } = await compareTwoCutouts(cutoutOf(garment), cutoutOf(entry.other), entry.needsCutout)
      return agree ? { other: entry.other, score: entry.score + similarity * 3 } : undefined
    }))
    const inBatch = alike
      .filter((entry): entry is { other: BatchGarment; score: number } => Boolean(entry))
      .sort((left, right) => right.score - left.score)
      .slice(0, MAX_DUPLICATES)
      .map((entry) => entry.other)
    if (inWardrobe.length || inBatch.length) found.set(garment.id, { wardrobe: inWardrobe, batch: inBatch })
  }))
  return found
}

/** findBatchDuplicates, kept up to date with the batch and the wardrobe. */
export function useBatchDuplicates(batch: BatchState, wardrobe: Garment[] | undefined): Map<string, BatchDuplicates> {
  const [found, setFound] = useState<Map<string, BatchDuplicates>>(() => new Map())
  useEffect(() => {
    let current = true
    void findBatchDuplicates(batch.garments, wardrobe).then((result) => { if (current) setFound(result) })
    return () => { current = false }
  }, [batch.garments, batch.photos, wardrobe])
  return found
}
