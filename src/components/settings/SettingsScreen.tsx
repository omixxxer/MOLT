import { useEffect, useMemo, useState } from 'react'
import { Delete02Icon, FloppyDiskIcon, GoogleDriveIcon, HardDriveIcon, InformationCircleIcon, Location01Icon, PaintBoardIcon, PlayCircleIcon, SquareLock02Icon, Wrench01Icon } from '@hugeicons/core-free-icons'
import { useBackLayer } from '../../app/backNavigation'
import type { DriveSync } from '../../cloud/useDriveSync'
import { database } from '../../db/database'
import { lastFileBackup } from '../../db/storageHealth'
import { formatBytes, storageUsage } from '../../db/storageUsage'
import { isDemo, startDemo } from '../../demo/demoMode'
import type { Garment, UserPreferences } from '../../types/domain'
import { placeLabel, type Place } from '../../weather/openMeteo'
import { readSavedPlace, savePlace } from '../../weather/useDayForecast'
import { TOUR_LABEL } from '../demo/DemoMode'
import { emptyPreferences, loadOutfitData } from '../outfits/outfitData'
import StylePreferences, { hasStylePreferences, SettingsSection } from '../outfits/StylePreferences'
import WardrobeData from '../WardrobeData'
import PlaceField from '../weather/PlaceField'
import { WeatherCredit } from '../weather/WeatherBar'
import AboutSettings from './AboutSettings'
import EraseSettings from './EraseSettings'
import { SettingsList, SettingsPage, SettingsRow, whenLabel } from './settingsParts'
import StorageSettings from './StorageSettings'

interface SettingsScreenProps {
  garments: Garment[]
  drive: DriveSync
  /** Called after an import, a change to the cutouts or erasing, so the wardrobe is read again. */
  onImported: () => Promise<unknown>
}

type Section = 'style' | 'city' | 'backups' | 'drive' | 'tools' | 'storage' | 'about' | 'erase'

/** «3 colores · Clásico, Básico · Diario», or that there is none. */
export function styleSummary(preferences: UserPreferences): string {
  const { preferredColors: colors, preferredStyles: styles, preferredDressLevel: level } = preferences
  const parts = [
    ...(colors.length ? [`${colors.length} ${colors.length === 1 ? 'color' : 'colores'}`] : []),
    ...(styles.length ? [styles.slice(0, 2).join(', ') + (styles.length > 2 ? '…' : '')] : []),
    ...(level ? [level] : [])
  ]
  return parts.length ? parts.join(' · ') : 'Sin preferencias'
}

/**
 * Every setting of the app, from the button at the top right: an index of rows, each saying where it stands now,
 * that open their own page (Back returns to the index). Each change is saved at once. The temperature set by hand
 * stays in Outfits: it is for one visit.
 */
export default function SettingsScreen({ garments, drive, onImported }: SettingsScreenProps) {
  const [section, setSection] = useState<Section>()
  const [preferences, setPreferences] = useState<UserPreferences>(emptyPreferences)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [place, setPlace] = useState<Place | undefined>(readSavedPlace)
  const [query, setQuery] = useState(() => place ? placeLabel(place) : '')
  const [space, setSpace] = useState('')
  const demo = isDemo()
  const wardrobeStyles = useMemo(() => [...new Set(garments.flatMap((garment) => garment.styles).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [garments])
  useBackLayer(Boolean(section), () => setSection(undefined))

  useEffect(() => {
    loadOutfitData().then((data) => setPreferences(data.preferences)).catch(() => setError('No se pudieron leer tus preferencias.'))
  }, [])

  // The index says how much space is used; measured again on coming back to it.
  useEffect(() => {
    if (section) return
    let live = true
    storageUsage()
      .then((usage) => {
        if (!live) return
        const things = `${usage.garments} ${usage.garments === 1 ? 'prenda' : 'prendas'}`
        setSpace(usage.used !== undefined ? `${formatBytes(usage.used)} · ${things}` : things)
      })
      .catch(() => undefined)
    return () => { live = false }
  }, [section, garments.length])

  function open(next: Section | undefined) {
    setSection(next)
    setNotice('')
    window.scrollTo?.(0, 0)
  }

  async function changePreferences(next: UserPreferences) {
    setPreferences(next)
    setError('')
    try {
      await database.preferences.put({ ...next, updatedAt: new Date().toISOString() })
    } catch {
      setError('No se pudieron guardar las preferencias.')
    }
  }

  function changePlace(next: Place | undefined) {
    savePlace(next)
    setPlace(next)
    setQuery(next ? placeLabel(next) : '')
  }

  async function eraseAll() {
    const { clearWardrobe } = await import('../../db/wardrobeBackup')
    await clearWardrobe()
    await onImported()
    setPreferences(emptyPreferences)
    open(undefined)
    setNotice('Armario borrado. Puedes empezar de cero o importar una copia.')
  }

  const back = () => open(undefined)
  const fileBackup = lastFileBackup()

  return (
    <section className="feature-screen settings-screen" aria-labelledby="settings-title">
      <WardrobeData garments={garments} onImported={onImported} drive={drive}>
        {(data) => (
          <>
            {!section && (
              <div className="page-heading">
                <div>
                  <h1 id="settings-title">Ajustes<span>.</span></h1>
                  <p className="page-intro">Todo se guarda al momento, en este navegador.</p>
                </div>
              </div>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            {notice && <p className="outfit-notice" role="status">{notice}</p>}

            {!section && (
              <div className="settings-index">
                {data.notices}
                <SettingsList title="Tu estilo">
                  <SettingsRow icon={PaintBoardIcon} title="Estilo y colores" summary={styleSummary(preferences)} onClick={() => open('style')} />
                  <SettingsRow icon={Location01Icon} title="Ciudad del tiempo" summary={demo ? 'No en el ejemplo' : place ? place.name : 'Sin ciudad'} onClick={() => open('city')} />
                </SettingsList>
                {demo ? (
                  <p className="settings-group-note">En el armario de ejemplo no hay copias ni datos que guardar: al salir se borra. El tuyo no se toca.</p>
                ) : (
                  <SettingsList title="Tus datos">
                    <SettingsRow
                      icon={FloppyDiskIcon}
                      title="Copias de seguridad"
                      attention={data.outdated}
                      summary={data.outdated ? 'Cambios sin copiar' : data.lastBackupAt ? `Última: ${whenLabel(data.lastBackupAt)}` : 'Ninguna todavía'}
                      onClick={() => open('backups')}
                    />
                    {drive.configured && <SettingsRow icon={GoogleDriveIcon} title="Google Drive" summary={drive.settings.autoSave ? 'Automático' : 'Manual'} onClick={() => open('drive')} />}
                    <SettingsRow icon={HardDriveIcon} title="Espacio usado" summary={space || undefined} onClick={() => open('storage')} />
                    <SettingsRow icon={Wrench01Icon} title="Herramientas" summary="Recortes, datos" onClick={() => open('tools')} />
                  </SettingsList>
                )}
                <SettingsList title="Ayuda">
                  {!demo && <SettingsRow icon={PlayCircleIcon} title={TOUR_LABEL} onClick={() => startDemo(undefined, { tour: true })} />}
                  <SettingsRow icon={SquareLock02Icon} title="Privacidad" href="/privacidad.html" />
                  <SettingsRow icon={InformationCircleIcon} title="Acerca de Molt" summary={`Versión ${__APP_VERSION__}`} onClick={() => open('about')} />
                </SettingsList>
                {!demo && (
                  <SettingsList title="Zona de peligro">
                    <SettingsRow icon={Delete02Icon} title="Borrar todo el armario" tone="danger" onClick={() => open('erase')} />
                  </SettingsList>
                )}
              </div>
            )}

            {section === 'style' && (
              <SettingsPage title="Estilo y colores" intro="Molt lo tiene en cuenta en todas las ideas de outfit. Es lo mismo que el botón «Ajustes» de Outfits." onBack={back}>
                <div className="settings-page-actions">
                  <button type="button" className="studio-link" onClick={() => void changePreferences(emptyPreferences)} disabled={!hasStylePreferences(preferences)}>Restablecer</button>
                </div>
                <StylePreferences preferences={preferences} onPreferencesChange={(next) => void changePreferences(next)} wardrobeStyles={wardrobeStyles} />
              </SettingsPage>
            )}

            {section === 'city' && (
              <SettingsPage title="Ciudad del tiempo" onBack={back}>
                <SettingsSection icon={Location01Icon} title="Tu ciudad" hint={place ? `Las ideas abrigan según el tiempo de ${place.name}.` : 'Sin ciudad, las ideas abrigan según la temporada.'}>
                  {demo ? <p className="settings-picked">El armario de ejemplo no usa ciudad.</p> : (
                    <>
                      <PlaceField label="Ciudad" query={query} onQuery={setQuery} onSelect={changePlace} placeholder="p. ej. Castellón" />
                      {place && <button type="button" className="studio-link" onClick={() => changePlace(undefined)}>Quitar la ciudad</button>}
                      <p className="weather-note">Para el tiempo se envían a Open-Meteo el nombre que buscas y las coordenadas de tu ciudad. Tus prendas y fotos no se envían. <WeatherCredit /></p>
                    </>
                  )}
                </SettingsSection>
              </SettingsPage>
            )}

            {section === 'backups' && (
              <SettingsPage title="Copias de seguridad" intro="Tu armario solo está en este navegador: una copia lo guarda fuera, con sus fotos." onBack={back}>
                {data.notices}
                <section className="settings-card" aria-label="Estado de las copias">
                  <dl className="settings-facts">
                    <div><dt>Última copia en archivo</dt><dd>{fileBackup ? whenLabel(fileBackup) : 'Ninguna'}</dd></div>
                    {drive.configured && <div><dt>Última copia en Google Drive</dt><dd>{drive.settings.lastSavedAt ? whenLabel(drive.settings.lastSavedAt) : 'Ninguna'}</dd></div>}
                  </dl>
                  {data.outdated
                    ? <p className="settings-warning">Tu armario ha cambiado desde la última copia.</p>
                    : data.lastBackupAt ? <p className="settings-ok">Al día: no hay cambios sin copiar.</p> : null}
                </section>
                {data.backup}
                <label className="data-menu-toggle settings-switch">
                  <input type="checkbox" checked={data.reminder.on} onChange={(event) => data.reminder.set(event.target.checked)} />
                  <span>Recordarme hacer copia<small>Un aviso en Armario cuando el armario ha cambiado y la última copia tiene más de dos semanas</small></span>
                </label>
              </SettingsPage>
            )}

            {section === 'drive' && (
              <SettingsPage title="Google Drive" intro="Una copia en una carpeta privada de Molt en tu Drive, para pasar el armario a otro dispositivo." onBack={back}>
                {data.notices}
                {data.drive}
              </SettingsPage>
            )}

            {section === 'tools' && (
              <SettingsPage title="Herramientas" onBack={back}>
                {data.notices}
                {data.tools}
              </SettingsPage>
            )}

            {section === 'storage' && (
              <SettingsPage title="Espacio usado" onBack={back}>
                <StorageSettings />
              </SettingsPage>
            )}

            {section === 'about' && (
              <SettingsPage title="Acerca de Molt" onBack={back}>
                <AboutSettings />
              </SettingsPage>
            )}

            {section === 'erase' && (
              <SettingsPage title="Borrar todo el armario" onBack={back}>
                {data.notices}
                <EraseSettings garments={garments.length} exportBackup={data.exportBackup} onErase={eraseAll} />
              </SettingsPage>
            )}
          </>
        )}
      </WardrobeData>
    </section>
  )
}
