import { useEffect, useRef, useState } from 'react'
import { Cancel01Icon, FolderAddIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { useBackLayer } from '../../app/backNavigation'
import { FOLDER_NAME_LENGTH } from '../../outfits/outfitFolders'
import type { OutfitFolder } from '../../types/domain'

interface FolderChecklistProps {
  folders: OutfitFolder[]
  /** The folders ticked. */
  checked: string[]
  onToggle: (folder: OutfitFolder, inside: boolean) => void | Promise<void>
  /** Makes a folder, ticked. */
  onCreate: (name: string) => Promise<void>
}

/**
 * The folders with a box each, and a field to make a new one: in the card's «Carpetas» dialog and when saving an
 * outfit from the studio.
 */
export function FolderChecklist({ folders, checked, onToggle, onCreate }: FolderChecklistProps) {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)

  async function act(action: () => void | Promise<void>) {
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="folder-checklist">
      {folders.length > 0 && (
        <ul className="folder-panel-list">
          {folders.map((folder) => (
            <li key={folder.id}>
              <label>
                <input
                  type="checkbox"
                  checked={checked.includes(folder.id)}
                  disabled={busy}
                  onChange={(event) => { const inside = event.target.checked; void act(() => onToggle(folder, inside)) }}
                />
                <span>{folder.name}</span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {/* Not a form: it may be inside the save dialog's own. */}
      <div className="folder-new" role="group" aria-label="Nueva carpeta">
        <HugeiconsIcon icon={FolderAddIcon} size={17} aria-hidden="true" />
        <input
          value={name}
          maxLength={FOLDER_NAME_LENGTH}
          placeholder={folders.length ? 'Nueva carpeta' : 'Nueva carpeta: «Trabajo», «Bodas»…'}
          aria-label="Nombre de la nueva carpeta"
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return
            event.preventDefault()
            if (name.trim()) void act(async () => { await onCreate(name); setName('') })
          }}
        />
        <button type="button" className="button button-outline" disabled={busy || !name.trim()} onClick={() => void act(async () => { await onCreate(name); setName('') })}>Crear</button>
      </div>
    </div>
  )
}

interface FolderDialogProps {
  /** The outfit's name. */
  title: string
  folders: OutfitFolder[]
  inside: string[]
  onToggle: (folder: OutfitFolder, inside: boolean) => Promise<void>
  /** Makes a folder and puts the outfit in it. */
  onCreate: (name: string) => Promise<void>
  onClose: () => void
}

/**
 * An outfit's folders, from the back of its card: a box per folder and a field to make a new one with the outfit in
 * it. A dialog of its own, not a panel by the button: inside the turning card it would be cut off.
 */
export default function FolderDialog({ title, folders, inside, onToggle, onCreate, onClose }: FolderDialogProps) {
  useBackLayer(true, onClose)
  const close = useRef(onClose)
  close.current = onClose
  const box = useRef<HTMLElement>(null)
  // Once: the focus goes in, Escape closes, and on closing the focus goes back where it was.
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    box.current?.querySelector<HTMLElement>('input, button:not(.close-button)')?.focus()
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close.current() }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [])

  return (
    <div className="panel-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section ref={box} className="picker folder-dialog" role="dialog" aria-modal="true" aria-label={`Carpetas de ${title}`}>
        <header className="picker-header">
          <h2>Carpetas</h2>
          <button className="close-button" type="button" onClick={onClose} aria-label="Cerrar"><HugeiconsIcon icon={Cancel01Icon} size={16} /></button>
        </header>
        <p className="picker-note">«{title}» puede estar en varias. También puedes mantenerlo pulsado y arrastrarlo a una carpeta.</p>
        <FolderChecklist folders={folders} checked={inside} onToggle={onToggle} onCreate={onCreate} />
        <footer className="save-outfit-actions">
          <button type="button" className="button button-dark" onClick={onClose}>Hecho</button>
        </footer>
      </section>
    </div>
  )
}
