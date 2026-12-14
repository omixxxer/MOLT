import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createOutfitRecord, generateOutfitCandidates, outfitKey, scoreOutfit, seasonOfDate, type OutfitContext } from '../../outfits/outfitGenerator'
import { forgottenGarments, localDay, missingForOutfits, wardrobeGaps, wardrobeStats } from '../../stats/wardrobeStats'
import { loadWearHistory, logWear } from '../../stats/wearLog'
import type { Garment } from '../../types/domain'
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
import { readPlannedOutfit, savePlannedOutfit, type PlannedOutfit } from './plannedOutfit'

/** «Primeros pasos» hidden by hand (a convenience of this browser only: without storage it is offered again). */
const FIRST_STEPS_KEY = 'molt-first-steps-hidden'
const dateFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })
/**
 * The day Inicio dresses for. In the morning only today, for whoever is about to leave home; from midday, today with
 * «Hoy / Mañana» to look ahead; from 22:00, only tomorrow, as whoever looks at night is getting the next day's
 * clothes ready (not earlier: someone going out to dinner late still dresses for today).
 */
const MIDDAY_HOUR = 13
/** Ideas to choose from: a few, so Inicio still decides for you and does not become a second Outfits. */
const PROPOSALS = 3
const EVENING_HOUR = 22

/** The time, kept current while the page stays open (a phone wakes it the next morning); to the hour is enough. */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const hour = (date: Date) => `${localDay(date)} ${date.getHours()}`
    const tick = () => setNow((current) => {
      const next = new Date()
      return hour(next) === hour(current) ? current : next
    })
    const timer = window.setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}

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
  const now = useNow()
  const empty = !loading && garments.length === 0
  const [plan, setPlan] = useState<PlannedOutfit | undefined>(() => readPlannedOutfit())
  // Between midday and the evening, the day chosen with «Hoy / Mañana» (which lasts until the day changes).
  const [chosen, setChosen] = useState<{ on: string; offset: 0 | 1 }>()

  const reload = useCallback(async () => {
    const [outfitData, wearHistory] = await Promise.all([loadOutfitData(), loadWearHistory()])
    setData(outfitData)
    setHistory(wearHistory)
  }, [])

  useEffect(() => {
    reload().catch(() => setError('No se pudo abrir tu historial.'))
  }, [reload])

  const today = localDay(now)
  const hour = now.getHours()
  const choosable = hour >= MIDDAY_HOUR && hour < EVENING_HOUR
  const offset = hour >= EVENING_HOUR ? 1 : choosable && chosen?.on === today ? chosen.offset : 0
  const tomorrow = offset === 1
  const target = useMemo(() => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, 12), [now, offset])
  const targetDay = localDay(target)
  const { setOffset: setForecastOffset } = forecast
  useEffect(() => setForecastOffset(offset), [offset, setForecastOffset])
  // Only that day's weather: while tomorrow's arrives, the season.
  const weather = forecast.day?.date === targetDay ? forecast.day : undefined
  const entries = useMemo(() => history?.entries ?? [], [history])
  const wornToday = entries.find((entry) => entry.day === today)
  const worn = tomorrow ? undefined : wornToday
  // The outfit prepared for this day, while all its garments are still in the wardrobe.
  const planned = useMemo(() => {
    if (plan?.day !== targetDay) return undefined
    const found = plan.garmentIds.map((id) => garments.find((garment) => garment.id === id)).filter((garment): garment is Garment => Boolean(garment))
    return found.length === plan.garmentIds.length ? found : undefined
  }, [garments, plan, targetDay])
  // The prepared outfit alone; if none, a few ideas, the first for today the same Outfits opens with (as long as the
  // plan there has not changed) and the others as different from it as the wardrobe allows.
  const proposals = useMemo(() => {
    if (!history || worn || !garments.length) return []
    const context: OutfitContext = { occasion: 'Diario', season: seasonOfDate(target), ...weatherContext(weather) }
    const options = { preferences: data.preferences, feedback: data.feedback, wear: data.wear, seed: targetDay }
    if (planned) return [{ candidate: scoreOutfit(planned, context, options), context, planned: true }]
    return generateOutfitCandidates(garments, context, { ...options, limit: PROPOSALS }).map((candidate) => ({ candidate, context, planned: false }))
  }, [data, garments, history, planned, target, targetDay, weather, worn])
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

  async function wearProposal() {
    if (!proposal || tomorrow) return
    setError('')
    try {
      const key = outfitKey(proposal.candidate.garments)
      const known = data.outfits.find((outfit) => [...outfit.garmentIds].sort().join('|') === key)
      await logWear(known ?? createOutfitRecord(proposal.candidate, proposal.context))
      if (plan?.day === today) changePlan(undefined)
      await reload()
    } catch {
      setError('No se pudo guardar el outfit en este dispositivo.')
    }
  }

  function changePlan(next: PlannedOutfit | undefined) {
    savePlannedOutfit(next)
    setPlan(next)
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
      detail: 'Con «Me lo pongo hoy» el outfit pasa al calendario, y Molt aprende de lo que eliges para proponerte mejor.',
      done: entries.length > 0,
      action: proposal && !tomorrow
        ? { label: 'Me lo pongo hoy', run: () => void wearProposal() }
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
        {/* While someone is starting out; afterwards the tour is in Armario → Datos, and in the example, its banner. */}
        {!empty && !isDemo() && Boolean(history) && stepsPending && <DemoButton />}
      </div>

      {error && <p className="form-error" role="alert">{error}</p>}

      {empty && <Welcome onAdd={onNavigate} />}
      {firstStepsVisible && <FirstSteps steps={firstSteps} onHide={hideFirstSteps} footer={!firstSteps[1]!.done && <><span>¿Quieres ver antes cómo queda?</span><DemoButton className="studio-link" /></>} />}

      {garments.length > 0 && <WeatherBar forecast={forecast} dayLabel={tomorrow ? 'Mañana' : undefined} />}
      {garments.length > 0 && history && (
        <div className="home-layout">
          <section className="home-today" aria-label="Outfit del día">
            {/* Only today in the morning, only tomorrow from 22:00, and both to choose from in between. */}
            <div className="home-today-head">
              <h2>{worn ? 'Hoy llevas' : tomorrow ? 'Para mañana' : 'Para hoy'}</h2>
              {choosable && (
                <span className="weather-days" role="group" aria-label="Día">
                  {(['Hoy', 'Mañana'] as const).map((label, index) => (
                    <button key={label} type="button" aria-pressed={offset === index} onClick={() => setChosen({ on: today, offset: index as 0 | 1 })}>{label}</button>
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
                      <p className="home-today-why" role="status">{tomorrow ? 'Preparado. Mañana lo tendrás aquí para apuntarlo.' : 'Lo dejaste preparado ayer.'}</p>
                    )}
                    {!worn && proposal && !proposal.planned && proposal.candidate.explanation.length > 0 && (
                      <p className="home-today-why">{proposal.candidate.explanation.slice(0, 2).join(' · ')}</p>
                    )}
                    <div className="outfit-actions home-actions">
                      {!worn && !tomorrow && <StarButton onClick={() => void wearProposal()}>Me lo pongo hoy</StarButton>}
                      {tomorrow && proposal && !proposal.planned && (
                        <StarButton onClick={() => changePlan({ day: targetDay, garmentIds: proposal.candidate.garments.map((garment) => garment.id) })}>Me lo pongo mañana</StarButton>
                      )}
                      <button
                        type="button"
                        className="button button-outline"
                        onClick={() => worn || !proposal ? onNavigate('outfits') : onAdjust({ garmentIds: proposal.candidate.garments.map((garment) => garment.id), name: shownName })}
                      >
                        {worn ? 'Crear otro' : 'Ver y ajustar'}
                      </button>
                      {!worn && proposal?.planned && <button type="button" className="studio-link" onClick={() => changePlan(undefined)}>Quitar lo preparado</button>}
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
