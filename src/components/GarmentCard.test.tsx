import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import GarmentCard from './GarmentCard'
import type { Garment } from '../types/domain'

vi.mock('./GarmentPhoto', () => ({ GarmentThumbnail: () => null }))

const garment: Garment = {
  id: 'a', name: 'Camisa', category: 'Parte superior', subcategory: 'Camisa', colors: [], seasons: [], styles: [],
  dressLevels: [], role: 'Top', width: 10, height: 10,
  confirmedAttributes: [], suggestedAttributes: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
}

afterEach(() => vi.useRealTimers())

// jsdom has no PointerEvent: without one the events arrive with no position or pointer type.
if (!('PointerEvent' in window)) {
  class TestPointerEvent extends MouseEvent {
    pointerType: string
    constructor(type: string, init: PointerEventInit = {}) {
      super(type, init)
      this.pointerType = init.pointerType ?? ''
    }
  }
  Object.assign(window, { PointerEvent: TestPointerEvent })
}

describe('GarmentCard', () => {
  it('holding a finger chooses the garment instead of opening it', () => {
    vi.useFakeTimers()
    const onOpen = vi.fn()
    const onLongPress = vi.fn()
    render(<GarmentCard garment={garment} label="Camisa" onOpen={onOpen} onLongPress={onLongPress} />)
    const card = screen.getByRole('button', { name: 'Camisa' })

    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 10, clientY: 10 })
    act(() => { vi.advanceTimersByTime(600) })
    fireEvent.pointerUp(card, { pointerType: 'touch' })
    fireEvent.click(card)
    expect(onLongPress).toHaveBeenCalledTimes(1)
    expect(onOpen).not.toHaveBeenCalled()

    // A short tap opens it; a finger that moves is scrolling, not holding.
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 10, clientY: 10 })
    fireEvent.pointerUp(card, { pointerType: 'touch' })
    fireEvent.click(card)
    expect(onOpen).toHaveBeenCalledTimes(1)
    fireEvent.pointerDown(card, { pointerType: 'touch', clientX: 10, clientY: 10 })
    fireEvent.pointerMove(card, { pointerType: 'touch', clientX: 10, clientY: 40 })
    act(() => { vi.advanceTimersByTime(600) })
    expect(onLongPress).toHaveBeenCalledTimes(1)
  })

  it('shows whether it is chosen and when it is in the laundry', () => {
    const { rerender } = render(<GarmentCard garment={{ ...garment, availability: 'laundry' }} label="Camisa" onOpen={() => {}} />)
    const card = screen.getByRole('button', { name: 'Camisa' })
    expect(card).not.toHaveAttribute('aria-pressed')
    expect(screen.getByText('Lavadora')).toBeInTheDocument()
    rerender(<GarmentCard garment={garment} label="Camisa" onOpen={() => {}} selected />)
    expect(card).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Lavadora')).not.toBeInTheDocument()
  })
})
