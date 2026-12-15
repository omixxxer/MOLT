import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Cancel01Icon, Delete02Icon, Folder01Icon, FolderAddIcon, MoreHorizontalIcon, PencilEdit02Icon, Tick02Icon, TShirtIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { database } from '../../db/database'
import { useDressDay } from '../../outfits/dayBands'
import { outfitSeasons } from '../../outfits/outfitGenerator'
import { createFolder, deleteFolder, FOLDER_NAME_LENGTH, moveToFolder, renameFolder, setInFolder } from '../../outfits/outfitFolders'
import { localDay } from '../../stats/wardrobeStats'
import { wearOn } from '../../stats/plans'
import WearDayPicker, { dayName } from './WearDayPicker'
import FolderDialog from './FolderPicker'
import { useAnchoredPanel } from './anchoredPanel'
import { outfitDrop, outfitHint, outfitTargetAt, OutfitDragProvider, useOutfitDrag, type OutfitDragItem, type OutfitDropTarget } from './outfitDrag'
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

/** What «Mis outfits» shows: all, one of the user's folders, or the ones of an occasion or a season. */
type View =
  | { kind: 'all' }
  | { kind: 'folder'; id: string }
  | { kind: 'occasion'; value: string }
  | { kind: 'season'; value: Season }

const ALL: View = { kind: 'all' }

function sameView(view: View, other: View) {
  if (view.kind !== other.kind) return false
  if (view.kind === 'folder') return view.id === (other as typeof view).id
  if (view.kind === 'all') return true
  return view.value === (other as typeof view).value
}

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
 * is not here: it is in the history, where wearings repeat.
 *
 * One row, sliding sideways, says what is shown: all, one of the user's folders, or those of an occasion or a season
 * (these fill themselves). An outfit goes into a folder by holding it and dragging it onto one (as garments are
 * regrouped in «Varias prendas»), from the folder button on its back, or when it is saved.
 */
export default function SavedOutfits({ garments, data, onChanged, onOpen, onCreate }: SavedOutfitsProps) {
  const [view, setView] = useState<View>(ALL)
  /** The field for a new folder; with the outfit dropped on «Nueva carpeta», it goes in. */
  const [adding, setAdding] = useState<{ item?: OutfitDragItem }>()
  const [foldersOf, setFoldersOf] = useState<string>()
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  // The day «Me lo pongo» offers first, by the hour (as in Inicio): today, or tomorrow from 22:00.
  const { today, targetDay } = useDressDay()
  const folders = data.folders
  const folder = view.kind === 'folder' ? folders.find((entry) => entry.id === view.id) : undefined
  // A folder deleted (here or from a backup) leaves all on show.
  const current: View = view.kind === 'folder' && !folder ? ALL : view
  const garmentsOf = (outfit: Outfit) => outfit.garmentIds.map((id) => garments.find((garment) => garment.id === id)).filter((garment): garment is Garment => Boolean(garment))
  const kept = data.outfits
    .filter((outfit) => outfit.favorite || outfit.kind === 'manual')
    .map((outfit) => ({ outfit, seasons: outfitSeasons(garmentsOf(outfit)) }))
  // An occasion or a season is offered only where it would leave some outfits out.
  const occasions = [...new Set(kept.map(({ outfit }) => outfit.occasion))].sort((a, b) => a.localeCompare(b, 'es'))
  const seasons = SEASONS.filter((entry) => kept.some(({ seasons: its }) => its.includes(entry)) && kept.some(({ seasons: its }) => !its.includes(entry)))
  const shown = kept
    .filter(({ outfit, seasons: its }) => current.kind === 'all'
      || (current.kind === 'folder' && Boolean(outfit.folderIds?.includes(current.id)))
      || (current.kind === 'occasion' && outfit.occasion === current.value)
      || (current.kind === 'season' && its.includes(current.value)))
    .map(({ outfit }) => outfit)
    .sort((a, b) => (b.wornAt ?? b.createdAt).localeCompare(a.wornAt ?? a.createdAt))
  const wearings = (outfit: Outfit) => data.feedback.filter((event) => event.type === 'worn' && event.outfitId === outfit.id).length || (outfit.wornAt ? 1 : 0)
  const titleOf = (outfit: Outfit) => outfit.name || outfit.occasion
  const nameOf = (id: string) => folders.find((entry) => entry.id === id)?.name ?? ''

  async function run(action: () => Promise<unknown>, message: string) {
    setError('')
    setDone('')
    try {
      await action()
      await onChanged()
      return true
    } catch {
      setError(message)
      return false
    }
  }

  /** «Me lo pongo» on a day: recorded as worn on a day today or gone, planned for a coming one. */
  async function wear(outfit: Outfit, day: string) {
    await run(() => wearOn(outfit, day, today), 'No se pudo guardar esta acción en el historial local.')
    setDone(day > today ? `«${titleOf(outfit)}» planificado para ${dayName(day, today)}.` : `«${titleOf(outfit)}» apuntado ${dayName(day, today)}.`)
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

  /** An outfit dropped on a folder: added from «Todos», moved from another folder, taken out onto «Todos». */
  async function drop(item: OutfitDragItem, target: OutfitDropTarget | undefined) {
    const action = outfitDrop(item, target)
    if (!action) return
    const title = titleOf(item.outfit)
    if (action.type === 'new') {
      setAdding({ item })
      return
    }
    if (action.type === 'add') {
      if (await run(() => setInFolder(item.outfit, action.folderId, true), 'No se pudo cambiar la carpeta.')) setDone(`«${title}» está en ${nameOf(action.folderId)}.`)
    } else if (action.type === 'move') {
      if (await run(() => moveToFolder(item.outfit, action.from, action.to), 'No se pudo cambiar la carpeta.')) setDone(`«${title}» movido a ${nameOf(action.to)}.`)
    } else if (await run(() => setInFolder(item.outfit, action.from, false), 'No se pudo cambiar la carpeta.')) {
      setDone(`«${title}» ya no está en ${nameOf(action.from)}.`)
    }
  }

  async function addFolder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '')
    if (!name.trim()) return
    const item = adding?.item
    let made: OutfitFolder | undefined
    const ok = await run(async () => {
      made = await createFolder(name)
      if (item) await (item.from ? moveToFolder(item.outfit, item.from.id, made.id) : setInFolder(item.outfit, made.id, true))
    }, 'No se pudo crear la carpeta.')
    setAdding(undefined)
    if (!ok || !made) return
    if (item) setDone(`«${titleOf(item.outfit)}» está en ${made.name}.`)
    else setView({ kind: 'folder', id: made.id })
  }

  async function renameOpen(target: OutfitFolder, name: string) {
    if (!name.trim() || name.trim() === target.name) return
    await run(() => renameFolder(target, name), 'No se pudo cambiar el nombre de la carpeta.')
  }

  async function removeFolder(target: OutfitFolder) {
    if (!await askConfirm(`¿Borrar la carpeta «${target.name}»? Sus outfits no se borran.`, 'Borrar carpeta')) return
    await run(() => deleteFolder(target), 'No se pudo borrar la carpeta.')
    setView(ALL)
  }

  const showing = foldersOf ? kept.find(({ outfit }) => outfit.id === foldersOf)?.outfit : undefined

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

  const chip = (entry: View, label: ReactNode, count: number | undefined, drop: Record<string, string>, extra = '') => (
    <ViewChip key={entry.kind === 'folder' ? entry.id : entry.kind === 'all' ? 'all' : `${entry.kind}-${entry.value}`} selected={sameView(current, entry)} className={extra} drop={drop} onSelect={() => setView(entry)}>
      {label}{count !== undefined && <span className="chip-count">{count}</span>}
    </ViewChip>
  )

  return (
    <OutfitDragProvider
      targetAt={outfitTargetAt}
      onDrop={(item, target) => void drop(item, target)}
      hint={outfitHint}
      hold="always"
      // The card under the finger was starting to turn: it lets go, so the drag is not also a turn.
      onStart={(element, { pointerId }) => { if (typeof PointerEvent === 'function') element.querySelector('.flip-card')?.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true })) }}
      ghostClassName="lifted"
      ghost={(item) => (
        <span className="outfit-drag-art">
          {item.garments.slice(0, 4).map((garment) => <GarmentThumbnail key={garment.id} garment={garment} alt="" />)}
        </span>
      )}
    >
      <section className="saved-outfits" aria-label="Mis outfits">
        <div className="saved-filters-bar">
          <div className="choice-row saved-filters" role="group" aria-label="Mostrar">
            {chip(ALL, 'Todos', kept.length, { 'data-drop-all': '' })}
            {folders.map((entry) => chip({ kind: 'folder', id: entry.id }, entry.name, kept.filter(({ outfit }) => outfit.folderIds?.includes(entry.id)).length, { 'data-drop-folder': entry.id, 'data-drop-name': entry.name }))}
            {(occasions.length > 1 || seasons.length > 0) && <span className="saved-filters-sep" aria-hidden="true" />}
            {occasions.length > 1 && occasions.map((value) => chip({ kind: 'occasion', value }, value, undefined, { 'data-drop-auto': '' }, 'auto-chip'))}
            {seasons.map((value) => chip({ kind: 'season', value }, value, undefined, { 'data-drop-auto': '' }, 'auto-chip'))}
          </div>
          {folder && <FolderMenu key={folder.id} folder={folder} onRename={(name) => renameOpen(folder, name)} onDelete={() => void removeFolder(folder)} />}
          <NewFolderButton onClick={() => setAdding(adding ? undefined : {})} pressed={Boolean(adding)} />
        </div>
        {adding && (
          <form className="folder-name-form" onSubmit={(event) => void addFolder(event)}>
            <input name="name" aria-label="Nombre de la carpeta" placeholder={adding.item ? `Carpeta para «${titleOf(adding.item.outfit)}»` : 'Nombre: «Trabajo», «Bodas»…'} maxLength={FOLDER_NAME_LENGTH} autoFocus required />
            <button type="submit" className="button button-dark">Crear</button>
            <button type="button" className="icon-button" aria-label="Cancelar" onClick={() => setAdding(undefined)}><HugeiconsIcon icon={Cancel01Icon} size={15} /></button>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {done && !error && <p className="outfit-notice" role="status">{done}</p>}
        <div className="saved-grid">
          {shown.map((outfit) => {
            const outfitGarments = garmentsOf(outfit)
            const count = wearings(outfit)
            const title = titleOf(outfit)
            const missing = outfit.garmentIds.length - outfitGarments.length
            const wornToday = Boolean(outfit.wornAt) && localDay(new Date(outfit.wornAt!)) === today
            return (
              <DraggableCard key={outfit.id} item={{ outfit, garments: outfitGarments, ...(folder ? { from: { id: folder.id, name: folder.name } } : {}) }}
                card={(
                  // React Bits' FlipCard is the card itself: the collage in front; touched (or dragged sideways) it turns to
                  // show its garments, with «Cambiar», «Carpetas» and «Eliminar» as icons under them. Held still, it is
                  // picked up instead, to drop on a folder.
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
                          <button type="button" className="icon-button saved-folders" {...keepPress} onClick={(event) => { event.stopPropagation(); setFoldersOf(outfit.id) }} aria-label={`Carpetas de ${title}`} title="Carpetas" {...(outfit.folderIds?.length ? { 'data-inside': '' } : {})}>
                            <HugeiconsIcon icon={Folder01Icon} size={17} />
                          </button>
                          <button type="button" className="icon-button saved-remove" {...keepPress} onClick={(event) => { event.stopPropagation(); void remove(outfit) }} aria-label={`Eliminar ${title}`} title="Eliminar">
                            <HugeiconsIcon icon={Delete02Icon} size={17} />
                          </button>
                        </div>
                      </div>
                    )}
                  />
                )}
              >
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
              </DraggableCard>
            )
          })}
        </div>
        {!shown.length && (
          <p className="batch-none">
            {current.kind === 'folder'
              ? 'Esta carpeta está vacía: en «Todos», mantén pulsado un outfit y arrástralo aquí, o elígela al guardarlo.'
              : 'Ningún outfit así todavía.'}
          </p>
        )}
        {shown.length > 0 && <p className="saved-drag-hint">Mantén pulsado un outfit y arrástralo a una carpeta.</p>}
        <FolderTray folders={folders} />
        {showing && (
          <FolderDialog
            title={titleOf(showing)}
            folders={folders}
            inside={showing.folderIds ?? []}
            onToggle={async (target, inside) => { await run(() => setInFolder(showing, target.id, inside), 'No se pudo cambiar la carpeta.') }}
            onCreate={async (name) => { await run(async () => setInFolder(showing, (await createFolder(name)).id, true), 'No se pudo crear la carpeta.') }}
            onClose={() => setFoldersOf(undefined)}
          />
        )}
      </section>
    </OutfitDragProvider>
  )
}

/** A chip of the row; a folder's, «Todos» and «Nueva carpeta» also take an outfit dropped on them. */
function ViewChip({ selected, className, drop, onSelect, children }: { selected: boolean; className: string; drop: Record<string, string>; onSelect: () => void; children: ReactNode }) {
  const { dragging } = useOutfitDrag()
  const self = useRef<HTMLButtonElement>(null)
  const target = dragging?.over
  const over = (target?.kind === 'folder' && drop['data-drop-folder'] === target.id) || (target?.kind === 'all' && 'data-drop-all' in drop)
  // The chosen one in sight, also when it is far along the row.
  useEffect(() => {
    if (selected) self.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [selected])
  return (
    <button ref={self} type="button" className={`choice-chip ${className} ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={onSelect} {...drop} {...(over ? { 'data-drop-over': '' } : {})}>
      {children}
    </button>
  )
}

function NewFolderButton({ onClick, pressed }: { onClick: () => void; pressed: boolean }) {
  const { dragging } = useOutfitDrag()
  return (
    <button type="button" className="folder-add" aria-label="Nueva carpeta" title="Nueva carpeta" aria-expanded={pressed} onClick={onClick} data-drop-new-folder="" {...(dragging?.over?.kind === 'new' ? { 'data-drop-over': '' } : {})}>
      <HugeiconsIcon icon={FolderAddIcon} size={17} />
    </button>
  )
}

/** The open folder's «⋯»: rename it, or delete it (its outfits stay). */
function FolderMenu({ folder, onRename, onDelete }: { folder: OutfitFolder; onRename: (name: string) => Promise<void>; onDelete: () => void }) {
  const [open, setOpen] = useState(false)
  const [renaming, setRenaming] = useState(false)
  const close = useCallback(() => { setOpen(false); setRenaming(false) }, [])
  const { root, panelProps } = useAnchoredPanel(open, close, 'end', 'below')
  return (
    <div className="wear-day folder-menu" ref={root}>
      <button type="button" className="folder-menu-button" aria-label={`Opciones de ${folder.name}`} title="Opciones de la carpeta" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        <HugeiconsIcon icon={MoreHorizontalIcon} size={17} />
      </button>
      {open && (
        <div className="wear-day-panel folder-menu-panel" {...panelProps} role="dialog" aria-label={`Carpeta ${folder.name}`}>
          {renaming ? (
            <form
              className="folder-rename"
              onSubmit={(event) => {
                event.preventDefault()
                const name = String(new FormData(event.currentTarget).get('name') ?? '')
                void onRename(name).then(close)
              }}
            >
              <input name="name" aria-label="Nuevo nombre de la carpeta" defaultValue={folder.name} maxLength={FOLDER_NAME_LENGTH} required autoFocus onFocus={(event) => event.currentTarget.select()} />
              <button type="submit" className="button button-dark">Guardar</button>
            </form>
          ) : (
            <>
              <button type="button" className="folder-menu-item" onClick={() => setRenaming(true)}><HugeiconsIcon icon={PencilEdit02Icon} size={15} />Renombrar</button>
              <button type="button" className="folder-menu-item danger" onClick={() => { close(); onDelete() }}><HugeiconsIcon icon={Delete02Icon} size={15} />Borrar carpeta</button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/** A card that can be held and dragged onto a folder; the card goes pale while it is moved. */
function DraggableCard({ item, card, children }: { item: OutfitDragItem; card: ReactNode; children: ReactNode }) {
  const { dragging, handle } = useOutfitDrag()
  return (
    <article className="saved-card" {...(dragging?.item.outfit.id === item.outfit.id ? { 'data-drag-source': '' } : {})}>
      <div className="saved-drag" {...handle(item)}>{card}</div>
      {children}
    </article>
  )
}

/**
 * While an outfit is dragged, the folders come up from the bottom of the screen, as the row may be out of sight:
 * each one, a new one, and, from an open folder, taking it out of there.
 */
function FolderTray({ folders }: { folders: OutfitFolder[] }) {
  const { dragging } = useOutfitDrag()
  if (!dragging) return null
  const { from } = dragging.item
  const over = dragging.over
  const isOver = (target: OutfitDropTarget) => over?.kind === target.kind && (target.kind !== 'folder' || (over.kind === 'folder' && over.id === target.id))
  return (
    <div className="folder-tray" aria-hidden="true">
      <p>Suelta en una carpeta</p>
      <div className="folder-tray-zones">
        {folders.filter((entry) => entry.id !== from?.id).map((entry) => (
          <span key={entry.id} className="folder-tray-zone" data-drop-folder={entry.id} data-drop-name={entry.name} {...(isOver({ kind: 'folder', id: entry.id, name: entry.name }) ? { 'data-drop-over': '' } : {})}>
            <HugeiconsIcon icon={Folder01Icon} size={16} />{entry.name}
          </span>
        ))}
        <span className="folder-tray-zone new" data-drop-new-folder="" {...(isOver({ kind: 'new' }) ? { 'data-drop-over': '' } : {})}>
          <HugeiconsIcon icon={FolderAddIcon} size={16} />Nueva carpeta
        </span>
        {from && (
          <span className="folder-tray-zone out" data-drop-all="" {...(isOver({ kind: 'all' }) ? { 'data-drop-over': '' } : {})}>
            Sacar de {from.name}
          </span>
        )}
      </div>
    </div>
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
