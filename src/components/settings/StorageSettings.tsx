import { useEffect, useState } from 'react'
import { requestPersistentStorage } from '../../db/storageHealth'
import { formatBytes, storageUsage, type StorageUsage } from '../../db/storageUsage'

/** Past this share of what the browser allows, it says to make room. */
const NEARLY_FULL = 0.8

/** How much of the device Molt takes, what it keeps, and whether the browser may delete it when space is short. */
export default function StorageSettings() {
  const [usage, setUsage] = useState<StorageUsage>()
  const [error, setError] = useState('')
  const [asked, setAsked] = useState(false)

  useEffect(() => {
    storageUsage().then(setUsage).catch(() => setError('No se pudo leer el espacio usado.'))
  }, [])

  async function protect() {
    setAsked(true)
    await requestPersistentStorage()
    setUsage(await storageUsage())
  }

  if (error) return <p className="form-error" role="alert">{error}</p>
  if (!usage) return <p className="settings-group-note" role="status">Midiendo…</p>
  const share = usage.used !== undefined && usage.quota ? usage.used / usage.quota : undefined
  return (
    <>
      <section className="settings-card" aria-label="Espacio en este dispositivo">
        {usage.used !== undefined ? (
          <>
            <p className="settings-big">{formatBytes(usage.used)}</p>
            {usage.quota ? (
              <>
                <div className="settings-meter" role="meter" aria-label="Espacio usado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((share ?? 0) * 100)}>
                  <span style={{ width: `${Math.min(100, Math.max(1, (share ?? 0) * 100))}%` }} data-full={share !== undefined && share >= NEARLY_FULL ? '' : undefined} />
                </div>
                <p className="settings-group-note">De los {formatBytes(usage.quota)} que este navegador deja usar a Molt.</p>
              </>
            ) : null}
          </>
        ) : (
          <p className="settings-group-note">Este navegador no dice cuánto ocupa.</p>
        )}
        {share !== undefined && share >= NEARLY_FULL && (
          <p className="settings-warning" role="alert">Queda poco espacio: haz una copia y borra fotos o prendas que no uses, o libera espacio en el dispositivo.</p>
        )}
        <dl className="settings-counts">
          <div><dt>Prendas</dt><dd>{usage.garments}</dd></div>
          <div><dt>Fotos</dt><dd>{usage.photos}</dd></div>
          <div><dt>Outfits</dt><dd>{usage.outfits}</dd></div>
          <div><dt>Viajes</dt><dd>{usage.trips}</dd></div>
        </dl>
      </section>
      <section className="settings-card" aria-label="Protección del borrado automático">
        {usage.persisted ? (
          <p className="settings-ok">Protegido: el navegador no lo borrará por falta de espacio.</p>
        ) : (
          <>
            <p className="settings-group-note">Si el dispositivo se queda sin espacio, el navegador podría borrar lo que guarda Molt. Puedes pedirle que no lo haga; a veces dice que no hasta que la app está instalada o se usa a menudo.</p>
            <button type="button" className="button button-outline" onClick={() => void protect()} disabled={asked && usage.persisted === false}>
              {asked ? 'El navegador no lo ha permitido' : 'Proteger del borrado automático'}
            </button>
          </>
        )}
      </section>
    </>
  )
}
