import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Refresh01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { createOutfitRecord, generateOutfitCandidates, outfitKey, scoreOutfit, seasonOfDate, type OutfitContext } from '../../outfits/outfitGenerator'
import { ideaKeys, loadSeenIdeas, saveSeenIdeas, type SeenIdeas } from '../../outfits/seenIdeas'
import { forgottenGarments, missingForOutfits, wardrobeGaps, wardrobeStats } from '../../stats/wardrobeStats'
import { loadWearHistory } from '../../stats/wearLog'
import { removePlan, wearAround, wearOn } from '../../stats/plans'
import { useDressDay } from '../../outfits/dayBands'
import WearDayPicker, { dayName } from '../outfits/WearDayPicker'
import type { Garment, Outfit } from '../../types/domain'
import { GarmentThumbnail } from '../GarmentPhoto'
import { garmentLabel } from '../OutfitBoard'
import LookCarousel from '../outfits/LookCarousel'
import OutfitCollage from '../outfits/OutfitCollage'
import { outfitName } from '../../outfits/outfitNames'
import { emptyOutfitData, loadOutfitData, type OutfitData } from '../outfits/outfitData'
import { weatherContext } from '../../weather/openMeteo'
import { useDayForecast } from '../../weather/useDayForecast'
import WeatherBar from '../weather/WeatherBar'
import FirstSteps, { type FirstStep } from './FirstSteps'
import Welcome, { type AddWay } from './Welcome'
import { isDemo } from '../../demo/demoMode'
import { DemoButton } from '../demo/DemoMode'
import StarButton from '../StarButton'

/** «Primeros pasos» hidden by hand (a convenience of this browser only: without storage it is offered again). */
const FIRST_STEPS_KEY = 'molt-first-steps-hidden'
const dateFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })
/** Ideas to choose from: a few, so Inicio still decides for you and does not become a second Outfits. */
const PROPOSALS = 3

function greeting(hour: number) {
  return hour < 6 ? 'Buenas noches' : hour < 13 ? 'Buenos días' : hour < 21 ? 'Buenas tardes' : 'Buenas noches'
}

function firstStepsHidden() {
  try {
    return localStorage.getItem(FIRST_STEPS_KEY) === '1'
  } catch {
    return false
  }
}

interface HomeScreenProps {
  garments: Garment[]
  loading: boolean
  onNavigate: (page: 'batch' | 'outfits' | 'history' | 'packing' | 'wardrobe' | AddWay) => void
  onOpenGarment: (garment: Garment) => void
  /** «Ver y ajustar»: the idea being looked at, in Outfits' studio. */
  onAdjust: (look: { garmentIds: string[]; name: string }) => void
}

/**
 * Where the app opens. Empty, a welcome with the one first step (adding garments); then «Primeros pasos» until the
 * first outfit is worn; and always today's outfit and how the wardrobe is being used. While starting out, a guided
 * tour over an example wardrobe.
 */
export default function HomeScreen({ garments, loading, onNavigate, onOpenGarment, onAdjust }: HomeScreenProps) {
  const [data, setData] = useState<OutfitData>(emptyOutfitData)
  const [history, setHistory] = useState<Awaited<ReturnType<typeof loadWearHistory>>>()
  const [stepsHidden, setStepsHidden] = useState(firstStepsHidden)
  const [error, setError] = useState('')
  const forecast = useDayForecast()
  // The day it dresses for, by the hour (see dayBands): today, «Hoy / Mañana» from 13:00, tomorrow from 22:00.
  const { now, today, choosable, offset, tomorrow, target, targetDay, choose } = useDressDay()
  const empty = !loading && garments.length === 0
  const [message, setMessage] = useState('')
  /** The ideas passed over with «Otras ideas», by day: kept, so coming back to Inicio does not bring them again. */
  const [seen, setSeen] = useState<SeenIdeas>(loadSeenIdeas)

  const reload = useCallback(async () => {
    const [outfitData, wearHistory] = await Promise.all([loadOutfitData(), loadWearHistory()])
    setData(outfitData)
    setHistory(wearHistory)
  }, [])

  useEffect(() => {
    reload().catch(() => setError('No se pudo abrir tu historial.'))
  }, [reload])

  const plan = data.plans.find((entry) => entry.day === targetDay)
  const { setOffset: setForecastOffset } = forecast
  useEffect(() => setForecastOffset(offset), [offset, setForecastOffset])
  // Only that day's weather: while tomorrow's arrives, the season.
  const weather = forecast.day?.date === targetDay ? forecast.day : undefined
  const entries = useMemo(() => history?.entries ?? [], [history])
  const wornToday = entries.find((entry) => entry.day === today)
  const worn = tomorrow ? undefined : wornToday
  // The outfit prepared for this day, while all its garments are still in the wardrobe.
  const planned = useMemo(() => {
    if (!plan) return undefined
    const found = plan.garmentIds.map((id) => garments.find((garment) => garment.id === id)).filter((garment): garment is Garment => Boolean(garment))
    return found.length === plan.garmentIds.length ? found : undefined
  }, [garments, plan, targetDay])
  // The prepared outfit alone; if none, a few ideas, the first for today the same Outfits opens with (as long as the
  // plan there has not changed) and the others as different from it as the wardrobe allows.
  const context = useMemo<OutfitContext>(() => ({ occasion: 'Diario', season: seasonOfDate(target), ...weatherContext(weather) }), [target, weather])
  const options = useMemo(() => ({ preferences: data.preferences, feedback: data.feedback, wear: wearAround(data.wear, data.plans, targetDay), seed: targetDay }), [data, targetDay])
  const proposals = useMemo(() => {
    if (!history || worn || !garments.length) return []
    if (planned) return [{ candidate: scoreOutfit(planned, context, options), context, planned: true }]
    const ideas = (skip?: Set<string>) => generateOutfitCandidates(garments, context, { ...options, skip, limit: PROPOSALS })
    const passed = seen[targetDay]
    // With all of them passed over (a garment gone to the wash since), the first ones again rather than none.
    const fresh = passed ? ideas(new Set(passed)) : []
    return (fresh.length ? fresh : ideas()).map((candidate) => ({ candidate, context, planned: false }))
  }, [context, garments, history, options, planned, seen, targetDay, worn])
  // The idea being looked at, for that day; back to the first when the day changes.
  const [looking, setLooking] = useState<{ day: string; index: number }>()
  const shown = looking?.day === targetDay && looking.index < proposals.length ? looking.index : 0
  const proposal = proposals[shown]
  const shownGarments = worn
    ? worn.garmentIds.map((id) => garments.find((garment) => garment.id === id)).filter((garment): garment is Garment => Boolean(garment))
    : proposal?.candidate.garments ?? []
  const shownName = useMemo(() => {
    if (!shownGarments.length) return ''
    const saved = worn?.outfitId ? data.outfits.find((outfit) => outfit.id === worn.outfitId)?.name : undefined
    return saved || outfitName(shownGarments, { occasion: proposal?.context.occasion ?? 'Diario', date: target })
  }, [data.outfits, proposal, shownGarments, target, worn])
  const month = useMemo(() => wardrobeStats(garments, entries, 30, now), [garments, entries, now])
  const forgotten = useMemo(() => entries.length ? forgottenGarments(garments, entries, now).slice(0, 4) : [], [garments, entries, now])
  const gap = useMemo(() => wardrobeGaps(garments, now)[0], [garments, now])
  const missing = useMemo(() => missingForOutfits(garments), [garments])

  /** The outfit being looked at as a stored outfit: the one with these garments, or a new record. */
  function proposalOutfit(): Outfit | undefined {
    if (!proposal) return undefined
    const key = outfitKey(proposal.candidate.garments)
    return data.outfits.find((outfit) => [...outfit.garmentIds].sort().join('|') === key) ?? createOutfitRecord(proposal.candidate, proposal.context)
  }

  /** «Me lo pongo» on a day: today or a day gone, recorded; a coming day, planned. */
  async function wearProposal(day: string) {
    const outfit = proposalOutfit()
    if (!outfit) return
    setError('')
    setMessage('')
    try {
      await wearOn(outfit, day, today)
      if (day > today && day !== targetDay) setMessage(`Planificado para ${dayName(day, today)}. Lo verás en el calendario.`)
      if (day < today) setMessage(`Apuntado ${dayName(day, today)} en el calendario.`)
      await reload()
    } catch {
      setError('No se pudo guardar el outfit en este dispositivo.')
    }
  }

  /** «Otras ideas»: others than the ones passed over that day; once all have been seen, round again. */
  function otherIdeas() {
    const current = proposals.flatMap(({ candidate }) => ideaKeys(candidate.garments))
    const more = (skip: string[]) => generateOutfitCandidates(garments, context, { ...options, skip: new Set(skip), limit: 1 }).length > 0
    const passed = [...new Set([...(seen[targetDay] ?? []), ...current])]
    setMessage('')
    let next = passed
    if (!more(passed)) {
      if (!more(current)) {
        setMessage('No hay más combinaciones con la ropa que tienes disponible.')
        return
      }
      next = current
      setMessage('Ya has visto todas las ideas: vuelven a salir desde el principio.')
    }
    const all = { ...seen, [targetDay]: next }
    setSeen(all)
    saveSeenIdeas(all, today)
    setLooking(undefined)
  }

  async function dropPlan() {
    if (!plan) return
    try {
      await removePlan(plan)
      await reload()
    } catch {
      setError('No se pudo quitar lo preparado.')
    }
  }

  function hideFirstSteps() {
    setStepsHidden(true)
    try {
      localStorage.setItem(FIRST_STEPS_KEY, '1')
    } catch {
      // Without storage the steps are simply offered again next time.
    }
  }

  const count = garments.length
  const firstSteps: FirstStep[] = [
    {
      title: 'Añade ropa para tu primer outfit',
      detail: missing
        ? `Tienes ${count} ${count === 1 ? 'prenda' : 'prendas'}. Falta ${missing} para que Molt pueda combinar.`
        : 'Ya puedes combinar.',
      done: !missing,
      action: { label: 'Añadir prendas', run: () => onNavigate('batch') }
    },
    {
      title: 'Crea tu primer outfit',
      detail: 'En Outfits, «Crear outfit» te propone ideas con tu ropa: elige una, ajústala a tu gusto y guárdala.',
      done: data.outfits.length > 0 || entries.length > 0,
      action: { label: 'Crear outfit', run: () => onNavigate('outfits') }
    },
    {
      title: 'Apunta lo que llevas hoy',
      detail: 'Con «Me lo pongo» el outfit pasa al calendario, y Molt aprende de lo que eliges para proponerte mejor.',
      done: entries.length > 0,
      action: proposal && !tomorrow
        ? { label: 'Me lo pongo hoy', run: () => void wearProposal(today) }
        : { label: 'Ir a Outfits', run: () => onNavigate('outfits') }
    }
  ]
  const stepsPending = firstSteps.some((step) => !step.done)
  // Seen unfinished on this visit: finishing them here shows the last tick and a word of congratulation.
  const sawPending = useRef(false)
  if (history && !empty && stepsPending) sawPending.current = true
  const firstStepsVisible = !isDemo() && !empty && Boolean(history) && !stepsHidden && (stepsPending || sawPending.current)

  return (
    <section className="feature-screen home" aria-labelledby="home-title">
      <div className="home-heading">
        <div>
          <h1 id="home-title">{empty ? 'Te damos la bienvenida' : greeting(now.getHours())}<span>.</span></h1>
          <p className="page-intro">{empty ? 'Molt crea outfits con tu propia ropa. Empieza por lo que ya tienes en el armario.' : dateFormat.format(now)}</p>
        </div>
        {/* While someone is starting out; afterwards the tour is in Ajustes → Ayuda, and in the example, its banner. */}
        {!empty && !isDemo() && Boolean(history) && stepsPending && <DemoButton />}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="outfit-notice" role="status">{message}</p>}

      {empty && <Welcome onAdd={onNavigate} />}
      {firstStepsVisible && <FirstSteps steps={firstSteps} onHide={hideFirstSteps} footer={!firstSteps[1]!.done && <><span>¿Quieres ver antes cómo queda?</span><DemoButton className="studio-link" /></>} />}

      {garments.length > 0 && <WeatherBar forecast={forecast} dayLabel={tomorrow ? 'Mañana' : undefined} />}
      {garments.length > 0 && history && (
        <div className="home-layout">
          <section className="home-today" aria-label="Outfit del día">
            {/* Only today in the morning, only tomorrow from 22:00, and both to choose from in between. */}
            <div className="home-today-head">
              <h2>{worn ? 'Hoy llevas' : tomorrow ? 'Para mañana' : 'Para hoy'}</h2>
              {!worn && proposal && !proposal.planned && (
                <button type="button" className="home-more-ideas" onClick={otherIdeas}>
                  <HugeiconsIcon icon={Refresh01Icon} size={14} aria-hidden="true" />Otras ideas
                </button>
              )}
              {choosable && (
                <span className="weather-days" role="group" aria-label="Día">
                  {(['Hoy', 'Mañana'] as const).map((label, index) => (
                    <button key={label} type="button" aria-pressed={offset === index} onClick={() => choose(index as 0 | 1)}>{label}</button>
                  ))}
                </span>
              )}
            </div>
            {shownGarments.length > 0 ? (
              <>
                {/* The outfit as a collage, with its name and what to do: the garments are in the picture, not listed. */}
                <div className="home-today-look">
                  {/* A few ideas to swipe between, or tap the arrows and dots; what is worn or prepared, alone. */}
                  <LookCarousel count={worn ? 1 : proposals.length} index={shown} changed={false} onGo={(index) => setLooking({ day: targetDay, index })}>
                    <OutfitCollage garments={shownGarments} />
                  </LookCarousel>
                  <div className="home-today-info">
                    <p className="home-today-name">{shownName}</p>
                    {!worn && proposal?.planned && (
                      <p className="home-today-why" role="status">{tomorrow ? 'Preparado. Mañana lo tendrás aquí para confirmarlo.' : 'Lo dejaste preparado para hoy.'}</p>
                    )}
                    {!worn && proposal && !proposal.planned && proposal.candidate.explanation.length > 0 && (
                      <p className="home-today-why">{proposal.candidate.explanation.slice(0, 2).join(' · ')}</p>
                    )}
                    <div className="outfit-actions home-actions">
                      {/* Asks the day each time; the one it is for by the hour comes first. Prepared for tomorrow, nothing to do yet. */}
                      {!worn && proposal && !(tomorrow && proposal.planned) && (
                        <WearDayPicker
                          suggested={targetDay}
                          today={today}
                          onChoose={wearProposal}
                          trigger={(props) => <StarButton {...props}>Me lo pongo</StarButton>}
                        />
                      )}
                      <button
                        type="button"
                        className="button button-outline"
                        onClick={() => worn || !proposal ? onNavigate('outfits') : onAdjust({ garmentIds: proposal.candidate.garments.map((garment) => garment.id), name: shownName })}
                      >
                        {worn ? 'Crear otro' : 'Ver y ajustar'}
                      </button>
                      {!worn && proposal?.planned && <button type="button" className="studio-link" onClick={() => void dropPlan()}>Quitar lo preparado</button>}
                    </div>
                  </div>
                </div>
              </>
            ) : history && (
              <>
                <p className="calendar-empty">{missing
                  ? `Aún no se puede crear un outfit: falta ${missing}, o un vestido.`
                  : `${tomorrow ? 'Para mañana' : 'Hoy'} no sale ninguna propuesta con lo que hay disponible. Prueba en Outfits con otra ocasión.`}</p>
                <button type="button" className="button button-dark" onClick={() => onNavigate('batch')}>Añadir prendas</button>
              </>
            )}
          </section>

          <aside className="home-side">
            <button type="button" className="home-stats" onClick={() => onNavigate('history')} aria-label={`Ver el historial: ${month.daysLogged} ${month.daysLogged === 1 ? 'día apuntado' : 'días apuntados'} y ${month.usedGarments} de ${garments.length} prendas usadas en 30 días`}>
              <span className="home-stats-title">Últimos 30 días</span>
              <span className="stat-tile"><strong>{month.daysLogged}</strong><span>{month.daysLogged === 1 ? 'día apuntado' : 'días apuntados'}</span></span>
              <span className="stat-tile"><strong>{month.usedGarments} de {garments.length}</strong><span>prendas usadas</span></span>
            </button>

            {forgotten.length > 0 && (
              <section className="home-forgotten">
                <h2>Te esperan en el armario</h2>
                <ul>
                  {forgotten.map(({ garment }) => (
                    <li key={garment.id}>
                      <button type="button" className="garment-tile" onClick={() => onOpenGarment(garment)} aria-label={garmentLabel(garment)} title={garmentLabel(garment)}>
                        <GarmentThumbnail garment={garment} alt="" />
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {gap && (
              <section className="home-gap">
                <h2>Te falta</h2>
                <p><strong>{gap.title}.</strong> {gap.detail}</p>
              </section>
            )}

            <div className="home-links">
              <button type="button" className="button button-outline" onClick={() => onNavigate('batch')}>Añadir prendas</button>
              <button type="button" className="button button-outline" onClick={() => onNavigate('packing')}>Preparar una maleta</button>
            </div>
          </aside>
        </div>
      )}
    </section>
  )
}
