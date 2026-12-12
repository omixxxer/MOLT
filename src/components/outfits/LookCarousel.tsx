import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type TouchEvent } from 'react'

interface LookCarouselProps {
  /** How many ideas there are. */
  count: number
  /** The idea on the board, or the last one shown when the board was changed by hand. */
  index: number
  /** The board no longer is that idea as proposed: a garment was changed. */
  changed: boolean
  onGo: (index: number) => void
  children: ReactNode
}

/** A finger that moves this far sideways passes to the next idea. */
const SWIPE_DISTANCE = 80
/** Moving this far decides whether the finger is going sideways (ideas) or up and down (the page). */
const DECIDE_DISTANCE = 10
const LEAVE_MS = 200
/** A click this soon after a swipe ends is the swipe's own, not a tap. */
const CLICK_AFTER_SWIPE_MS = 400
/** With more ideas than this the dots would not fit: only the count is shown. */
const MAX_DOTS = 12

type Motion = { offset: number; animate: boolean; fading?: boolean }

const prefersReducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/**
 * The outfit as a card to swipe, like a deck: it follows the finger, tilting a little, and goes off to one side
 * while the next idea comes in from the other. Arrows and dots under it do the same with a click or the keyboard.
 */
export default function LookCarousel({ count, index, changed, onGo, children }: LookCarouselProps) {
  const card = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number; sideways?: boolean } | null>(null)
  /** When a swipe ended: the click the browser may send right after it is not a tap on a garment. */
  const draggedAt = useRef(-Infinity)
  const timer = useRef<number | undefined>(undefined)
  const [motion, setMotion] = useState<Motion>({ offset: 0, animate: false })
  const multiple = count > 1

  useEffect(() => () => window.clearTimeout(timer.current), [])

  /** The card leaves to one side and the idea `target` comes in from the other. */
  function go(target: number, direction: 1 | -1) {
    if (target < 0 || target >= count || target === index && !changed) return
    if (prefersReducedMotion()) {
      onGo(target)
      return
    }
    const width = card.current?.offsetWidth ?? 320
    setMotion({ offset: -direction * width * 1.2, animate: true, fading: true })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      onGo(target)
      setMotion({ offset: direction * width * 0.35, animate: false, fading: true })
      // Next frame, so the new card starts from the side before sliding in.
      requestAnimationFrame(() => requestAnimationFrame(() => setMotion({ offset: 0, animate: true })))
    }, LEAVE_MS)
  }

  function start(event: TouchEvent) {
    const point = event.touches[0]
    touch.current = multiple && point ? { x: point.clientX, y: point.clientY } : null
  }

  function move(event: TouchEvent) {
    const begin = touch.current
    const point = event.touches[0]
    if (!begin || !point) return
    const dx = point.clientX - begin.x
    const dy = point.clientY - begin.y
    if (begin.sideways === undefined) {
      if (Math.abs(dx) < DECIDE_DISTANCE && Math.abs(dy) < DECIDE_DISTANCE) return
      begin.sideways = Math.abs(dx) > Math.abs(dy)
      if (!begin.sideways) return
    }
    if (!begin.sideways) return
    // Past the first or the last idea the card resists: there is nothing there.
    const target = index + (dx < 0 ? 1 : -1)
    const resist = target < 0 || target >= count ? 0.3 : 1
    setMotion({ offset: dx * resist, animate: false })
  }

  function end(event: TouchEvent) {
    const begin = touch.current
    touch.current = null
    const point = event.changedTouches[0]
    if (!begin?.sideways || !point) return
    draggedAt.current = performance.now()
    const dx = point.clientX - begin.x
    const target = index + (dx < 0 ? 1 : -1)
    if (Math.abs(dx) >= SWIPE_DISTANCE && target >= 0 && target < count) go(target, dx < 0 ? 1 : -1)
    else setMotion({ offset: 0, animate: true })
  }

  // The touch that moved the card was a swipe, not a touch on a garment of the collage.
  function swallowClick(event: MouseEvent) {
    if (performance.now() - draggedAt.current > CLICK_AFTER_SWIPE_MS) return
    draggedAt.current = -Infinity
    event.preventDefault()
    event.stopPropagation()
  }

  const width = card.current?.offsetWidth || 320
  const style: CSSProperties = {
    transform: motion.offset ? `translateX(${motion.offset}px) rotate(${(motion.offset / width) * 6}deg)` : undefined,
    opacity: motion.fading ? 0 : motion.offset ? Math.max(0.4, 1 - Math.abs(motion.offset) / (width * 1.6)) : undefined,
    transition: motion.animate ? `transform ${LEAVE_MS}ms ease-out, opacity ${LEAVE_MS}ms ease-out` : 'none'
  }

  return (
    <div className="look-carousel">
      <div
        ref={card}
        className="look-card"
        style={style}
        onTouchStart={start}
        onTouchMove={move}
        onTouchEnd={end}
        onTouchCancel={() => { touch.current = null; setMotion({ offset: 0, animate: true }) }}
        onClickCapture={swallowClick}
      >
        {children}
      </div>
      {multiple && (
        <div className="look-pager" role="group" aria-label="Ideas de outfit">
          <button type="button" className="icon-button" onClick={() => go(index - 1, -1)} disabled={index <= 0} aria-label="Idea anterior">
            <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />
          </button>
          {count <= MAX_DOTS && <span className="look-dots">
            {Array.from({ length: count }, (_, dot) => (
              <button
                key={dot}
                type="button"
                className="look-dot"
                aria-label={`Idea ${dot + 1}`}
                aria-current={dot === index && !changed ? 'true' : undefined}
                data-last={dot === index && changed ? '' : undefined}
                onClick={() => go(dot, dot < index ? -1 : 1)}
              />
            ))}
          </span>}
          <button type="button" className="icon-button" onClick={() => go(index + 1, 1)} disabled={index >= count - 1} aria-label="Idea siguiente">
            <HugeiconsIcon icon={ArrowRight01Icon} size={16} />
          </button>
          <span className="look-count" aria-live="polite">{changed ? `Cambiada a partir de la idea ${index + 1}` : `Idea ${index + 1} de ${count}`}</span>
        </div>
      )}
    </div>
  )
}
