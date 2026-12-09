import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from 'react'
import { useBackLayer } from '../../app/backNavigation'
import { Add01Icon, Cancel01Icon, MinusSignIcon, PaintBoardIcon, SparklesIcon, TemperatureIcon, Tick02Icon, TShirtIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { colorSwatch } from '../../ai/colors'
import { taxonomy } from '../../ml/taxonomy'
import { OUTFIT_SCORE_WEIGHTS } from '../../outfits/outfitGenerator'
import { dressLevels, type UserPreferences } from '../../types/domain'
import { emptyPreferences } from './outfitData'

type Icon = NonNullable<ComponentProps<typeof HugeiconsIcon>['icon']>

const colorOptions = taxonomy.attributes.colors.values.map((value) => value.label)

/** By hand, from a cold winter morning to a heatwave; it starts at a mild day. */
const MIN_TEMPERATURE = -10
const MAX_TEMPERATURE = 42
const DEFAULT_TEMPERATURE = 18

const WEIGHTS: Array<{ key: keyof typeof OUTFIT_SCORE_WEIGHTS; label: string; detail: string }> = [
  { key: 'occasion', label: 'Ocasión', detail: 'El estilo de cada prenda y si encajan entre sí.' },
  { key: 'visualStyle', label: 'Cómo se ve', detail: 'Armonía de colores, estampados y estética.' },
  { key: 'thermal', label: 'Abrigo', detail: 'Lo que abriga cada prenda frente al tiempo o, sin previsión, la temporada.' },
  { key: 'preference', label: 'Tus gustos', detail: 'Lo que guardas, llevas y descartas, y lo que eliges aquí.' },
  { key: 'rotation', label: 'Rotación', detail: 'Descansa lo que llevaste hace poco y recupera lo olvidado.' }
]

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

const heaviest = Math.max(...Object.values(OUTFIT_SCORE_WEIGHTS))

const toggle = (list: string[], item: string) => list.includes(item) ? list.filter((value) => value !== item) : [...list, item]

function Section({ icon, title, hint, children }: { icon: Icon; title: string; hint: string; children: ReactNode }) {
  return (
    <section className="settings-section" aria-label={title}>
      <span className="settings-section-icon" aria-hidden="true"><HugeiconsIcon icon={icon} size={18} /></span>
      <div className="settings-section-body">
        <h3>{title}</h3>
        <p className="settings-hint">{hint}</p>
        {children}
      </div>
    </section>
  )
}

/**
 * The outfit generator's settings, from the button by its title: the temperature, and the colours, aesthetics and
 * way of dressing the user likes, each saved at once; folded at the end, how an outfit is scored.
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
  // Colours typed by hand before this palette existed stay, after it.
  const colors = [...colorOptions, ...preferences.preferredColors.filter((color) => !colorOptions.includes(color))]
  const styles = [...new Set([...wardrobeStyles, ...preferences.preferredStyles])]
  const anything = manualTemperature !== '' || preferences.preferredColors.length > 0 || preferences.preferredStyles.length > 0 || Boolean(preferences.preferredDressLevel)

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

        <Section icon={TemperatureIcon} title="Temperatura" hint={manual ? 'Las ideas abrigan para esta temperatura, no la de la previsión.' : 'Las ideas abrigan según la previsión del tiempo de tu ciudad.'}>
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
        </Section>

        <Section icon={PaintBoardIcon} title="Colores que te gustan" hint="Las prendas de estos colores salen antes en las ideas.">
          <div className="swatch-grid" role="group" aria-label="Colores preferidos">
            {colors.map((color) => {
              const selected = preferences.preferredColors.includes(color)
              return (
                <button key={color} type="button" className="swatch-toggle" aria-pressed={selected} aria-label={color} title={color} onClick={() => onPreferencesChange({ ...preferences, preferredColors: toggle(preferences.preferredColors, color) })}>
                  <span className="swatch-dot" style={{ background: colorSwatch(color) }}>{selected && <HugeiconsIcon icon={Tick02Icon} size={14} />}</span>
                </button>
              )
            })}
          </div>
          <p className="settings-picked" aria-live="polite">{preferences.preferredColors.length ? preferences.preferredColors.join(' · ') : 'Ninguno elegido: todos cuentan igual.'}</p>
        </Section>

        <Section icon={SparklesIcon} title="Estéticas" hint="Las de tus prendas. Las que elijas pesan más en las ideas.">
          {styles.length ? (
            <div className="choice-row" role="group" aria-label="Estéticas preferidas">
              {styles.map((style) => {
                const selected = preferences.preferredStyles.includes(style)
                return <button key={style} type="button" className={`choice-chip ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => onPreferencesChange({ ...preferences, preferredStyles: toggle(preferences.preferredStyles, style) })}>{style}</button>
              })}
            </div>
          ) : <p className="settings-picked">Tus prendas aún no tienen estética. Puedes ponérsela al editar cada una.</p>}
        </Section>

        <Section icon={TShirtIcon} title="Cómo sueles vestir" hint="Las prendas de este estilo pesan más cuando no eliges un plan.">
          <div className="choice-row" role="group" aria-label="Estilo preferido">
            <button type="button" className={`choice-chip ${preferences.preferredDressLevel ? '' : 'selected'}`} aria-pressed={!preferences.preferredDressLevel} onClick={() => onPreferencesChange({ ...preferences, preferredDressLevel: undefined })}>Sin preferencia</button>
            {dressLevels.map((level) => (
              <button key={level} type="button" className={`choice-chip ${preferences.preferredDressLevel === level ? 'selected' : ''}`} aria-pressed={preferences.preferredDressLevel === level} onClick={() => onPreferencesChange({ ...preferences, preferredDressLevel: level })}>{level}</button>
            ))}
          </div>
        </Section>

        <details className="settings-how">
          <summary>Cómo elige Molt los outfits</summary>
          <ul className="weight-bars">
            {WEIGHTS.map(({ key, label, detail }) => {
              const percent = Math.round(OUTFIT_SCORE_WEIGHTS[key] * 100)
              return (
                <li key={key}>
                  <span className="weight-label"><strong>{label}</strong><span>{percent} %</span></span>
                  <span className="weight-track" aria-hidden="true"><span style={{ width: `${OUTFIT_SCORE_WEIGHTS[key] / heaviest * 100}%` }} /></span>
                  <small>{detail}</small>
                </li>
              )
            })}
          </ul>
          <p className="score-note">Son reglas iniciales, no una valoración estilística validada; los datos que faltan no descartan una prenda. Todo se calcula en este dispositivo.</p>
        </details>

        <footer className="settings-footer">
          <button className="button button-outline" type="button" onClick={reset} disabled={!anything}>Restablecer</button>
          <button className="button button-dark" type="button" onClick={onClose}>Listo</button>
        </footer>
      </div>
    </div>
  )
}
