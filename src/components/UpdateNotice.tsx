import { useState } from 'react'
import { applyUpdate, useUpdateAvailable } from '../appUpdate'

/** «Hay una versión nueva», on the screens where reloading loses nothing. */
export default function UpdateNotice() {
  const available = useUpdateAvailable()
  const [updating, setUpdating] = useState(false)
  if (!available) return null
  return (
    <div className="update-notice" role="status">
      <span>Hay una versión nueva de Molt.</span>
      <button className="button button-dark" type="button" disabled={updating} onClick={() => { setUpdating(true); applyUpdate() }}>
        {updating ? 'Actualizando…' : 'Actualizar'}
      </button>
    </div>
  )
}
