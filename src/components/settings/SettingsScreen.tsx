import { useEffect, useMemo, useState } from 'react'
import { Location01Icon } from '@hugeicons/core-free-icons'
import type { DriveSync } from '../../cloud/useDriveSync'
import { database } from '../../db/database'
import { isDemo } from '../../demo/demoMode'
import type { Garment, UserPreferences } from '../../types/domain'
import { placeLabel, type Place } from '../../weather/openMeteo'
import { readSavedPlace, savePlace } from '../../weather/useDayForecast'
import { emptyPreferences, loadOutfitData } from '../outfits/outfitData'
import StylePreferences, { hasStylePreferences, SettingsSection } from '../outfits/StylePreferences'
import WardrobeData from '../WardrobeData'
import PlaceField from '../weather/PlaceField'
import { WeatherCredit } from '../weather/WeatherBar'

interface SettingsScreenProps {
  garments: Garment[]
  drive: DriveSync
  /** Called after an import or a change to the cutouts, so the wardrobe is read again. */
  onImported: () => Promise<unknown>
}

/**
 * Every setting of the app in one place, from the button at the top right: the taste Molt dresses for (the same as
 * in Outfits), the city of the weather, and the copies and data of the wardrobe, with help and privacy (the same as
 * Armario's «Datos»). Each is saved at once. The temperature set by hand stays in Outfits: it is for one visit.
 */
export default function SettingsScreen({ garments, drive, onImported }: SettingsScreenProps) {
  const [preferences, setPreferences] = useState<UserPreferences>(emptyPreferences)
  const [error, setError] = useState('')
  const [place, setPlace] = useState<Place | undefined>(readSavedPlace)
  const [query, setQuery] = useState(() => place ? placeLabel(place) : '')
  const demo = isDemo()
  const wardrobeStyles = useMemo(() => [...new Set(garments.flatMap((garment) => garment.styles).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')), [garments])

  useEffect(() => {
    loadOutfitData().then((data) => setPreferences(data.preferences)).catch(() => setError('No se pudieron leer tus preferencias.'))
  }, [])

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

  return (
    <section className="feature-screen settings-screen" aria-labelledby="settings-title">
      <div className="page-heading">
        <div>
          <h1 id="settings-title">Ajustes<span>.</span></h1>
          <p className="page-intro">Todo se guarda al momento, en este navegador.</p>
        </div>
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="settings-groups">
        <section className="settings-group" aria-labelledby="settings-style">
          <header className="settings-group-head">
            <h2 id="settings-style">Tu estilo</h2>
            <button type="button" className="studio-link" onClick={() => void changePreferences(emptyPreferences)} disabled={!hasStylePreferences(preferences)}>Restablecer</button>
          </header>
          <p className="settings-group-note">Molt lo tiene en cuenta en todas las ideas de outfit. Es lo mismo que el botón «Ajustes» de Outfits.</p>
          <StylePreferences preferences={preferences} onPreferencesChange={(next) => void changePreferences(next)} wardrobeStyles={wardrobeStyles} />
        </section>

        <section className="settings-group" aria-labelledby="settings-weather">
          <header className="settings-group-head"><h2 id="settings-weather">Tiempo</h2></header>
          <SettingsSection icon={Location01Icon} title="Tu ciudad" hint={place ? `Las ideas abrigan según el tiempo de ${place.name}.` : 'Sin ciudad, las ideas abrigan según la temporada.'}>
            {demo ? <p className="settings-picked">El armario de ejemplo no usa ciudad.</p> : (
              <>
                <PlaceField label="Ciudad" query={query} onQuery={setQuery} onSelect={changePlace} placeholder="p. ej. Castellón" />
                {place && <button type="button" className="studio-link" onClick={() => changePlace(undefined)}>Quitar la ciudad</button>}
                <p className="weather-note">Para el tiempo se envían a Open-Meteo el nombre que buscas y las coordenadas de tu ciudad. Tus prendas y fotos no se envían. <WeatherCredit /></p>
              </>
            )}
          </SettingsSection>
        </section>

        <section className="settings-group" aria-labelledby="settings-data">
          <header className="settings-group-head"><h2 id="settings-data">Copias, datos y ayuda</h2></header>
          <WardrobeData garments={garments} onImported={onImported} drive={drive}>
            {({ items, notices }) => items ? <>{notices}{items}</> : (
              <p className="settings-group-note">En el armario de ejemplo no hay copias ni datos que guardar: al salir se borra. El tuyo no se toca.</p>
            )}
          </WardrobeData>
        </section>
      </div>
    </section>
  )
}
