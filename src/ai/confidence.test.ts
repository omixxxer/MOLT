import { describe, expect, it } from 'vitest'
import { confidenceLevel } from './confidence'

describe('confidenceLevel', () => {
  it('is «sure» only when both the type and the subtype are clear', () => {
    expect(confidenceLevel({ category: 0.99, subcategory: 0.9 }, true)).toBe('sure')
    expect(confidenceLevel({ category: 0.99, subcategory: 0.6 }, true)).toBe('fairly-sure')
    expect(confidenceLevel({ category: 0.8, subcategory: 0.9 }, true)).toBe('fairly-sure')
  })

  it('asks for a look below the thresholds of «Varias prendas», or without calibration', () => {
    expect(confidenceLevel({ category: 0.69, subcategory: 0.9 }, true)).toBe('check')
    expect(confidenceLevel({ category: 0.95, subcategory: 0.49 }, true)).toBe('check')
    expect(confidenceLevel({ category: 0.99, subcategory: 0.99 }, false)).toBe('check')
  })

  it('without a subcategory score, goes by the category', () => {
    expect(confidenceLevel({ category: 0.95 }, true)).toBe('sure')
  })
})
