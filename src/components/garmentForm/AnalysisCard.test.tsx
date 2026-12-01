import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ClothingAnalysisSuggestion } from '../../ai/clothingAnalyzer'
import AnalysisCard from './AnalysisCard'

vi.mock('../../ai/clothingAnalyzer', () => ({ MODEL_DOWNLOAD_SIZE: '25 MB' }))

const suggestion = {
  category: 'Parte superior', subcategory: 'Camiseta', colors: ['Blanco'], unknownAttributes: [],
  alternatives: [{ category: 'Parte superior', subcategory: 'Camiseta de manga larga', score: 0.01 }, { category: 'Joyería', subcategory: 'Anillo', score: 0.001 }],
  confidenceByAttribute: { category: 0.99, subcategory: 0.95 }, calibrated: true, segmentations: [],
  modelId: 'molt', modelVersion: 'test', analyzedAt: '2026-12-01T10:00:00.000Z'
} as unknown as ClothingAnalysisSuggestion

const props = { analyzing: false, photoCount: 1, suggestion, labelHasBrand: false, error: '', disabled: false, onAlternative: vi.fn(), onAnalyze: vi.fn() }

describe('AnalysisCard', () => {
  it('says how sure it is in words and offers the alternatives without percentages', () => {
    render(<AnalysisCard {...props} />)
    expect(screen.getByText('Muy probable')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Parte superior · Camiseta de manga larga' })).toHaveTextContent(/^Camiseta de manga larga$/)
    expect(screen.queryByText(/%/)).not.toBeInTheDocument()
  })

  it('asks for a look when the model is unsure', () => {
    const { container } = render(<AnalysisCard {...props} suggestion={{ ...suggestion, confidenceByAttribute: { category: 0.55 } }} />)
    expect(screen.getByText('No está seguro: revísalo')).toBeInTheDocument()
    expect(container.querySelector('.analysis-card')).toHaveAttribute('data-check')
  })

  it('explains the analysis in a window that closes with Escape and gives the focus back', async () => {
    const user = userEvent.setup()
    const outside = vi.fn()
    window.addEventListener('keydown', outside)
    render(<AnalysisCard {...props} />)
    const link = screen.getByRole('button', { name: '¿Cómo lo sabe?' })
    await user.click(link)
    expect(screen.getByRole('dialog', { name: 'Cómo lo sabe Molt' })).toHaveTextContent('25 MB')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(link).toHaveFocus()
    // The Escape stays in the window: the form under it is not closed too.
    expect(outside).not.toHaveBeenCalled()
    window.removeEventListener('keydown', outside)
  })
})
