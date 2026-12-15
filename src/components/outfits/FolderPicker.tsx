import { useCallback, useId, useState } from 'react'
import { Folder01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { FOLDER_NAME_LENGTH } from '../../outfits/outfitFolders'
import type { OutfitFolder } from '../../types/domain'
import { useAnchoredPanel } from './anchoredPanel'

interface FolderPickerProps {
  /** The outfit's name, for the button's label. */
  title: string
  folders: OutfitFolder[]
  /** The folders the outfit is in. */
  inside: string[]
  onToggle: (folder: OutfitFolder, inside: boolean) => Promise<void>
  /** Makes a folder and puts the outfit in it. */
  onCreate: (name: string) => Promise<void>
}

/** An outfit's folders: a small button by «Me lo pongo» opens them with a box each, and a field to make a new one. */
export default function FolderPicker({ title, folders, inside, onToggle, onCreate }: FolderPickerProps) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const id = useId()
  const { root, panelProps } = useAnchoredPanel(open, useCallback(() => setOpen(false), []), 'end')

  async function act(action: () => Promise<void>) {
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="wear-day" ref={root}>
      <button
        type="button"
        className="saved-folder-button"
        aria-label={`Carpetas de ${title}`}
        title={inside.length ? `En ${inside.length === 1 ? '1 carpeta' : `${inside.length} carpetas`}` : 'Guardar en una carpeta'}
        aria-expanded={open}
        aria-controls={id}
        aria-haspopup="dialog"
        data-inside={inside.length > 0 || undefined}
        onClick={() => setOpen(!open)}
      >
        <HugeiconsIcon icon={Folder01Icon} size={16} />
      </button>
      {open && (
        <div className="wear-day-panel folder-panel" id={id} {...panelProps} role="dialog" aria-label={`Carpetas de ${title}`}>
          <p className="wear-day-title">Carpetas</p>
          {folders.length > 0 ? (
            <ul className="folder-panel-list">
              {folders.map((folder) => (
                <li key={folder.id}>
                  <label>
                    <input
                      type="checkbox"
                      checked={inside.includes(folder.id)}
                      disabled={busy}
                      onChange={(event) => { const checked = event.target.checked; void act(() => onToggle(folder, checked)) }}
                    />
                    <span>{folder.name}</span>
                  </label>
                </li>
              ))}
            </ul>
          ) : <p className="wear-day-note">Aún no tienes carpetas: crea una para ordenar tus outfits («Trabajo», «Bodas»…).</p>}
          <form
            className="wear-day-other"
            onSubmit={(event) => {
              event.preventDefault()
              if (!name.trim()) return
              void act(async () => { await onCreate(name); setName('') })
            }}
          >
            <label>
              <span>Nueva carpeta</span>
              <input value={name} maxLength={FOLDER_NAME_LENGTH} placeholder="Nombre" onChange={(event) => setName(event.target.value)} />
            </label>
            <button type="submit" className="button button-outline" disabled={busy || !name.trim()}>Crear</button>
          </form>
        </div>
      )}
    </div>
  )
}
