import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Garment } from '../../types/domain'
import DuplicateNotice from './DuplicateNotice'

vi.mock('../useGarmentImages', () => ({ useGarmentThumbnail: () => undefined }))

const garment = { id: 'g1', code: 'SUD-002', name: 'Sudadera gris', category: 'Parte superior', subcategory: 'Sudadera', colors: ['Gris'], updatedAt: '2026-01-01' } as Garment

describe('DuplicateNotice', () => {
  it('says nothing without matches', () => {
    const { container } = render(<DuplicateNotice matches={[]} onDismiss={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('opens the garment it looks like, and answers either way', async () => {
    const user = userEvent.setup()
    const onOpen = vi.fn()
    const onDismiss = vi.fn()
    const onSame = vi.fn()
    render(<DuplicateNotice matches={[{ garment, score: 3 }]} onOpen={onOpen} onDismiss={onDismiss} onSame={onSame} />)
    expect(screen.getByRole('status', { name: '¿Ya la tienes?' })).toHaveTextContent('Se parece a una prenda de tu armario.')
    await user.click(screen.getByRole('button', { name: 'Ver Sudadera gris (SUD-002)' }))
    expect(onOpen).toHaveBeenCalledWith(garment)
    await user.click(screen.getByRole('button', { name: 'No, es otra' }))
    expect(onDismiss).toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: 'Sí, ya la tengo: no guardar' }))
    expect(onSame).toHaveBeenCalled()
  })
})
