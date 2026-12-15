import { useLayoutEffect, useRef, useState } from 'react'
import { Delete02Icon, PencilEdit02Icon, Tick02Icon, TShirtIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { database } from '../../db/database'
import { useDressDay } from '../../outfits/dayBands'
import { localDay } from '../../stats/wardrobeStats'
import { wearOn } from '../../stats/plans'
import WearDayPicker, { dayName } from './WearDayPicker'
import type { Garment, Outfit } from '../../types/domain'
import { askConfirm } from '../confirmDialog'
import { FlipCard } from './reactBitsOutfits'
import { GarmentThumbnail } from '../GarmentPhoto'
import { garmentLabel } from '../OutfitBoard'
import OutfitCollage from './OutfitCollage'
import type { OutfitData } from './outfitData'

type Filter = 'all' | 'favorites' | 'worn'

/** The card turns on any press: a button on its back keeps its own pointer and keys, so it acts instead. */
const keepPress = {
  onPointerDown: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  onKeyDown: (event: { stopPropagation: () => void }) => event.stopPropagation()
}

const FILTERS: Array<[Filter, string]> = [['all', 'Todos'], ['favorites', 'Guardados'], ['worn', 'Usados']]

function sameDay(date: Date, other: Date) {
  return date.toDateString() === other.toDateString()
}

/** «Hoy», «ayer», «hace 3 días»… */
function daysAgo(iso: string) {
  const days = Math.round((Date.now() - Date.parse(iso)) / 86_400_000)
  if (sameDay(new Date(iso), new Date())) return 'hoy'
  if (days <= 1) return 'ayer'
  return days < 30 ? `hace ${days} días` : new Intl.DateTimeFormat('es', { dateStyle: 'medium' }).format(new Date(iso))
}

interface SavedOutfitsProps {
  garments: Garment[]
  data: OutfitData
  onChanged: () => Promise<void>
  /** Opens the outfit in the studio, to change it. */
  onOpen: (outfit: Outfit) => void
  /** To the studio, to make a new outfit. */
  onCreate: () => void
}

/** The outfits the user keeps or has worn: to wear again, change, rename or delete. */
export default function SavedOutfits({ garments, data, onChanged, onOpen, onCreate }: SavedOutfitsProps) {
  const [filter, setFilter] = useState<Filter>('all')
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  // The day «Me lo pongo» offers first, by the hour (as in Inicio): today, or tomorrow from 22:00.
  const { today, targetDay } = useDressDay()
  const kept = data.outfits.filter((outfit) => outfit.favorite || outfit.kind === 'manual' || outfit.wornAt)
  const shown = kept
    .filter((outfit) => filter === 'all' || (filter === 'worn' ? outfit.wornAt : outfit.favorite || outfit.kind === 'manual'))
    .sort((a, b) => (b.wornAt ?? b.createdAt).localeCompare(a.wornAt ?? a.createdAt))
  const wearings = (outfit: Outfit) => data.feedback.filter((event) => event.type === 'worn' && event.outfitId === outfit.id).length || (outfit.wornAt ? 1 : 0)

  async function run(action: () => Promise<unknown>, message: string) {
    setError('')
    setDone('')
    try {
      await action()
      await onChanged()
    } catch {
      setError(message)
    }
  }

  /** «Me lo pongo» on a day: recorded as worn on a day today or gone, planned for a coming one. */
  async function wear(outfit: Outfit, day: string) {
    await run(() => wearOn(outfit, day, today), 'No se pudo guardar esta acción en el historial local.')
    setDone(day > today ? `«${outfit.name || outfit.occasion}» planificado para ${dayName(day, today)}.` : `«${outfit.name || outfit.occasion}» apuntado ${dayName(day, today)}.`)
  }

  function rename(outfit: Outfit, name: string) {
    const trimmed = name.trim()
    if (trimmed === (outfit.name ?? '')) return
    void run(() => database.outfits.put({ ...outfit, name: trimmed || undefined }), 'No se pudo cambiar el nombre.')
  }

  async function remove(outfit: Outfit) {
    if (!await askConfirm('¿Eliminar este outfit? Las prendas siguen en tu armario.', 'Eliminar outfit')) return
    void run(() => database.outfits.delete(outfit.id), 'No se pudo eliminar el outfit.')
  }

  if (!kept.length) {
    return (
      <section className="empty-state">
        <div className="empty-mark" aria-hidden="true">♡</div>
        <h2>Aún no hay outfits.</h2>
        <p>Crea uno: Molt te propone el de hoy según la ocasión y el tiempo, y lo cambias pieza a pieza. Los que guardes o te pongas aparecerán aquí.</p>
        <button className="button button-dark" type="button" onClick={onCreate}>Crear outfit</button>
      </section>
    )
  }

  return (
    <section className="saved-outfits" aria-label="Mis outfits">
      <div className="choice-row" role="group" aria-label="Qué outfits mostrar">
        {FILTERS.map(([value, label]) => (
          <button key={value} type="button" className={`choice-chip ${filter === value ? 'selected' : ''}`} aria-pressed={filter === value} onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {done && !error && <p className="outfit-notice" role="status">{done}</p>}
      <div className="saved-grid">
        {shown.map((outfit) => {
          const outfitGarments = outfit.garmentIds.map((id) => garments.find((garment) => garment.id === id)).filter((garment): garment is Garment => Boolean(garment))
          const count = wearings(outfit)
          const title = outfit.name || outfit.occasion
          const missing = outfit.garmentIds.length - outfitGarments.length
          const wornToday = Boolean(outfit.wornAt) && localDay(new Date(outfit.wornAt!)) === today
          return (
            <article className="saved-card" key={outfit.id}>
              {/* React Bits' FlipCard is the card itself: the collage in front; touched (or dragged sideways) it turns to
                  show its garments, with «Cambiar» and «Eliminar» as two icons side by side under them. Under the card, the
                  name, when it was worn and what to do today. */}
              <FlipCard
                className="saved-flip"
                ariaLabel={`${title}: dar la vuelta para ver sus prendas`}
                background="#FFFFFF"
                color="#2D2838"
                radius={16}
                tiltMax={7}
                glareOpacity={0.14}
                hoverScale={1.015}
                shadowColor="#2D2838"
                shadowOpacity={0.18}
                front={(
                  <div className="saved-art">
                    {outfitGarments.length > 0 && <OutfitCollage garments={outfitGarments} />}
                    <span className="saved-tags">
                      <span className="saved-origin" data-kind={outfit.kind}>{outfit.kind === 'manual' ? 'Creado por ti' : 'Idea de Molt'}</span>
                      {missing > 0 && <span className="saved-missing" title="Algunas prendas de este outfit ya no están en el armario">{missing === 1 ? 'Falta 1 prenda' : `Faltan ${missing} prendas`}</span>}
                    </span>
                  </div>
                )}
                back={(
                  <div className="saved-back">
                    <p className="saved-back-title">{title}</p>
                    <ul className="saved-back-list">
                      {outfitGarments.map((garment) => (
                        <li key={garment.id}>
                          <span className="garment-tile"><GarmentThumbnail garment={garment} alt="" /></span>
                          <span>{garmentLabel(garment)}</span>
                        </li>
                      ))}
                    </ul>
                    <div className="saved-back-actions">
                      <button type="button" className="icon-button saved-edit" {...keepPress} onClick={(event) => { event.stopPropagation(); onOpen(outfit) }} aria-label={`Cambiar ${title}`} title="Cambiar">
                        <HugeiconsIcon icon={PencilEdit02Icon} size={17} />
                      </button>
                      <button type="button" className="icon-button saved-remove" {...keepPress} onClick={(event) => { event.stopPropagation(); void remove(outfit) }} aria-label={`Eliminar ${title}`} title="Eliminar">
                        <HugeiconsIcon icon={Delete02Icon} size={17} />
                      </button>
                    </div>
                  </div>
                )}
              />
              {/* Name and when, with «Me lo pongo» as a small button beside them: it asks the day. */}
              <div className="saved-foot">
                <div className="saved-foot-text">
                  <OutfitName key={title} title={title} onRename={(value) => rename(outfit, value === outfit.occasion ? '' : value)} />
                  <p className="saved-meta">
                    {outfit.occasion} · {outfit.wornAt ? `puesto ${daysAgo(outfit.wornAt)}${count > 1 ? ` · ${count} veces` : ''}` : `guardado ${daysAgo(outfit.createdAt)}`}
                  </p>
                </div>
                <WearDayPicker
                  suggested={targetDay}
                  today={today}
                  done={wornToday ? [today] : []}
                  align="end"
                  onChoose={(day) => wear(outfit, day)}
                  trigger={(props) => (
                    <button type="button" className="saved-wear" aria-label={`Me lo pongo: ${title}`} title="Me lo pongo" {...props}>
                      <HugeiconsIcon icon={wornToday ? Tick02Icon : TShirtIcon} size={16} />
                      <span>{wornToday ? 'Puesto hoy' : 'Me lo pongo'}</span>
                    </button>
                  )}
                />
              </div>
            </article>
          )
        })}
      </div>
      {!shown.length && <p className="batch-none">Nada en este filtro todavía.</p>}
    </section>
  )
}

/**
 * The outfit's name, edited where it is shown. A long name wraps onto more lines instead of being cut off: the field
 * grows with its text. Enter confirms it (there are no line breaks in a name), as leaving the field does.
 */
function OutfitName({ title, onRename }: { title: string; onRename: (name: string) => void }) {
  const field = useRef<HTMLTextAreaElement>(null)
  const fit = () => {
    const element = field.current
    if (!element) return
    element.style.height = 'auto'
    element.style.height = `${element.scrollHeight}px`
  }
  useLayoutEffect(fit, [title])
  return (
    <textarea
      ref={field}
      className="saved-name"
      aria-label="Nombre del outfit"
      defaultValue={title}
      rows={1}
      maxLength={60}
      onInput={fit}
      onKeyDown={(event) => {
        if (event.key !== 'Enter') return
        event.preventDefault()
        event.currentTarget.blur()
      }}
      onBlur={(event) => onRename(event.target.value.replace(/\s+/g, ' '))}
    />
  )
}
