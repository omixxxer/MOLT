// How sure the classifier is, in words. The scores are calibrated (a 0.8 is right about 8 times in 10), but a
// percentage reads as more exact than it is, and «100 %» as if it could not be wrong.

/** Calibrated scores: below these the model is wrong often enough to be worth a look («Varias prendas» too). */
export const SURE_CATEGORY = 0.7
export const SURE_SUBCATEGORY = 0.5
/** From these up it is rarely wrong. */
const VERY_SURE_CATEGORY = 0.9
const VERY_SURE_SUBCATEGORY = 0.75

export type ConfidenceLevel = 'sure' | 'fairly-sure' | 'check'

export function confidenceLevel(confidence: { category?: number; subcategory?: number }, calibrated: boolean): ConfidenceLevel {
  const category = confidence.category ?? 0
  const subcategory = confidence.subcategory ?? 1
  if (!calibrated || category < SURE_CATEGORY || subcategory < SURE_SUBCATEGORY) return 'check'
  return category >= VERY_SURE_CATEGORY && subcategory >= VERY_SURE_SUBCATEGORY ? 'sure' : 'fairly-sure'
}

export const confidenceText: Record<ConfidenceLevel, string> = {
  sure: 'Muy probable',
  'fairly-sure': 'Probable',
  check: 'No está seguro: revísalo'
}
