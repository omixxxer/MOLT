import { useState } from 'react'
import { applyUpdate, checkForUpdate, useUpdateAvailable } from '../../appUpdate'
import { WeatherCredit } from '../weather/WeatherBar'

/** The version, looking for a new one, and the links about the app. */
export default function AboutSettings() {
  const available = useUpdateAvailable()
  const [state, setState] = useState<'idle' | 'checking' | 'found' | 'current' | 'unavailable' | 'error'>('idle')
  const [updating, setUpdating] = useState(false)
  const built = new Intl.DateTimeFormat('es', { dateStyle: 'long' }).format(new Date(__BUILD_DATE__))

  async function check() {
    setState('checking')
    try {
      setState(await checkForUpdate())
    } catch {
      setState('error')
    }
  }

  return (
    <>
      <section className="settings-card" aria-label="Versión">
        <p className="settings-big">Molt {__APP_VERSION__}</p>
        <p className="settings-group-note">Publicada el {built}.</p>
        {available ? (
          <button type="button" className="button button-dark" disabled={updating} onClick={() => { setUpdating(true); applyUpdate() }}>
            {updating ? 'Actualizando…' : 'Actualizar a la versión nueva'}
          </button>
        ) : (
          <>
            <button type="button" className="button button-outline" onClick={() => void check()} disabled={state === 'checking'}>
              {state === 'checking' ? 'Buscando…' : 'Buscar actualización'}
            </button>
            {state !== 'idle' && state !== 'checking' && (
              <p className="settings-group-note" role="status">
                {state === 'current' && 'Tienes la última versión.'}
                {state === 'found' && 'Hay una versión nueva: se está descargando y en un momento podrás actualizar.'}
                {state === 'unavailable' && 'Aquí no se buscan actualizaciones: se buscan en la app publicada.'}
                {state === 'error' && 'No se pudo buscar ahora. Comprueba la conexión.'}
              </p>
            )}
          </>
        )}
      </section>
      <section className="settings-card" aria-label="Sobre Molt">
        <p className="settings-group-note">Tu armario se guarda en este navegador y las fotos se analizan aquí: no hay cuentas, ni analítica, ni publicidad.</p>
        <a className="studio-link" href="/privacidad.html">Política de privacidad</a>
        <p className="settings-group-note">El tiempo: <WeatherCredit /></p>
      </section>
    </>
  )
}
