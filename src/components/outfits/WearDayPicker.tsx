import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { dayAfter } from '../../outfits/dayBands'
import { localDay } from '../../stats/wardrobeStats'

const dayFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })

/** «hoy», «mañana» or «el jueves 18 de diciembre». */
export function dayName(day: string, today = localDay()) {
  if (day === today) return 'hoy'
  if (day === localDay(dayAfter(new Date(`${today}T12:00:00`), 1))) return 'mañana'
  return `el ${dayFormat.format(new Date(`${day}T12:00:00`))}`
}

interface TriggerProps {
  onClick: () => void
  'aria-expanded': boolean
  'aria-controls': string
  'aria-haspopup': 'dialog'
}

interface WearDayPickerProps {
  /** The button that opens it, given the props it needs. */
  trigger: (props: TriggerProps) => ReactNode
  /** The day it is for by the hour (today, or tomorrow from 22:00): first and marked. */
  suggested: string
  today: string
  /** Days this outfit is already down for: not offered again. */
  done?: string[]
  /** Records (a day today or gone) or plans (a coming day) the outfit. */
  onChoose: (day: string) => Promise<void>
  /** Which side of the button the panel lines up with. */
  align?: 'start' | 'end'
}

/**
 * «Me lo pongo» asks the day each time: today, tomorrow or another date. A day today or gone is recorded as worn; a
 * coming one is planned, and counts once confirmed on its day. Opens above its button, as it is often at the bottom
 * of the screen (below it without room above); Escape or a touch outside closes it.
 */
export default function WearDayPicker({ trigger, suggested, today, done = [], onChoose, align = 'start' }: WearDayPickerProps) {
  const [open, setOpen] = useState(false)
  const [other, setOther] = useState(suggested)
  const [busy, setBusy] = useState(false)
  // Above the button, as it is often at the bottom of the screen, below it when there is no room above; and moved
  // sideways so it stays on screen (a card on the left of a phone's grid).
  const [place, setPlace] = useState<{ below: boolean; left: number }>()
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const tomorrow = localDay(dayAfter(new Date(`${today}T12:00:00`), 1))
  const quick = [today, tomorrow].sort((a, b) => Number(b === suggested) - Number(a === suggested))

  useEffect(() => {
    if (!open) return
    setOther(suggested)
    panel.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus()
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === 'Escape' : !root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', close)
    document.addEventListener('pointerdown', close)
    return () => {
      document.removeEventListener('keydown', close)
      document.removeEventListener('pointerdown', close)
    }
  }, [open, suggested])

  useLayoutEffect(() => {
    if (!open || !root.current || !panel.current) return setPlace(undefined)
    const box = root.current.getBoundingClientRect()
    const width = panel.current.offsetWidth
    const wanted = align === 'end' ? box.right - width : box.left
    const left = Math.min(Math.max(wanted, 8), window.innerWidth - width - 8)
    // Room for the panel under the header (and the example's banner) above the button.
    setPlace({ below: box.top - panel.current.offsetHeight - 8 < 140, left: left - box.left })
  }, [open, align])

  async function choose(day: string) {
    setBusy(true)
    try {
      await onChoose(day)
      setOpen(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wear-day" ref={root}>
      {trigger({ onClick: () => setOpen(!open), 'aria-expanded': open, 'aria-controls': id, 'aria-haspopup': 'dialog' })}
      {open && (
        <div className="wear-day-panel" id={id} ref={panel} role="dialog" aria-label="¿Qué día te lo pones?" data-side={place?.below ? 'below' : undefined} style={{ left: place?.left ?? 0, visibility: place ? undefined : 'hidden' }}>
          <p className="wear-day-title">¿Qué día?</p>
          <div className="wear-day-options">
            {quick.map((day) => (
              <button key={day} type="button" className="wear-day-option" data-suggested={day === suggested || undefined} disabled={busy || done.includes(day)} onClick={() => void choose(day)}>
                <strong>{day === today ? 'Hoy' : 'Mañana'}</strong>
                <span>{done.includes(day) ? 'Ya apuntado' : day === today ? 'Apuntarlo' : 'Planificarlo'}</span>
              </button>
            ))}
          </div>
          <form className="wear-day-other" onSubmit={(event) => { event.preventDefault(); if (other && !done.includes(other)) void choose(other) }}>
            <label>
              <span>Otro día</span>
              <input type="date" value={other} required onChange={(event) => setOther(event.target.value)} />
            </label>
            <button type="submit" className="button button-outline" disabled={busy || !other || done.includes(other)}>{other > today ? 'Planificar' : 'Apuntar'}</button>
          </form>
          <p className="wear-day-note">Un día que aún no ha llegado queda planificado: cuenta cuando lo confirmes ese día.</p>
        </div>
      )}
    </div>
  )
}
