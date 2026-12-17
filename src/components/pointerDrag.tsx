import { createContext, useCallback, useContext, useEffect, useRef, useState, type Context, type DragEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

// Dragging something onto a drop zone with the pointer (mouse, pen or finger), shared by «Varias prendas» (a garment
// or a photo onto another garment) and «Mis outfits» (an outfit onto a folder). A mouse starts dragging after a few
// pixels; a finger after holding still for a moment, so scrolling the list still works. With `hold: 'always'` the
// mouse must hold still too, for things that already move under a plain drag (a card that turns).
//
// While dragging, the page does not scroll under the finger, a ghost follows the pointer with what dropping would
// do, and the click that ends the drag does not also press what is under it. Escape cancels.

export interface DragState<Item, Target> { item: Item; x: number; y: number; over?: Target }

interface DragContext<Item, Target> {
  dragging?: DragState<Item, Target>
  /** Props for whatever starts a drag. */
  handle: (item: Item, disabled?: boolean) => { onPointerDown: (event: ReactPointerEvent) => void; onDragStart: (event: DragEvent) => void }
}

interface ProviderProps<Item, Target> {
  children: ReactNode
  /** The drop zone under the pointer, if any. */
  targetAt: (x: number, y: number) => Target | undefined
  onDrop: (item: Item, target: Target | undefined) => void
  /** What dropping here would do, shown under the ghost. */
  hint: (item: Item, target: Target | undefined) => string
  /** The picture that follows the pointer. */
  ghost: (item: Item) => ReactNode
  /** 'touch': only a finger holds before dragging; 'always': the mouse too. */
  hold?: 'touch' | 'always'
  /** A class for the ghost: 'lifted' raises it above the finger, so it does not hide where it is going. */
  ghostClassName?: string
  /** Called once dragging starts, with the element the press began on (to let go of what it was doing). */
  onStart?: (element: HTMLElement, event: { pointerId: number }) => void
}

/** Mouse: pixels before a press becomes a drag. Hold: how long to keep still, and how far the pointer may wander. */
const MOUSE_SLOP = 6
export const HOLD_MS = 350
const TOUCH_SLOP = 10

/** A drag-and-drop of its own kind of item: its provider, and the hook its items and drop zones read. */
export function createPointerDrag<Item, Target>() {
  const DragContextOf: Context<DragContext<Item, Target>> = createContext<DragContext<Item, Target>>({
    handle: () => ({ onPointerDown: () => undefined, onDragStart: () => undefined })
  })

  function PointerDragProvider({ children, targetAt, onDrop, hint, ghost, ghostClassName, hold = 'touch', onStart }: ProviderProps<Item, Target>) {
    const [dragging, setDragging] = useState<DragState<Item, Target>>()
    /** Ends the drag in progress (also when the screen goes away mid-drag). */
    const cleanup = useRef<(() => void) | undefined>(undefined)
    // The latest callbacks, so a drag that started before a render drops with the current ones.
    const latest = useRef({ targetAt, onDrop, onStart, hold })
    latest.current = { targetAt, onDrop, onStart, hold }

    useEffect(() => () => cleanup.current?.(), [])

    const handle = useCallback((item: Item, disabled = false) => ({
      // The browser's own image dragging would take over the mouse.
      onDragStart: (event: DragEvent) => event.preventDefault(),
      onPointerDown: (event: ReactPointerEvent) => {
        if (disabled || event.button !== 0 || cleanup.current) return
        const element = event.currentTarget as HTMLElement
        const pointerId = event.pointerId
        const touch = event.pointerType !== 'mouse'
        const holds = touch || latest.current.hold === 'always'
        const startX = event.clientX
        const startY = event.clientY
        let active = false
        let holdTimer: ReturnType<typeof setTimeout> | undefined
        const begin = (x: number, y: number) => {
          active = true
          clearTimeout(holdTimer)
          latest.current.onStart?.(element, { pointerId })
          setDragging({ item, x, y, over: latest.current.targetAt(x, y) })
          if (touch) navigator.vibrate?.(15)
        }
        if (holds) holdTimer = setTimeout(() => begin(startX, startY), HOLD_MS)
        const move = (moved: PointerEvent) => {
          if (moved.pointerId !== pointerId) return
          const distance = Math.hypot(moved.clientX - startX, moved.clientY - startY)
          if (!active) {
            if (holds) {
              // It moved before the hold: it is scrolling (or turning a card), not dragging.
              if (distance > TOUCH_SLOP) end()
              return
            }
            if (distance < MOUSE_SLOP) return
            begin(moved.clientX, moved.clientY)
          }
          setDragging({ item, x: moved.clientX, y: moved.clientY, over: latest.current.targetAt(moved.clientX, moved.clientY) })
        }
        // While a finger drags, the page must not scroll under it.
        const blockScroll = (touchMove: TouchEvent) => { if (active) touchMove.preventDefault() }
        // The click that ends a drag must not also press the button under the pointer.
        const swallowClick = (click: MouseEvent) => { click.stopPropagation(); click.preventDefault() }
        const up = (released: PointerEvent) => {
          if (released.pointerId !== pointerId) return
          if (active) {
            latest.current.onDrop(item, latest.current.targetAt(released.clientX, released.clientY))
            window.addEventListener('click', swallowClick, { capture: true, once: true })
            setTimeout(() => window.removeEventListener('click', swallowClick, { capture: true }), 0)
          }
          end()
        }
        const cancel = (cancelled: PointerEvent) => {
          // A pointercancel sent on starting (onStart, to stop what the pressed element was doing) is not the end of it.
          if (cancelled.pointerId === pointerId && !(active && !cancelled.isTrusted)) end()
        }
        const key = (pressed: KeyboardEvent) => { if (pressed.key === 'Escape') end() }
        // A long press would otherwise open the browser's menu for the image.
        const noMenu = (menu: Event) => { if (holds) menu.preventDefault() }
        function end() {
          clearTimeout(holdTimer)
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', up)
          window.removeEventListener('pointercancel', cancel)
          window.removeEventListener('touchmove', blockScroll)
          window.removeEventListener('keydown', key)
          window.removeEventListener('contextmenu', noMenu)
          cleanup.current = undefined
          setDragging(undefined)
        }
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
        window.addEventListener('pointercancel', cancel)
        window.addEventListener('touchmove', blockScroll, { passive: false })
        window.addEventListener('keydown', key)
        window.addEventListener('contextmenu', noMenu)
        cleanup.current = end
      }
    }), [])

    return (
      <DragContextOf.Provider value={{ dragging, handle }}>
        {children}
        {dragging && (
          <div className={ghostClassName ? `card-drag-ghost ${ghostClassName}` : 'card-drag-ghost'} style={{ transform: `translate(${dragging.x}px, ${dragging.y}px)` }} aria-hidden="true">
            {ghost(dragging.item)}
            <span>{hint(dragging.item, dragging.over)}</span>
          </div>
        )}
      </DragContextOf.Provider>
    )
  }

  return { PointerDragProvider, usePointerDrag: () => useContext(DragContextOf) }
}
