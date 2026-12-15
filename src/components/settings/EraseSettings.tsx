import { useState } from 'react'
import { askConfirm } from '../confirmDialog'

const WORD = 'BORRAR'

interface EraseSettingsProps {
  garments: number
  /** «Exportar copia antes»; undefined while something else is under way. */
  exportBackup?: () => void
  onErase: () => Promise<void>
}

/**
 * Starting from scratch: everything Molt keeps in this browser is deleted. The word typed and then a confirmation,
 * so it is never done by a slip; the copy first is offered.
 */
export default function EraseSettings({ garments, exportBackup, onErase }: EraseSettingsProps) {
  const [word, setWord] = useState('')
  const [erasing, setErasing] = useState(false)
  const [error, setError] = useState('')
  const ready = word.trim().toLocaleUpperCase('es') === WORD

  async function erase() {
    if (!ready || !await askConfirm(`¿Borrar todo el armario? Se borrarán ${garments === 1 ? 'tu prenda' : `tus ${garments} prendas`} con sus fotos, los outfits, los viajes y tus preferencias. No se puede deshacer.`, 'Borrar todo')) return
    setErasing(true)
    setError('')
    try {
      await onErase()
    } catch {
      setError('No se pudo borrar. Tu armario sigue como estaba.')
      setErasing(false)
    }
  }

  return (
    <section className="settings-card settings-danger" aria-label="Borrar todo el armario">
      <p>Se borra de este navegador todo lo que guarda Molt:</p>
      <ul>
        <li>las prendas, con sus fotos y recortes;</li>
        <li>los outfits y los días en que te los pusiste;</li>
        <li>los viajes y sus maletas;</li>
        <li>tus preferencias de estilo.</li>
      </ul>
      <p className="settings-group-note">La copia de Google Drive, si tienes una, no se toca. La ciudad del tiempo se queda.</p>
      {exportBackup && garments > 0 && <button type="button" className="button button-outline" onClick={exportBackup}>Exportar copia antes</button>}
      <label className="form-field">
        Escribe {WORD} para confirmar
        <input value={word} onChange={(event) => setWord(event.target.value)} autoComplete="off" spellCheck={false} />
      </label>
      {error && <p className="form-error" role="alert">{error}</p>}
      <button type="button" className="button button-danger" disabled={!ready || erasing} onClick={() => void erase()}>
        {erasing ? 'Borrando…' : 'Borrar todo el armario'}
      </button>
    </section>
  )
}
