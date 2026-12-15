import { useRef, useState, type ReactNode } from 'react'
import { isDemo } from '../demo/demoMode'
import type { DriveRestore } from '../cloud/driveSync'
import type { DriveSync } from '../cloud/useDriveSync'
import { backupReminderOn, backupReminderSnoozedUntil, isStorageFull, lastFileBackup, recordFileBackup, setBackupReminderOn, shouldRemindBackup, snoozeBackupReminder, STORAGE_FULL_MESSAGE } from '../db/storageHealth'
import { garmentRepository } from '../db/garmentRepository'
import type { ImportMode, WardrobeBackup } from '../db/wardrobeBackup'
import type { PreviousCutout } from '../ai/recutWardrobe'
import type { Garment } from '../types/domain'
import { askConfirm } from './confirmDialog'

/** What WardrobeData offers, each piece placed where it goes (Armario shows only the notices; Ajustes, all). */
export interface DataParts {
  /** «Exportar copia» and «Importar copia». */
  backup: ReactNode
  /** Google Drive: save, restore and the automatic copy; or that it is not set up here. */
  drive: ReactNode
  /** Better cutouts and the training data export. */
  tools: ReactNode
  /** What is going on and what needs an answer: the copy reminder, Drive's state, a copy read to import, messages. */
  notices: ReactNode
  /** Opens the file chooser of «Importar copia» (also for the empty wardrobe). */
  chooseBackup?: () => void
  /** Downloads a copy now. */
  exportBackup?: () => void
  busy: string
  /** The latest copy, to a file or to Drive. */
  lastBackupAt?: string
  /** The wardrobe is worth a copy and has changed since the last one (or has none). */
  outdated: boolean
  /** Whether the copy reminder is shown, and its switch. */
  reminder: { on: boolean; set: (on: boolean) => void }
}

interface WardrobeDataProps {
  garments: Garment[]
  /** Called after an import so the wardrobe is read again. */
  onImported: () => Promise<unknown>
  drive: DriveSync
  children: (parts: DataParts) => ReactNode
}

function download(file: Blob, name: string) {
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 0)
}

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`
}

const today = () => new Date().toISOString().slice(0, 10)
const time = (iso: string) => new Intl.DateTimeFormat('es', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(iso))

/**
 * Copies of the whole wardrobe (to a file or to the user's Google Drive, and back), better cutouts and the training
 * data export. Mounted once where they are used, so the file chooser and work under way are not lost.
 */
export default function WardrobeData({ garments, onImported, drive, children }: WardrobeDataProps) {
  const fileInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState('')
  const [message, setMessage] = useState('')
  const [pending, setPending] = useState<{ backup: WardrobeBackup; name: string; remote?: DriveRestore['remote'] }>()
  const [backupNoticeHidden, setBackupNoticeHidden] = useState(false)
  const [recutUndo, setRecutUndo] = useState<PreviousCutout[]>()
  const [reminderOn, setReminderOn] = useState(backupReminderOn)
  async function exportBackup() {
    setBusy('Preparando la copia…')
    setMessage('')
    try {
      // Loaded on demand: the ZIP code is only needed for these actions.
      const { createWardrobeBackup } = await import('../db/wardrobeBackup')
      download(await createWardrobeBackup(), `molt-armario-${today()}.zip`)
      recordFileBackup()
      setBackupNoticeHidden(true)
      setMessage(`Copia descargada con ${plural(garments.length, 'prenda', 'prendas')}, sus fotos, outfits y preferencias. Contiene tus fotos: guárdala en un sitio seguro.`)
    } catch (error) {
      console.error('No se pudo exportar el armario:', error)
      setMessage('No se pudo generar la copia. Comprueba el espacio disponible e inténtalo de nuevo.')
    } finally {
      setBusy('')
    }
  }

  async function chooseBackup(file: File | undefined) {
    if (fileInput.current) fileInput.current.value = ''
    if (!file) return
    setBusy('Leyendo la copia…')
    setMessage('')
    try {
      const { readWardrobeBackup } = await import('../db/wardrobeBackup')
      setPending({ backup: await readWardrobeBackup(file), name: file.name })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo leer la copia.')
    } finally {
      setBusy('')
    }
  }

  async function readFromDrive() {
    setBusy('Descargando de Google Drive…')
    setMessage('')
    try {
      const { backup, remote } = await drive.read()
      setPending({ backup, name: 'Google Drive', remote })
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'No se pudo leer la copia de Google Drive.')
    } finally {
      setBusy('')
    }
  }

  async function overwriteDrive() {
    if (await askConfirm('¿Sobrescribir la copia de Google Drive con este armario? Los cambios hechos desde el otro dispositivo se perderán (Drive guarda versiones anteriores durante un tiempo).', 'Sobrescribir')) {
      void drive.save({ interactive: true, overwrite: true })
    }
  }

  async function importBackup(mode: ImportMode) {
    if (!pending) return
    if (mode === 'replace' && garments.length > 0
      && !await askConfirm(`¿Reemplazar tu armario? Se borrarán tus ${plural(garments.length, 'prenda', 'prendas')} actuales, sus outfits y preferencias, y se cargará la copia. No se puede deshacer.`, 'Reemplazar')) {
      return
    }
    setBusy('Importando…')
    try {
      const { importWardrobeBackup } = await import('../db/wardrobeBackup')
      const summary = await importWardrobeBackup(pending.backup, mode)
      if (pending.remote) drive.markRestored(pending.remote)
      setPending(undefined)
      await onImported()
      const parts = [
        `${plural(summary.added, 'prenda añadida', 'prendas añadidas')}`,
        ...(summary.updated ? [`${plural(summary.updated, 'actualizada', 'actualizadas')}`] : []),
        ...(summary.unchanged ? [`${plural(summary.unchanged, 'ya estaba', 'ya estaban')}`] : []),
        `${plural(summary.outfits, 'outfit', 'outfits')}`
      ]
      setMessage(`Copia importada: ${parts.join(', ')}.${summary.recoded ? ` ${plural(summary.recoded, 'prenda ha recibido', 'prendas han recibido')} un código nuevo porque el suyo ya estaba en uso.` : ''}`)
    } catch (error) {
      console.error('No se pudo importar la copia:', error)
      setMessage(isStorageFull(error) ? STORAGE_FULL_MESSAGE : 'No se pudo importar la copia; tu armario no ha cambiado.')
    } finally {
      setBusy('')
    }
  }

  /** «Mejorar los recortes»: the stored garments cut out again the app's way; only those that change are saved. */
  async function improveCutouts() {
    const withCutout = garments.filter((garment) => garment.hasCutout).length
    if (!await askConfirm(`Se volverá a quitar el fondo de ${plural(withCutout, 'prenda', 'prendas')} (unos ${Math.max(1, Math.round(withCutout * 5 / 60))} min, en este dispositivo): restos de colcha o suelo y, en fotos de tienda, la persona que lleva la prenda. Solo se cambian las que mejoran y podrás deshacerlo.`, 'Mejorar')) return
    setBusy('Mejorando recortes…')
    setMessage('')
    setRecutUndo(undefined)
    try {
      const { recutWardrobe } = await import('../ai/recutWardrobe')
      const result = await recutWardrobe(garments, (done, total) => setBusy(`Mejorando recortes… ${done}/${total}`))
      await onImported()
      setRecutUndo(result.changed.length ? result.changed : undefined)
      setMessage(result.changed.length
        ? `Recortes mejorados en ${plural(result.changed.length, 'prenda', 'prendas')} de ${result.checked}; las demás se quedan como estaban.${result.failed ? ` ${plural(result.failed, 'no se pudo', 'no se pudieron')} procesar.` : ''}`
        : `Ningún recorte ha cambiado: los de tus ${plural(result.checked, 'prenda', 'prendas')} ya eran los mejores que Molt sabe hacer.${result.failed ? ` ${plural(result.failed, 'no se pudo', 'no se pudieron')} procesar.` : ''}`)
    } catch (error) {
      console.error('No se pudieron mejorar los recortes:', error)
      setMessage(isStorageFull(error) ? STORAGE_FULL_MESSAGE : 'No se pudieron mejorar los recortes. Comprueba la conexión si es la primera vez (se descargan los modelos) y el espacio del dispositivo.')
    } finally {
      setBusy('')
    }
  }

  async function undoImproveCutouts() {
    if (!recutUndo) return
    setBusy('Deshaciendo…')
    try {
      const { undoRecut } = await import('../ai/recutWardrobe')
      await undoRecut(recutUndo)
      await onImported()
      setRecutUndo(undefined)
      setMessage(`Recortes devueltos a como estaban en ${plural(recutUndo.length, 'prenda', 'prendas')}.`)
    } catch (error) {
      console.error('No se pudieron deshacer los recortes:', error)
      setMessage('No se pudieron deshacer los recortes.')
    } finally {
      setBusy('')
    }
  }

  async function exportTrainingData() {
    setBusy('Preparando exportación…')
    setMessage('')
    try {
      const { createTrainingExport } = await import('../ml/datasetExport')
      download(await createTrainingExport(garments, garmentRepository.photos), `molt-dataset-${today()}.zip`)
      setMessage(`Exportadas ${plural(garments.length, 'prenda', 'prendas')} con sus fotos y etiquetas. El archivo se genera en este dispositivo; no incluye nombres, marcas, tallas ni notas.`)
    } catch (error) {
      console.error('No se pudo exportar el dataset:', error)
      setMessage('No se pudo generar la exportación. Comprueba el espacio disponible e inténtalo de nuevo.')
    } finally {
      setBusy('')
    }
  }

  const exportedAt = pending && new Intl.DateTimeFormat('es', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(pending.backup.exportedAt))

  const fileChooser = (
    <input
      ref={fileInput}
      className="visually-hidden"
      type="file"
      accept=".zip,application/zip"
      aria-label="Seleccionar copia del armario"
      tabIndex={-1}
      onChange={(event) => void chooseBackup(event.target.files?.[0])}
    />
  )

  const backupItems = (
    <div className="data-menu-items data-list">
      <button type="button" onClick={() => void exportBackup()} disabled={Boolean(busy) || garments.length === 0}>
        Exportar copia del armario
        <small>Prendas, fotos, outfits y preferencias en un ZIP que se guarda en tu dispositivo</small>
      </button>
      <button type="button" onClick={() => fileInput.current?.click()} disabled={Boolean(busy)}>
        Importar copia
        <small>Desde un ZIP exportado por Molt: eliges combinarla con tu armario o reemplazarlo</small>
      </button>
    </div>
  )

  const driveItems = drive.configured ? (
    <div className="data-menu-items data-list">
      <button type="button" onClick={() => void drive.save({ interactive: true })} disabled={Boolean(busy) || drive.status.kind === 'saving'}>
        Guardar en Google Drive
        <small>{drive.settings.lastSavedAt ? `Última copia desde aquí: ${time(drive.settings.lastSavedAt)}` : 'Sube prendas y fotos a una carpeta privada de Molt en tu Drive'}</small>
      </button>
      <button type="button" onClick={() => void readFromDrive()} disabled={Boolean(busy) || drive.status.kind === 'saving'}>
        Restaurar desde Google Drive
        <small>Descarga la copia y eliges combinar o reemplazar</small>
      </button>
      <label className="data-menu-toggle">
        <input type="checkbox" checked={drive.settings.autoSave} onChange={(event) => void drive.setAutoSave(event.target.checked)} />
        <span>Guardar automáticamente<small>Sube la copia a tu Drive unos segundos después de cada cambio, mientras la sesión de Google siga activa</small></span>
      </label>
    </div>
  ) : (
    <p className="settings-group-note">Google Drive no está configurado en esta instalación.</p>
  )

  const toolItems = (
    <div className="data-menu-items data-list">
      <button type="button" onClick={() => void improveCutouts()} disabled={Boolean(busy) || !garments.some((garment) => garment.hasCutout)}>
        Mejorar los recortes
        <small>Quita restos de colcha o suelo y la persona de las fotos de tienda; se puede deshacer</small>
      </button>
      <button type="button" onClick={() => void exportTrainingData()} disabled={Boolean(busy) || garments.length === 0}>
        Exportar datos de entrenamiento
        <small>Un ZIP en tu dispositivo con fotos y etiquetas, sin nombres, marcas ni notas; no se envía</small>
      </button>
    </div>
  )

  const backups = [lastFileBackup(), drive.settings.lastSavedAt].filter((date): date is string => Boolean(date)).sort()
  const lastBackupAt = backups.at(-1)
  const outdated = shouldRemindBackup({ garments, lastBackupAt, snoozedUntil: undefined, now: new Date() })
  const remindBackup = reminderOn && !backupNoticeHidden && !pending && !busy
    && shouldRemindBackup({ garments, lastBackupAt, snoozedUntil: backupReminderSnoozedUntil(), now: new Date() })

  const status = drive.status
  const notices = (
    <>
      {fileChooser}
      {busy && <p className="data-busy" role="status">{busy}</p>}
      {remindBackup && (
        <section className="import-panel" aria-label="Recordatorio de copia">
          <p>
            {lastBackupAt
              ? `Tu armario ha cambiado desde la última copia (${time(lastBackupAt)}).`
              : `Tus ${garments.length} prendas solo están en este navegador. Si se borran sus datos, se pierden: guarda una copia.`}
          </p>
          <div className="import-panel-actions">
            <button className="button button-dark" type="button" onClick={() => void exportBackup()}>Hacer copia ahora</button>
            <button className="button button-outline" type="button" onClick={() => { snoozeBackupReminder(); setBackupNoticeHidden(true) }}>Más tarde</button>
          </div>
        </section>
      )}
      {drive.configured && status.kind !== 'idle' && (
        <div className={`drive-status ${status.kind === 'error' ? 'drive-status-error' : ''}`} role="status">
          {status.kind === 'saving' && <p>Guardando en Google Drive… {Math.round(status.progress * 100)} %</p>}
          {status.kind === 'saved' && <p>Copia guardada en Google Drive ({time(status.at)}).</p>}
          {status.kind === 'pending' && <p>Hay cambios sin guardar en Google Drive; se guardarán en unos segundos.</p>}
          {status.kind === 'error' && (
            <>
              <p>{status.message}</p>
              <div className="import-panel-actions">
                {status.reason === 'sign-in' && <button className="button button-dark" type="button" onClick={() => void drive.save({ interactive: true })}>Conectar y guardar</button>}
                {status.reason === 'conflict' && (
                  <>
                    <button className="button button-dark" type="button" onClick={() => void readFromDrive()}>Restaurar y combinar</button>
                    <button className="button button-outline" type="button" onClick={overwriteDrive}>Sobrescribir Drive</button>
                  </>
                )}
                {status.reason === 'other' && <button className="button button-outline" type="button" onClick={() => void drive.save({ interactive: true })}>Reintentar</button>}
              </div>
            </>
          )}
        </div>
      )}
      {pending && (
        <section className="import-panel" aria-label="Importar copia">
          <p>
            <strong>{pending.name}</strong>: copia del {exportedAt} con {plural(pending.backup.garments.length, 'prenda', 'prendas')} y {plural(pending.backup.outfits.length, 'outfit', 'outfits')}.
          </p>
          {garments.length > 0 && (
            <p className="import-panel-hint">
              Combinar añade lo que no tienes y, si una prenda está en los dos sitios, se queda con la versión más reciente. Reemplazar deja tu armario exactamente como la copia.
            </p>
          )}
          <div className="import-panel-actions">
            {garments.length > 0 ? (
              <>
                <button className="button button-dark" type="button" onClick={() => void importBackup('merge')} disabled={Boolean(busy)}>Combinar con mi armario</button>
                <button className="button button-outline" type="button" onClick={() => void importBackup('replace')} disabled={Boolean(busy)}>Reemplazar mi armario</button>
              </>
            ) : (
              <button className="button button-dark" type="button" onClick={() => void importBackup('replace')} disabled={Boolean(busy)}>Importar</button>
            )}
            <button className="button button-outline" type="button" onClick={() => setPending(undefined)} disabled={Boolean(busy)}>Cancelar</button>
          </div>
        </section>
      )}
      {message && <p className="export-note" role="status">{message}</p>}
      {recutUndo && !busy && (
        <div className="import-panel-actions">
          <button className="button button-outline" type="button" onClick={() => void undoImproveCutouts()}>Deshacer los recortes</button>
        </div>
      )}
    </>
  )

  const reminder = { on: reminderOn, set: (on: boolean) => { setBackupReminderOn(on); setReminderOn(on) } }
  // In the example there is nothing to keep: no copies, no Drive, no imports into data that is deleted on leaving.
  if (isDemo()) return children({ backup: null, drive: null, tools: null, notices: null, busy: '', outdated: false, reminder })
  return children({
    backup: backupItems,
    drive: driveItems,
    tools: toolItems,
    notices,
    chooseBackup: busy ? undefined : () => fileInput.current?.click(),
    exportBackup: busy ? undefined : () => void exportBackup(),
    busy,
    lastBackupAt,
    outdated,
    reminder
  })
}