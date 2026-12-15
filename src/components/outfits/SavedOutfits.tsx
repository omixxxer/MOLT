import { useLayoutEffect, useRef, useState, type FormEvent } from 'react'
import { Delete02Icon, PencilEdit02Icon, Tick02Icon, TShirtIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { database } from '../../db/database'
import { useDressDay } from '../../outfits/dayBands'
import { outfitSeasons } from '../../outfits/outfitGenerator'
import { createFolder, deleteFolder, FOLDER_NAME_LENGTH, renameFolder, setInFolder } from '../../outfits/outfitFolders'
import { localDay } from '../../stats/wardrobeStats'
import { wearOn } from '../../stats/plans'
import WearDayPicker, { dayName } from './WearDayPicker'
import FolderPicker from './FolderPicker'
import type { Garment, Outfit, OutfitFolder, Season } from '../../types/domain'
import { askConfirm } from '../confirmDialog'
import { FlipCard } from './reactBitsOutfits'
import { GarmentThumbnail } from '../GarmentPhoto'
import { garmentLabel } from '../OutfitBoard'
import OutfitCollage from './OutfitCollage'
import type { OutfitData } from './outfitData'

/** The card turns on any press: a button on its back keeps its own pointer and keys, so it acts instead. */
const keepPress = {
  onPointerDown: (event: { stopPropagation: () => void }) => event.stopPropagation(),
  onKeyDown: (event: { stopPropagation: () => void }) => event.stopPropagation()
}

const SEASONS: Season[] = ['Primavera', 'Verano', 'Otoño', 'Invierno']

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

/**
 * The outfits the user keeps (saved or made by hand), to wear again, change, rename, file or delete. One only worn
 * is not here: it is in the history, where wearings repeat. Folders of the user's own come first; under them,
 * occasion and season filter whatever folder is open.
 */
export default function SavedOutfits({ garments, data, onChanged, onOpen, onCreate }: SavedOutfitsProps) {
  const [folderId, setFolderId] = useState<string>()
  const [occasion, setOccasion] = useState<string>()
  const [season, setSeason] = useState<Season>()
  const [adding, setAdding] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  // The day «Me lo pongo» offers first, by the hour (as in Inicio): today, or tomorrow from 22:00.
  const { today, targetDay } = useDressDay()
  const folders = data.folders
  const folder = folders.find((entry) => entry.id === folderId)
  const garmentsOf = (outfit: Outfit) => outfit.garmentIds.map((id) => garments.find((garment) => garment.id === id)).filter((garment): garment is Garment => Boolean(garment))
  const kept = data.outfits
    .filter((outfit) => outfit.favorite || outfit.kind === 'manual')
    .map((outfit) => ({ outfit, seasons: outfitSeasons(garmentsOf(outfit)) }))
  const inFolder = folder ? kept.filter(({ outfit }) => outfit.folderIds?.includes(folder.id)) : kept
  // A filter is offered only where it would leave some outfits out.
  const occasions = [...new Set(inFolder.map(({ outfit }) => outfit.occasion))].sort((a, b) => a.localeCompare(b, 'es'))
  const seasons = SEASONS.filter((entry) => inFolder.some(({ seasons: its }) => its.includes(entry)) && inFolder.some(({ seasons: its }) => !its.includes(entry)))
  const shown = inFolder
    .filter(({ outfit, seasons: its }) => (!occasion || outfit.occasion === occasion) && (!season || its.includes(season)))
    .map(({ outfit }) => outfit)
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

  /** Opens a folder (or all), with its own occasion and season filters. */
  function openFolder(id: string | undefined) {
    setFolderId(id)
    setOccasion(undefined)
    setSeason(undefined)
    setRenaming(false)
  }

  async function addFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '')
    if (!name.trim()) return
    let made: OutfitFolder | undefined
    await run(async () => { made = await createFolder(name) }, 'No se pudo crear la carpeta.')
    setAdding(false)
    if (made) openFolder(made.id)
  }

  async function renameOpen(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '')
    await run(() => renameFolder(folder!, name), 'No se pudo cambiar el nombre de la carpeta.')
    setRenaming(false)
  }

  async function removeFolder(target: OutfitFolder) {
    if (!await askConfirm(`¿Borrar la carpeta «${target.name}»? Sus outfits no se borran.`, 'Borrar carpeta')) return
    await run(() => deleteFolder(target), 'No se pudo borrar la carpeta.')
    openFolder(undefined)
  }

  if (!kept.length) {
    return (
      <section className="empty-state">
        <div className="empty-mark" aria-hidden="true">♡</div>
        <h2>Aún no hay outfits.</h2>
        <p>Crea uno: Molt te propone el de hoy según la ocasión y el tiempo, y lo cambias pieza a pieza. Los que guardes aparecerán aquí, y podrás ordenarlos en carpetas.</p>
        <button className="button button-dark" type="button" onClick={onCreate}>Crear outfit</button>
      </section>
    )
  }

  return (
    <section className="saved-outfits" aria-label="Mis outfits">
      <div className="choice-row folder-row" role="group" aria-label="Carpetas">
        <button type="button" className={`choice-chip ${!folder ? 'selected' : ''}`} aria-pressed={!folder} onClick={() => openFolder(undefined)}>
          Todos <span className="chip-count">{kept.length}</span>
        </button>
        {folders.map((entry) => {
          const count = kept.filter(({ outfit }) => outfit.folderIds?.includes(entry.id)).length
          return (
            <button key={entry.id} type="button" className={`choice-chip ${folder?.id === entry.id ? 'selected' : ''}`} aria-pressed={folder?.id === entry.id} onClick={() => openFolder(entry.id)}>
              {entry.name} <span className="chip-count">{count}</span>
            </button>
          )
        })}
        {adding ? (
          <form className="folder-name-form" onSubmit={(event) => void addFolder(event)}>
            <input name="name" aria-label="Nombre de la carpeta" placeholder="Nombre de la carpeta" maxLength={FOLDER_NAME_LENGTH} autoFocus required />
            <button type="submit" className="choice-chip selected">Crear</button>
            <button type="button" className="choice-chip" onClick={() => setAdding(false)}>Cancelar</button>
          </form>
        ) : (
          <button type="button" className="choice-chip folder-add" onClick={() => setAdding(true)}>+ Carpeta</button>
        )}
      </div>
      {folder && (
        <div className="folder-tools">
          {renaming ? (
            <form className="folder-name-form" onSubmit={(event) => void renameOpen(event)}>
              <input name="name" aria-label="Nuevo nombre de la carpeta" defaultValue={folder.name} maxLength={FOLDER_NAME_LENGTH} autoFocus required />
              <button type="submit" className="choice-chip selected">Guardar</button>
              <button type="button" className="choice-chip" onClick={() => setRenaming(false)}>Cancelar</button>
            </form>
          ) : (
            <>
              <button type="button" className="text-button" onClick={() => setRenaming(true)}>Renombrar «{folder.name}»</button>
              <button type="button" className="text-button" onClick={() => void removeFolder(folder)}>Borrar carpeta</button>
            </>
          )}
        </div>
      )}
      {(occasions.length > 1 || seasons.length > 0) && (
        <div className="choice-row filter-row" role="group" aria-label="Filtrar por ocasión y temporada">
          {occasions.length > 1 && occasions.map((value) => (
            <button key={value} type="button" className={`choice-chip ${occasion === value ? 'selected' : ''}`} aria-pressed={occasion === value} onClick={() => setOccasion(occasion === value ? undefined : value)}>{value}</button>
          ))}
          {seasons.map((value) => (
            <button key={value} type="button" className={`choice-chip ${season === value ? 'selected' : ''}`} aria-pressed={season === value} onClick={() => setSeason(season === value ? undefined : value)}>{value}</button>
          ))}
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      {done && !error && <p className="outfit-notice" role="status">{done}</p>}
      <div className="saved-grid">
        {shown.map((outfit) => {
          const outfitGarments = garmentsOf(outfit)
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
                <div className="saved-foot-actions">
                  <FolderPicker
                    title={title}
                    folders={folders}
                    inside={outfit.folderIds ?? []}
                    onToggle={(target, inside) => run(() => setInFolder(outfit, target.id, inside), 'No se pudo cambiar la carpeta.')}
                    onCreate={(name) => run(async () => setInFolder(outfit, (await createFolder(name)).id, true), 'No se pudo crear la carpeta.')}
                  />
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
              </div>
            </article>
          )
        })}
      </div>
      {!shown.length && (
        <p className="batch-none">
          {folder && !inFolder.length ? 'Esta carpeta está vacía: añade outfits con el botón de carpeta de cada uno.' : 'Ningún outfit con estos filtros.'}
        </p>
      )}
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
