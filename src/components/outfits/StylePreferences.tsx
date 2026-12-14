import type { ComponentProps, ReactNode } from 'react'
import { PaintBoardIcon, SparklesIcon, Tick02Icon, TShirtIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { colorSwatch } from '../../ai/colors'
import { taxonomy } from '../../ml/taxonomy'
import { OUTFIT_SCORE_WEIGHTS } from '../../outfits/outfitGenerator'
import { dressLevels, type UserPreferences } from '../../types/domain'

type Icon = NonNullable<ComponentProps<typeof HugeiconsIcon>['icon']>

const colorOptions = taxonomy.attributes.colors.values.map((value) => value.label)

const WEIGHTS: Array<{ key: keyof typeof OUTFIT_SCORE_WEIGHTS; label: string; detail: string }> = [
  { key: 'occasion', label: 'Ocasión', detail: 'El estilo de cada prenda y si encajan entre sí.' },
  { key: 'visualStyle', label: 'Cómo se ve', detail: 'Armonía de colores, estampados y estética.' },
  { key: 'thermal', label: 'Abrigo', detail: 'Lo que abriga cada prenda frente al tiempo o, sin previsión, la temporada.' },
  { key: 'preference', label: 'Tus gustos', detail: 'Lo que guardas, llevas y descartas, y lo que eliges aquí.' },
  { key: 'rotation', label: 'Rotación', detail: 'Descansa lo que llevaste hace poco y recupera lo olvidado.' }
]

const heaviest = Math.max(...Object.values(OUTFIT_SCORE_WEIGHTS))

const toggle = (list: string[], item: string) => list.includes(item) ? list.filter((value) => value !== item) : [...list, item]

/** A setting with its icon, title and what it does. */
export function SettingsSection({ icon, title, hint, children }: { icon: Icon; title: string; hint: string; children: ReactNode }) {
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

/** Whether any taste has been chosen, for «Restablecer». */
export function hasStylePreferences(preferences: UserPreferences) {
  return preferences.preferredColors.length > 0 || preferences.preferredStyles.length > 0 || Boolean(preferences.preferredDressLevel)
}

interface StylePreferencesProps {
  preferences: UserPreferences
  onPreferencesChange: (next: UserPreferences) => void
  /** The aesthetics of the wardrobe, offered as preferred ones. */
  wardrobeStyles: string[]
}

/**
 * The colours, aesthetics and way of dressing the user likes, each saved at once, and, folded, how an outfit is
 * scored: the same in Outfits' settings and in Ajustes.
 */
export default function StylePreferences({ preferences, onPreferencesChange, wardrobeStyles }: StylePreferencesProps) {
  // Colours typed by hand before this palette existed stay, after it.
  const colors = [...colorOptions, ...preferences.preferredColors.filter((color) => !colorOptions.includes(color))]
  const styles = [...new Set([...wardrobeStyles, ...preferences.preferredStyles])]

  return (
    <>
      <SettingsSection icon={PaintBoardIcon} title="Colores que te gustan" hint="Las prendas de estos colores salen antes en las ideas.">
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
      </SettingsSection>

      <SettingsSection icon={SparklesIcon} title="Estéticas" hint="Las de tus prendas. Las que elijas pesan más en las ideas.">
        {styles.length ? (
          <div className="choice-row" role="group" aria-label="Estéticas preferidas">
            {styles.map((style) => {
              const selected = preferences.preferredStyles.includes(style)
              return <button key={style} type="button" className={`choice-chip ${selected ? 'selected' : ''}`} aria-pressed={selected} onClick={() => onPreferencesChange({ ...preferences, preferredStyles: toggle(preferences.preferredStyles, style) })}>{style}</button>
            })}
          </div>
        ) : <p className="settings-picked">Tus prendas aún no tienen estética. Puedes ponérsela al editar cada una.</p>}
      </SettingsSection>

      <SettingsSection icon={TShirtIcon} title="Cómo sueles vestir" hint="Las prendas de este estilo pesan más cuando no eliges un plan.">
        <div className="choice-row" role="group" aria-label="Estilo preferido">
          <button type="button" className={`choice-chip ${preferences.preferredDressLevel ? '' : 'selected'}`} aria-pressed={!preferences.preferredDressLevel} onClick={() => onPreferencesChange({ ...preferences, preferredDressLevel: undefined })}>Sin preferencia</button>
          {dressLevels.map((level) => (
            <button key={level} type="button" className={`choice-chip ${preferences.preferredDressLevel === level ? 'selected' : ''}`} aria-pressed={preferences.preferredDressLevel === level} onClick={() => onPreferencesChange({ ...preferences, preferredDressLevel: level })}>{level}</button>
          ))}
        </div>
      </SettingsSection>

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
    </>
  )
}
