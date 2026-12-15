import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useBackLayer } from '../../app/backNavigation'
import { Cancel01Icon, DiceIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { outfitName } from '../../outfits/outfitNames'
import { createFolder } from '../../outfits/outfitFolders'
import type { Garment, OutfitFolder } from '../../types/domain'
import OutfitCollage from './OutfitCollage'
import { FolderChecklist } from './FolderPicker'

interface SaveOutfitDialogProps {
  garments: Garment[]
  /** The plan and the weather, which the proposed names come from. */
  context: { occasion: string; temperatureCelsius?: number; weatherConditions?: string[] }
  /** The name already shown for this outfit (an idea in the wizard), proposed first. */
  initialName?: string
  /** The user's folders, to save it into some at once. */
  folders?: OutfitFolder[]
  /** The folders it is already in (when changing a saved one). */
  initialFolderIds?: string[]
  onSave: (name: string, folderIds: string[]) => Promise<void>
  onClose: () => void
}

/**
 * Saving an outfit: the collage it will have in «Mis outfits», and a name to find it again. One is proposed from its
 * colour, plan and season («Cena en negro»), and «Otro nombre» gives another. Under the name, the folders to put it
 * in, and a field to make one.
 */
export default function SaveOutfitDialog({ garments, context, initialName, folders = [], initialFolderIds = [], onSave, onClose }: SaveOutfitDialogProps) {
  useBackLayer(true, onClose)
  const [variant, setVariant] = useState(0)
  const [name, setName] = useState(() => initialName ?? outfitName(garments, context))
  const [saving, setSaving] = useState(false)
  // Folders made here are shown at once, before the list of the screen behind is loaded again.
  const [made, setMade] = useState<OutfitFolder[]>([])
  const [folderIds, setFolderIds] = useState<string[]>(initialFolderIds)
  const [folderError, setFolderError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const allFolders = [...folders, ...made.filter((folder) => !folders.some((entry) => entry.id === folder.id))]

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    input.current?.focus()
    input.current?.select()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [onClose])

  function another() {
    let next = variant + 1
    // Never «another» name that is the one already there.
    while (next < variant + 12 && outfitName(garments, context, next) === name) next += 1
    setVariant(next)
    setName(outfitName(garments, context, next))
    input.current?.focus()
  }

  async function makeFolder(folderName: string) {
    setFolderError('')
    try {
      const folder = await createFolder(folderName)
      setMade((list) => [...list, folder])
      setFolderIds((ids) => ids.includes(folder.id) ? ids : [...ids, folder.id])
    } catch {
      setFolderError('No se pudo crear la carpeta.')
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    setSaving(true)
    try {
      // Only folders that still exist (one could be deleted meanwhile in another tab).
      await onSave(name.trim(), folderIds.filter((id) => allFolders.some((folder) => folder.id === id)))
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="panel-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="picker save-outfit" role="dialog" aria-modal="true" aria-labelledby="save-outfit-title" onSubmit={(event) => void submit(event)}>
        <header className="picker-header">
          <h2 id="save-outfit-title">Guardar outfit</h2>
          <button className="close-button" type="button" onClick={onClose} aria-label="Cerrar"><HugeiconsIcon icon={Cancel01Icon} size={16} /></button>
        </header>
        <div className="save-outfit-body">
          <OutfitCollage garments={garments} className="save-outfit-collage" />
          <div className="save-outfit-fields">
            <label className="form-field" htmlFor="save-outfit-name">Nombre</label>
            <div className="save-outfit-name">
              <input id="save-outfit-name" ref={input} value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder={context.occasion} />
              <button type="button" className="icon-button" onClick={another} aria-label="Otro nombre" title="Otro nombre"><HugeiconsIcon icon={DiceIcon} size={17} /></button>
            </div>
            <p className="picker-note">Lo tendrás en «Mis outfits» con este collage, para ponértelo otro día o cambiarlo.</p>
            <fieldset className="save-outfit-folders">
              <legend className="form-field">Carpetas <span className="field-optional">(opcional)</span></legend>
              <FolderChecklist
                folders={allFolders}
                checked={folderIds}
                onToggle={(folder, inside) => setFolderIds((ids) => inside ? [...ids, folder.id] : ids.filter((id) => id !== folder.id))}
                onCreate={makeFolder}
              />
              {folderError && <p className="form-error" role="alert">{folderError}</p>}
            </fieldset>
          </div>
        </div>
        <footer className="save-outfit-actions">
          <button type="button" className="button button-outline" onClick={onClose}>Cancelar</button>
          <button type="submit" className="button button-dark" disabled={saving}>{saving ? 'Guardando…' : 'Guardar en Mis outfits'}</button>
        </footer>
      </form>
    </div>
  )
}
