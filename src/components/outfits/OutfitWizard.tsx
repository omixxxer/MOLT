import { useEffect, useMemo, useRef, useState } from 'react'
import { useBackLayer } from '../../app/backNavigation'
import { ArrowLeft01Icon, ArrowRight01Icon, Coffee02Icon, DashboardSquareAddIcon, DrinkIcon, PaintBrush01Icon, RunningShoesIcon, ShirtIcon, SnowIcon, SparklesIcon, Sun03Icon, Tick02Icon, TieIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import {
  explainNoOutfits,
  fitLabel,
  generateOutfitCandidates,
  outfitKey,
  seasonOfDate,
  type OutfitCandidate,
  type OutfitContext,
  type OutfitGenerationOptions,
  type OutfitTemplate
} from '../../outfits/outfitGenerator'
import { outfitName } from '../../outfits/outfitNames'
import { garmentCategories, type Garment, type Outfit } from '../../types/domain'
import { weatherContext } from '../../weather/openMeteo'
import { useDayForecast } from '../../weather/useDayForecast'
import { GarmentThumbnail } from '../GarmentPhoto'
import { garmentLabel } from '../OutfitBoard'
import type { OutfitData } from './outfitData'
import { wearAround } from '../../stats/plans'
import OutfitCollage from './OutfitCollage'
import OutfitStudio, { type StudioStart } from './OutfitStudio'
import { useDressDay } from '../../outfits/dayBands'
import LookCarousel from './LookCarousel'
import { useMediaQuery } from '../useMediaQuery'

export const OCCASIONS: OutfitTemplate[] = ['Diario', 'Arreglado', 'Formal', 'Deportivo', 'Frío y capas', 'Calor y pocas capas']

type Icon = typeof Coffee02Icon

/** Each plan as a card: an icon and what it is for. The occasions first, then the two that follow the weather. */
const PLANS: Array<{ plan: OutfitTemplate; icon: Icon; detail: string }> = [
  { plan: 'Diario', icon: Coffee02Icon, detail: 'El día a día, cómodo' },
  { plan: 'Arreglado', icon: DrinkIcon, detail: 'Cena, oficina, un plan especial' },
  { plan: 'Formal', icon: TieIcon, detail: 'Boda, entrevista, un evento' },
  { plan: 'Deportivo', icon: RunningShoesIcon, detail: 'Para moverte' },
  { plan: 'Frío y capas', icon: SnowIcon, detail: 'Siempre con capa de abrigo' },
  { plan: 'Calor y pocas capas', icon: Sun03Icon, detail: 'Ligero y sin capa' }
]
const WEATHER_PLANS = new Set<OutfitTemplate>(['Frío y capas', 'Calor y pocas capas'])

type Step = 'start' | 'ideas' | 'adjust'

/** How the outfit is begun, chosen in the first step. */
export type WizardStart =
  | { mode: 'surprise' }
  | { mode: 'style'; occasion: OutfitTemplate; aesthetic: string }
  | { mode: 'garment'; garmentId: string }
  | { mode: 'empty' }

interface OutfitWizardProps {
  garments: Garment[]
  data: OutfitData
  manualTemperature: string
  /** A garment to start from (its detail in the wardrobe): straight to the ideas around it. */
  startGarmentId?: string
  /** A saved outfit to change («Cambiar»): straight to the last step. */
  editing?: Outfit
  /** An idea chosen elsewhere (Inicio's «Ver y ajustar»): straight to the studio with it, as if chosen among the ideas. */
  startLook?: { garmentIds: string[]; name: string }
  onChanged: () => Promise<void>
  onAvailabilityChange: (garment: Garment) => Promise<void>
  onShowSaved: () => void
  /** Leaves the outfit being changed for a new one. */
  onCreateNew: () => void
}

const STEPS: Array<[Step, string]> = [['start', 'Empezar'], ['ideas', 'Ideas'], ['adjust', 'Ajustar']]

/**
 * Making an outfit in three steps: how to begin (Molt's choice, a plan and an aesthetic, a garment, or nothing), the
 * ideas Molt proposes for it as collages, best first, and the studio to change and save the one chosen. «Por estilo»
 * and «Desde una prenda» are a screen of their own within the first step, where the plan or the garment is chosen.
 */
export default function OutfitWizard({ garments, data, manualTemperature, startGarmentId, editing, startLook, onChanged, onAvailabilityChange, onShowSaved, onCreateNew }: OutfitWizardProps) {
  const [step, setStep] = useState<Step>(editing || startLook ? 'adjust' : startGarmentId ? 'ideas' : 'start')
  const [begin, setBegin] = useState<WizardStart>(startGarmentId ? { mode: 'garment', garmentId: startGarmentId } : { mode: 'surprise' })
  /** The screen of «Por estilo» or «Desde una prenda» within the first step; none, the four ways to begin. */
  const [sub, setSub] = useState<'style' | 'garment'>()
  // Back goes through the steps: from the studio to the ideas, from these to the screen they came from (the plan or
  // the garment, or the four ways to begin), and from that screen to the four ways. An idea from Inicio goes back there.
  useBackLayer(step !== 'start' && !editing && !startGarmentId && !startLook, () => setStep('start'))
  useBackLayer(step === 'start' && sub !== undefined, () => openSub(undefined))
  useBackLayer(step === 'adjust' && !editing && !startLook && begin.mode !== 'empty', () => setStep('ideas'))
  const [occasion, setOccasion] = useState<OutfitTemplate>('Diario')
  const [aesthetic, setAesthetic] = useState('')
  const [category, setCategory] = useState('')
  const [studioStart, setStudioStart] = useState<StudioStart | undefined>(
    editing ? { garmentIds: editing.garmentIds, nonce: 1, lock: true } : startLook && { garmentIds: startLook.garmentIds, nonce: 1, name: startLook.name }
  )
  const [extra, setExtra] = useState<OutfitCandidate[]>([])
  const shown = useRef(new Set<string>())
  // On a phone the ideas are a deck to swipe, one at a time and big, instead of a grid to scroll.
  const phone = useMediaQuery('(max-width: 720px)')
  const [ideaIndex, setIdeaIndex] = useState(0)
  // The deck is the screen: on a phone the ideas open with their title at the top, the card and its dots in view.
  useEffect(() => {
    if (phone && step === 'ideas') document.getElementById('wizard-ideas-title')?.scrollIntoView?.({ block: 'start' })
  }, [phone, step])
  // The day to dress for follows the hour, as in Inicio: today, «Hoy / Mañana» from 13:00, tomorrow from 22:00.
  const dressDay = useDressDay()
  const forecast = useDayForecast()
  const { setOffset: setForecastOffset } = forecast
  useEffect(() => setForecastOffset(dressDay.offset), [dressDay.offset, setForecastOffset])
  // Only that day's weather: while tomorrow's arrives, the season.
  const weather = forecast.day?.date === dressDay.targetDay ? forecast.day : undefined
  const forWhen = dressDay.tomorrow ? 'mañana' : 'hoy'
  // The wardrobe's aesthetics, the most worn first, with how many garments carry each.
  const aesthetics = useMemo(() => {
    const counts = new Map<string, number>()
    for (const garment of garments) for (const style of new Set(garment.styles.filter(Boolean))) counts.set(style, (counts.get(style) ?? 0) + 1)
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')).map(([name, count]) => ({ name, count }))
  }, [garments])
  // A plan the wardrobe cannot make says so on its card, before the user asks for ideas that will not come.
  const planWarning = (plan: OutfitTemplate) => {
    if (plan === 'Formal' && !garments.some((garment) => garment.dressLevels.includes('Formal'))) return 'Ninguna prenda marcada como formal'
    if (plan === 'Frío y capas' && !garments.some((garment) => garment.role === 'Capa')) return 'Ninguna capa de abrigo'
    return ''
  }
  const startGarment = begin.mode === 'garment' ? garments.find((garment) => garment.id === begin.garmentId) : undefined

  const planned = begin.mode === 'style' ? begin.occasion : 'Diario'
  const context = useMemo<OutfitContext>(() => {
    const manual = manualTemperature === '' ? undefined : Number(manualTemperature)
    return {
      occasion: planned,
      desiredStyle: begin.mode === 'style' && begin.aesthetic ? begin.aesthetic : undefined,
      ...(manual === undefined ? weatherContext(weather) : { temperatureCelsius: manual }),
      season: seasonOfDate(dressDay.target),
      includeGarmentIds: startGarment ? [startGarment.id] : []
    }
  }, [planned, begin, manualTemperature, weather, dressDay.target, startGarment])

  const options = useMemo<OutfitGenerationOptions>(() => ({ preferences: data.preferences, feedback: data.feedback, wear: wearAround(data.wear, data.plans, dressDay.targetDay), seed: dressDay.targetDay }), [data.preferences, data.feedback, data.wear, data.plans, dressDay.targetDay])
  // The outfits already in «Mis outfits» are not proposed as new ideas, unless nothing else can be made.
  const savedKeys = useMemo(() => new Set(data.outfits.filter((outfit) => outfit.favorite || outfit.kind === 'manual').map((outfit) => [...outfit.garmentIds].sort().join('|'))), [data.outfits])
  const ideas = useMemo(() => {
    if (step === 'start' || begin.mode === 'empty') return []
    const found = generateOutfitCandidates(garments, context, { ...options, skip: savedKeys })
    return found.length ? found : generateOutfitCandidates(garments, context, options)
  }, [step, begin, garments, context, options, savedKeys])
  const allIdeas = [...ideas, ...extra.filter((look) => !ideas.some((idea) => outfitKey(idea.garments) === outfitKey(look.garments)))]
  // A name for each idea, none repeated on the list, and none sounding like the one before («… de otoño» twice).
  const names = useMemo(() => {
    const used = new Set<string>()
    let lastEnding = ''
    return allIdeas.map((look) => {
      let name = outfitName(look.garments, context)
      for (let variant = 1; variant < 12 && (used.has(name) || (lastEnding && name.endsWith(lastEnding))); variant += 1) name = outfitName(look.garments, context, variant)
      used.add(name)
      lastEnding = / de \S+$/.exec(name)?.[0] ?? ''
      return name
    })
  }, [allIdeas, context]) // eslint-disable-line react-hooks/exhaustive-deps

  function toTop() {
    document.getElementById('outfits-title')?.scrollIntoView?.({ block: 'start' })
  }

  function openSub(next: 'style' | 'garment' | undefined) {
    setSub(next)
    toTop()
  }

  function go(next: WizardStart) {
    if (next.mode === 'surprise' || next.mode === 'empty') setSub(undefined)
    setBegin(next)
    setExtra([])
    setIdeaIndex(0)
    shown.current.clear()
    if (next.mode === 'empty') {
      setStudioStart({ garmentIds: [], nonce: Date.now(), empty: true })
      setStep('adjust')
    } else {
      setStep('ideas')
    }
    toTop()
  }

  function moreIdeas() {
    for (const look of allIdeas) shown.current.add(outfitKey(look.garments))
    for (const key of savedKeys) shown.current.add(key)
    const found = generateOutfitCandidates(garments, context, { ...options, skip: shown.current })
    setExtra((list) => [...list, ...found])
    // On the deck, straight to the first of the new ones.
    if (found.length) setIdeaIndex(allIdeas.length)
  }

  function choose(look: OutfitCandidate, name: string) {
    setStudioStart({ garmentIds: look.garments.map((garment) => garment.id), nonce: Date.now(), lockIds: startGarment ? [startGarment.id] : [], name })
    setStep('adjust')
    toTop()
  }

  const reached: Record<Step, boolean> = { start: true, ideas: begin.mode !== 'empty' && !editing, adjust: Boolean(studioStart) }
  const summary = begin.mode === 'style'
    ? [begin.occasion, begin.aesthetic].filter(Boolean).join(' · ')
    : begin.mode === 'garment' ? `Con ${startGarment ? garmentLabel(startGarment) : 'tu prenda'}` : `Elegidas por Molt para ${forWhen}`
  const shownIdea = Math.min(ideaIndex, Math.max(allIdeas.length - 1, 0))
  function ideaCard(index: number) {
    const look = allIdeas[index]!
    const name = names[index]!
    return (
      <button type="button" className="wizard-idea" onClick={() => choose(look, name)} aria-label={`${name}: ${look.garments.map(garmentLabel).join(', ')}`}>
        <OutfitCollage garments={look.garments} />
        <span className="wizard-idea-text">
          <strong>{name}</strong>
          <small>{fitLabel(look.score)}{index === 0 && ' · la que mejor encaja'}</small>
        </span>
      </button>
    )
  }
  // From the ideas, back to where they were begun: the plan, the garment, or the four ways (Molt's choice).
  const backFromIdeas = sub === 'style' ? 'Cambiar plan' : sub === 'garment' ? 'Cambiar prenda' : 'Cambiar cómo empezar'

  const planCard = ({ plan, icon, detail }: (typeof PLANS)[number]) => {
    const selected = occasion === plan
    const warning = planWarning(plan)
    const id = `wizard-plan-${PLANS.findIndex((item) => item.plan === plan)}`
    return (
      <button key={plan} type="button" className="plan-card" aria-pressed={selected} aria-labelledby={`${id}-name`} aria-describedby={`${id}-detail`} onClick={() => setOccasion(plan)}>
        <span className="plan-card-icon" aria-hidden="true"><HugeiconsIcon icon={icon} size={20} /></span>
        <span className="plan-card-text">
          <strong id={`${id}-name`}>{plan}</strong>
          <span id={`${id}-detail`}>{warning ? <em className="plan-card-warning">{warning}</em> : detail}</span>
        </span>
        {selected && <span className="plan-card-check" aria-hidden="true"><HugeiconsIcon icon={Tick02Icon} size={13} /></span>}
      </button>
    )
  }

  return (
    <div className="wizard">
      {!editing && (
        <ol className="wizard-steps" aria-label="Pasos">
          {STEPS.map(([id, label], index) => (
            <li key={id} data-state={step === id ? 'current' : STEPS.findIndex(([other]) => other === step) > index ? 'done' : 'pending'}>
              <button type="button" onClick={() => { if (id === 'start') setSub(undefined); setStep(id) }} disabled={!reached[id] || step === id} aria-current={step === id ? 'step' : undefined}>
                <span className="wizard-step-mark">{STEPS.findIndex(([other]) => other === step) > index ? <HugeiconsIcon icon={Tick02Icon} size={12} /> : index + 1}</span>{label}
              </button>
            </li>
          ))}
        </ol>
      )}

      {step === 'start' && !sub && (
        <section className="wizard-start" aria-labelledby="wizard-start-title">
          <h2 id="wizard-start-title" className="wizard-title">¿Cómo quieres empezar?</h2>
          <div className="wizard-options">
            <button type="button" className="wizard-option wizard-option-main" onClick={() => go({ mode: 'surprise' })}>
              <HugeiconsIcon icon={SparklesIcon} size={22} />
              <strong>Sorpréndeme</strong>
              <span>Molt te propone outfits para {forWhen}, con el tiempo y lo que llevas últimamente.</span>
            </button>
            <button type="button" className="wizard-option" onClick={() => openSub('style')}>
              <HugeiconsIcon icon={PaintBrush01Icon} size={22} />
              <strong>Por estilo</strong>
              <span>Elige el plan y, si quieres, una estética.</span>
            </button>
            <button type="button" className="wizard-option" onClick={() => openSub('garment')}>
              <HugeiconsIcon icon={ShirtIcon} size={22} />
              <strong>Desde una prenda</strong>
              <span>Elige una prenda y Molt monta los outfits alrededor.</span>
            </button>
            <button type="button" className="wizard-option" onClick={() => go({ mode: 'empty' })}>
              <HugeiconsIcon icon={DashboardSquareAddIcon} size={22} />
              <strong>Desde cero</strong>
              <span>Elige tú cada prenda, una a una.</span>
            </button>
          </div>
        </section>
      )}

      {step === 'start' && sub === 'style' && (
        <section className="wizard-sub style-screen" aria-labelledby="wizard-style-title">
          <button type="button" className="trip-back" onClick={() => openSub(undefined)}><HugeiconsIcon icon={ArrowLeft01Icon} size={16} />Cómo empezar</button>
          <header className="style-head">
            <h2 id="wizard-style-title" className="wizard-title">¿Para qué es?</h2>
            <p className="wizard-summary">Elige un plan y, si quieres, una estética. Molt monta las ideas con tu ropa.</p>
          </header>
          <div className="style-step">
            <h3><span className="style-step-number" aria-hidden="true">1</span>El plan</h3>
            <div className="plan-groups" role="group" aria-label="Plan">
              <div className="plan-grid">{PLANS.filter((item) => !WEATHER_PLANS.has(item.plan)).map(planCard)}</div>
              <p className="plan-caption">O según el tiempo</p>
              <div className="plan-grid plan-grid-weather">{PLANS.filter((item) => WEATHER_PLANS.has(item.plan)).map(planCard)}</div>
            </div>
          </div>
          {aesthetics.length > 0 && (
            <div className="style-step">
              <h3><span className="style-step-number" aria-hidden="true">2</span>La estética <small>opcional</small></h3>
              <p className="wizard-hint">{aesthetic ? `Cada idea lleva al menos una prenda de estética «${aesthetic}», y cuantas más, mejor.` : 'Sin estética, Molt combina por colores y por el plan.'}</p>
              <div className="choice-row" role="group" aria-label="Estética">
                <button type="button" className={`choice-chip ${aesthetic ? '' : 'selected'}`} aria-pressed={!aesthetic} onClick={() => setAesthetic('')}>Cualquiera</button>
                {aesthetics.map(({ name, count }) => (
                  <button key={name} type="button" className={`choice-chip ${aesthetic === name ? 'selected' : ''}`} aria-pressed={aesthetic === name} aria-label={`${name}, ${count} ${count === 1 ? 'prenda' : 'prendas'}`} onClick={() => setAesthetic(name)}>
                    {name}<span className="chip-count" aria-hidden="true">{count}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="style-go">
            <p className="style-go-summary" aria-live="polite"><strong>{occasion}</strong>{aesthetic ? ` · ${aesthetic}` : ' · cualquier estética'}</p>
            <button type="button" className="button button-dark" onClick={() => go({ mode: 'style', occasion, aesthetic })}>Ver ideas<HugeiconsIcon icon={ArrowRight01Icon} size={16} /></button>
          </div>
        </section>
      )}

      {step === 'start' && sub === 'garment' && (
        <section className="wizard-sub" aria-labelledby="wizard-garment-title">
          <button type="button" className="trip-back" onClick={() => openSub(undefined)}><HugeiconsIcon icon={ArrowLeft01Icon} size={16} />Cómo empezar</button>
          <h2 id="wizard-garment-title" className="wizard-title">¿Con qué prenda?</h2>
          <p className="wizard-summary">Molt monta los outfits alrededor de la que elijas.</p>
          <div className="choice-row" role="group" aria-label="Tipo de prenda">
            <button type="button" className={`choice-chip ${category ? '' : 'selected'}`} aria-pressed={!category} onClick={() => setCategory('')}>Todas</button>
            {garmentCategories.filter((value) => garments.some((garment) => garment.category === value)).map((value) => (
              <button key={value} type="button" className={`choice-chip ${category === value ? 'selected' : ''}`} aria-pressed={category === value} onClick={() => setCategory(value)}>{value}</button>
            ))}
          </div>
          <ul className="wizard-garments">
            {garments.filter((garment) => (!category || garment.category === category) && garment.availability !== 'laundry' && garment.availability !== 'unavailable').map((garment) => (
              <li key={garment.id}>
                <button type="button" className="picker-option" onClick={() => go({ mode: 'garment', garmentId: garment.id })} aria-label={`Empezar con ${garmentLabel(garment)}`}>
                  <span className="garment-tile"><GarmentThumbnail garment={garment} alt="" /></span>
                  <span className="picker-name">{garmentLabel(garment)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step === 'ideas' && (
        <section className="wizard-ideas" aria-labelledby="wizard-ideas-title">
          <div className="wizard-ideas-head">
            <div>
              <div className="wizard-ideas-day">
                <h2 id="wizard-ideas-title" className="wizard-title">Ideas para ti</h2>
                {dressDay.choosable && (
                  <span className="weather-days" role="group" aria-label="Día">
                    {(['Hoy', 'Mañana'] as const).map((label, index) => (
                      <button key={label} type="button" aria-pressed={dressDay.offset === index} onClick={() => dressDay.choose(index as 0 | 1)}>{label}</button>
                    ))}
                  </span>
                )}
              </div>
              <p className="wizard-summary">{summary}. Elige una para ajustarla y guardarla.</p>
            </div>
            <button type="button" className="trip-back" onClick={() => { setStep('start'); toTop() }}><HugeiconsIcon icon={ArrowLeft01Icon} size={16} />{backFromIdeas}</button>
          </div>
          {begin.mode === 'style' && begin.aesthetic && allIdeas.length > 0 && !allIdeas.some((look) => look.garments.some((garment) => garment.styles.includes(begin.aesthetic))) && (
            <p className="outfit-notice" role="status">Ahora no hay prendas de estética «{begin.aesthetic}» disponibles para este plan: estas son las ideas más cercanas.</p>
          )}
          {allIdeas.length === 0
            ? <p className="outfit-notice" role="status">{explainNoOutfits(garments, context)}</p>
            : phone
              ? (
                  <div className="wizard-deck">
                    <LookCarousel count={allIdeas.length} index={shownIdea} changed={false} onGo={setIdeaIndex}>
                      {ideaCard(shownIdea)}
                    </LookCarousel>
                    {allIdeas.length > 1 && <p className="studio-hint">Desliza para ver otras ideas. Toca la que te guste para ajustarla.</p>}
                  </div>
                )
              : (
                  <ul className="wizard-idea-grid">
                    {allIdeas.map((look, index) => (
                      <li key={outfitKey(look.garments)} style={{ animationDelay: `${Math.min(index, 8) * 50}ms` }}>{ideaCard(index)}</li>
                    ))}
                  </ul>
                )}
          {allIdeas.length > 0 && <button type="button" className="button button-outline wizard-more" onClick={moreIdeas}>Ver más ideas</button>}
        </section>
      )}

      {step === 'adjust' && studioStart && (
        <OutfitStudio
          key={studioStart.nonce}
          garments={garments}
          data={data}
          start={studioStart}
          initialOccasion={editing ? (OCCASIONS.find((item) => item === editing.occasion) ?? 'Diario') : planned}
          desiredStyle={begin.mode === 'style' ? begin.aesthetic : ''}
          manualTemperature={manualTemperature}
          forecast={forecast}
          dressDay={dressDay}
          onChanged={onChanged}
          onAvailabilityChange={onAvailabilityChange}
          onShowSaved={onShowSaved}
          editing={editing}
          onCreateNew={onCreateNew}
        />
      )}
    </div>
  )
}
