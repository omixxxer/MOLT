import { useEffect, useRef, useState } from 'react'
import { useBackLayer } from '../../app/backNavigation'
import { Add01Icon, Cancel01Icon, MinusSignIcon, TemperatureIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import type { UserPreferences } from '../../types/domain'
import { emptyPreferences } from './outfitData'
import StylePreferences, { hasStylePreferences, SettingsSection } from './StylePreferences'

/** By hand, from a cold winter morning to a heatwave; it starts at a mild day. */
const MIN_TEMPERATURE = -10
const MAX_TEMPERATURE = 42
const DEFAULT_TEMPERATURE = 18

interface OutfitSettingsDialogProps {
  preferences: UserPreferences
  onPreferencesChange: (next: UserPreferences) => void
  /** Degrees set by hand, or '' for the forecast's. */
  manualTemperature: string
  onManualTemperatureChange: (value: string) => void
  /** The aesthetics of the wardrobe, offered as preferred ones. */
  wardrobeStyles: string[]
  onClose: () => void
}

/**
 * The outfit generator's settings, from the button by its title: the temperature, for this visit, and the colours,
 * aesthetics and way of dressing the user likes (the same as in Ajustes), each saved at once; folded at the end, how
 * an outfit is scored.
 */
export default function OutfitSettingsDialog({ preferences, onPreferencesChange, manualTemperature, onManualTemperatureChange, wardrobeStyles, onClose }: OutfitSettingsDialogProps) {
  useBackLayer(true, onClose)
  const panel = useRef<HTMLDivElement>(null)
  // The latest onClose, so that focusing the panel and listening for Escape happen once, on opening: a new onClose on
  // each render (every degree typed) must not take the focus back to the panel.
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    panel.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      previous?.focus?.()
    }
  }, [])

  // By hand until «Previsión» is chosen: emptying the field to type another number does not switch back.
  const [manual, setManual] = useState(manualTemperature !== '')
  const typed = Number(manualTemperature)
  const degrees = manual && Number.isFinite(typed) ? typed : DEFAULT_TEMPERATURE
  const setDegrees = (value: number) => onManualTemperatureChange(String(Math.min(MAX_TEMPERATURE, Math.max(MIN_TEMPERATURE, Math.round(value)))))
  const anything = manualTemperature !== '' || hasStylePreferences(preferences)

  function reset() {
    onPreferencesChange(emptyPreferences)
    onManualTemperatureChange('')
    setManual(false)
  }

  return (
    <div className="panel-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="picker outfit-settings" role="dialog" aria-modal="true" aria-labelledby="outfit-settings-title" aria-describedby="outfit-settings-note" ref={panel} tabIndex={-1}>
        <header className="picker-header">
          <h2 id="outfit-settings-title">Ajustes</h2>
          <button className="close-button" type="button" onClick={onClose} aria-label="Cerrar"><HugeiconsIcon icon={Cancel01Icon} size={16} /></button>
        </header>
        <p id="outfit-settings-note" className="picker-note">Molt los tiene en cuenta en todas las ideas. Se guardan al momento.</p>

        <SettingsSection icon={TemperatureIcon} title="Temperatura" hint={manual ? 'Las ideas abrigan para esta temperatura, no la de la previsión.' : 'Las ideas abrigan según la previsión del tiempo de tu ciudad.'}>
          <div className="segmented" role="group" aria-label="Temperatura">
            <button type="button" aria-pressed={!manual} onClick={() => { setManual(false); onManualTemperatureChange('') }}>Previsión</button>
            <button type="button" aria-pressed={manual} onClick={() => { setManual(true); setDegrees(degrees) }}>A mano</button>
          </div>
          {manual && (
            <div className="temperature-stepper">
              <button type="button" className="stepper-button" onClick={() => setDegrees(degrees - 1)} disabled={degrees <= MIN_TEMPERATURE} aria-label="Un grado menos"><HugeiconsIcon icon={MinusSignIcon} size={16} /></button>
              <label className="temperature-value">
                <span className="visually-hidden">Temperatura a mano (°C)</span>
                <input type="number" inputMode="numeric" min={MIN_TEMPERATURE} max={MAX_TEMPERATURE} value={manualTemperature} onChange={(event) => onManualTemperatureChange(event.target.value)} />
                <span aria-hidden="true">°C</span>
              </label>
              <button type="button" className="stepper-button" onClick={() => setDegrees(degrees + 1)} disabled={degrees >= MAX_TEMPERATURE} aria-label="Un grado más"><HugeiconsIcon icon={Add01Icon} size={16} /></button>
            </div>
          )}
        </SettingsSection>

        <StylePreferences preferences={preferences} onPreferencesChange={onPreferencesChange} wardrobeStyles={wardrobeStyles} />

        <footer className="settings-footer">
          <button className="button button-outline" type="button" onClick={reset} disabled={!anything}>Restablecer</button>
          <button className="button button-dark" type="button" onClick={onClose}>Listo</button>
        </footer>
      </div>
    </div>
  )
}
