import { Tick02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useRef, type PointerEvent } from 'react'
import { colorSwatch } from '../ai/colors'
import type { Garment } from '../types/domain'
import { GarmentThumbnail } from './GarmentPhoto'

interface GarmentCardProps {
  garment: Garment
  label: string
  /** Opens the garment, or, while choosing several, adds it to or takes it out of the selection. */
  onOpen: () => void
  /** Set while choosing several garments: the card shows whether it is chosen. */
  selected?: boolean
  /** Holding a finger on the card (touch only): starts choosing several, with this one. */
  onLongPress?: () => void
}

const LONG_PRESS_MS = 500
/** A finger that moves further than this is scrolling, not holding. */
const LONG_PRESS_SLOP = 10

const availabilityTags: Partial<Record<NonNullable<Garment['availability']>, string>> = { laundry: 'Lavadora', unavailable: 'Guardada' }

/** A garment in the wardrobe: the picture on a light surface, what it is underneath. */
export default function GarmentCard({ garment, label, onOpen, selected, onLongPress }: GarmentCardProps) {
  const details = [garment.brand, garment.size].filter(Boolean).join(' · ') || garment.category
  const press = useRef<{ timer: number; x: number; y: number; fired: boolean }>(undefined)
  const selecting = selected !== undefined
  const tag = garment.availability && availabilityTags[garment.availability]

  function cancelPress() {
    if (press.current && !press.current.fired) {
      window.clearTimeout(press.current.timer)
      press.current = undefined
    }
  }

  function startPress(event: PointerEvent<HTMLButtonElement>) {
    // A new touch starts afresh, even if the last long press ended without its click.
    cancelPress()
    press.current = undefined
    if (!onLongPress || event.pointerType === 'mouse') return
    const timer = window.setTimeout(() => {
      if (!press.current) return
      press.current.fired = true
      navigator.vibrate?.(10)
      onLongPress()
    }, LONG_PRESS_MS)
    press.current = { timer, x: event.clientX, y: event.clientY, fired: false }
  }

  function movePress(event: PointerEvent<HTMLButtonElement>) {
    const begin = press.current
    if (begin && !begin.fired && Math.hypot(event.clientX - begin.x, event.clientY - begin.y) > LONG_PRESS_SLOP) cancelPress()
  }

  return (
    <button
      className="garment-card"
      type="button"
      aria-label={label}
      aria-pressed={selecting ? selected : undefined}
      data-selected={selected ? '' : undefined}
      onClick={() => {
        // The click that follows a long press already did its work: it chose the garment.
        if (press.current?.fired) {
          press.current = undefined
          return
        }
        onOpen()
      }}
      onPointerDown={startPress}
      onPointerMove={movePress}
      onPointerUp={cancelPress}
      onPointerCancel={cancelPress}
      onPointerLeave={cancelPress}
      // Holding a finger also opens the browser's menu for the image; here it means «choose».
      onContextMenu={(event) => { if (press.current) event.preventDefault() }}
    >
      <span className="garment-card-image" {...(garment.hasCutout ? { 'data-cutout': '' } : {})}>
        <GarmentThumbnail garment={garment} alt="" />
        {garment.code && <span className="garment-card-code">{garment.code}</span>}
        {tag && <span className="garment-card-tag">{tag}</span>}
        {selecting && <span className="garment-card-check" aria-hidden="true">{selected && <HugeiconsIcon icon={Tick02Icon} size={14} strokeWidth={2.5} />}</span>}
      </span>
      <span className="garment-card-title">{label}</span>
      <span className="garment-card-meta">
        {garment.colors.slice(0, 4).map((color) => <span key={color} className="color-dot" style={{ background: colorSwatch(color) }} title={color} />)}
        <span className="garment-card-details">{details}</span>
      </span>
    </button>
  )
}
