import { useEffect, useLayoutEffect, useRef, useState } from 'react'

/**
 * A small panel anchored to its button (the day of «Me lo pongo», an outfit's folders). It opens above the button, as
 * it is often at the bottom of the screen, or below it when there is no room above, and moves sideways to stay on
 * screen (a card on the left of a phone's grid). Escape or a touch outside closes it; on opening, its first enabled
 * button or field takes the focus.
 */
export function useAnchoredPanel(open: boolean, close: () => void, align: 'start' | 'end' = 'start', prefer: 'above' | 'below' = 'above') {
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [place, setPlace] = useState<{ below: boolean; left: number }>()

  useEffect(() => {
    if (!open) return
    panel.current?.querySelector<HTMLElement>('button:not(:disabled), input:not(:disabled)')?.focus()
    const onEvent = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) close()
    }
    document.addEventListener('keydown', onEvent)
    document.addEventListener('pointerdown', onEvent)
    return () => {
      document.removeEventListener('keydown', onEvent)
      document.removeEventListener('pointerdown', onEvent)
    }
  }, [open, close])

  useLayoutEffect(() => {
    if (!open || !root.current || !panel.current) return setPlace(undefined)
    const box = root.current.getBoundingClientRect()
    const width = panel.current.offsetWidth
    const wanted = align === 'end' ? box.right - width : box.left
    const left = Math.min(Math.max(wanted, 8), window.innerWidth - width - 8)
    const height = panel.current.offsetHeight
    // Above: room for the panel under the header (and the example's banner). Below (a menu at the top of the page):
    // room over the bottom navigation.
    const below = prefer === 'below' ? box.bottom + height + 8 <= window.innerHeight - 80 : box.top - height - 8 < 140
    setPlace({ below, left: left - box.left })
  }, [open, align, prefer])

  const panelProps = {
    ref: panel,
    'data-side': place?.below ? 'below' : undefined,
    style: { left: place?.left ?? 0, visibility: place ? undefined : 'hidden' as const }
  }
  return { root, panelProps }
}
