import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import LookCarousel from './LookCarousel'

afterEach(() => vi.useRealTimers())

function swipe(element: Element, dx: number, dy = 0) {
  fireEvent.touchStart(element, { touches: [{ clientX: 200, clientY: 200 }] })
  fireEvent.touchMove(element, { touches: [{ clientX: 200 + dx / 2, clientY: 200 + dy / 2 }] })
  fireEvent.touchMove(element, { touches: [{ clientX: 200 + dx, clientY: 200 + dy }] })
  fireEvent.touchEnd(element, { changedTouches: [{ clientX: 200 + dx, clientY: 200 + dy }] })
}

function renderCarousel(index = 1, changed = false) {
  const onGo = vi.fn()
  const onGarment = vi.fn()
  render(
    <LookCarousel count={3} index={index} changed={changed} onGo={onGo}>
      <button type="button" onClick={onGarment}>Camisa</button>
    </LookCarousel>
  )
  return { onGo, onGarment, card: screen.getByRole('button', { name: 'Camisa' }) }
}

describe('LookCarousel', () => {
  it('swiping sideways passes to the next or the previous idea once the card has gone', () => {
    vi.useFakeTimers()
    const { onGo, onGarment, card } = renderCarousel()
    swipe(card, -120)
    expect(onGo).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(250) })
    expect(onGo).toHaveBeenLastCalledWith(2)
    // The touch that moved the card does not also open the garment under the finger.
    fireEvent.click(card)
    expect(onGarment).not.toHaveBeenCalled()

    // A click that comes later (the mouse, the keyboard) is not the swipe's.
    fireEvent.click(card)
    expect(onGarment).toHaveBeenCalledTimes(1)

    swipe(card, 120)
    act(() => { vi.advanceTimersByTime(250) })
    expect(onGo).toHaveBeenLastCalledWith(0)
  })

  it('stays when the finger moves little, up and down, or past the last idea', () => {
    vi.useFakeTimers()
    const { onGo, onGarment, card } = renderCarousel(2)
    swipe(card, -40)
    swipe(card, -120, -300)
    swipe(card, -150)
    act(() => { vi.advanceTimersByTime(500) })
    expect(onGo).not.toHaveBeenCalled()
    // A tap afterwards is a tap: it opens the garment.
    fireEvent.click(card)
    expect(onGarment).toHaveBeenCalledTimes(1)
  })

  it('goes with the arrows and the dots, and tells which idea is shown', () => {
    vi.useFakeTimers()
    const { onGo } = renderCarousel(0)
    expect(screen.getByText('Idea 1 de 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Idea anterior' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Idea 1' })).toHaveAttribute('aria-current', 'true')
    fireEvent.click(screen.getByRole('button', { name: 'Idea siguiente' }))
    act(() => { vi.advanceTimersByTime(250) })
    expect(onGo).toHaveBeenLastCalledWith(1)
    fireEvent.click(screen.getByRole('button', { name: 'Idea 3' }))
    act(() => { vi.advanceTimersByTime(250) })
    expect(onGo).toHaveBeenLastCalledWith(2)
  })

  it('after a garment was changed, can go back to the idea it came from', () => {
    vi.useFakeTimers()
    const { onGo } = renderCarousel(1, true)
    expect(screen.getByText('Cambiada a partir de la idea 2')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Idea 2' })).not.toHaveAttribute('aria-current')
    fireEvent.click(screen.getByRole('button', { name: 'Idea 2' }))
    act(() => { vi.advanceTimersByTime(250) })
    expect(onGo).toHaveBeenLastCalledWith(1)
  })

  it('shows no arrows or dots for a single idea', () => {
    render(<LookCarousel count={1} index={0} changed={false} onGo={() => {}}><span>Outfit</span></LookCarousel>)
    expect(screen.queryByRole('group', { name: 'Ideas de outfit' })).not.toBeInTheDocument()
  })
})
