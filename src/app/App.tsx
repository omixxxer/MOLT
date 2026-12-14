import EmptyState from '../components/EmptyState'
import { pageIcons } from '../components/pageIcons'
import { CheckmarkSquare02Icon, Search01Icon, Settings02Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { lazy, Suspense, useCallback, useEffect, useMemo, useState, type MouseEvent, type ReactNode } from 'react'
import { pageFromHash, usePageHistory } from './backNavigation'
import { garmentRepository } from '../db/garmentRepository'
import { requestPersistentStorage } from '../db/storageHealth'
import GarmentCard from '../components/GarmentCard'
import ErrorBoundary from '../components/ErrorBoundary'
import MoltMark from '../components/MoltMark'
import PillNav from '../components/PillNav.jsx'
import WardrobeData from '../components/WardrobeData'
import { useDriveSync } from '../cloud/useDriveSync'
import { garmentCategories, type Garment, type GarmentWithPhotos } from '../types/domain'
import { reloadThumbnails } from '../components/useGarmentImages'
import { ClickSpark, Counter, GradualBlur, LatticeLoader } from '../components/reactBits'
import { DemoAddNotice, DemoBanner, DemoButton } from '../components/demo/DemoMode'
import { isDemo, takeAfterDemo, takeTourRequest } from '../demo/demoMode'
import type { TourPage } from '../components/demo/GuidedTour'
import StarButton from '../components/StarButton'
import UpdateNotice from '../components/UpdateNotice'
import { SHARED_PARAM, takeSharedPhotos } from '../sharedPhotos'
import SelectionBar from '../components/wardrobe/SelectionBar'
import { askConfirm } from '../components/confirmDialog'

type Page = 'home' | 'wardrobe' | 'add' | 'batch' | 'look' | 'outfits' | 'history' | 'packing' | 'settings'

// Loaded when first needed, so the wardrobe opens without them: the form and the detail bring the analyser,
// Outfits and Maleta their own screens, and the animated background its WebGL library.
const GarmentForm = lazy(() => import('../components/GarmentForm'))
const LookImport = lazy(() => import('../components/LookImport'))
const BatchImport = lazy(() => import('../components/BatchImport'))
const BatchReturn = lazy(() => import('../components/batchImport/BatchReturn'))
const GarmentDetailPanel = lazy(() => import('../components/GarmentDetailPanel'))
const OutfitGenerator = lazy(() => import('../components/OutfitGenerator'))
const TripPlanner = lazy(() => import('../components/TripPlanner'))
const HomeScreen = lazy(() => import('../components/home/HomeScreen'))
const WearHistory = lazy(() => import('../components/history/WearHistory'))
const PatternWaves = lazy(() => import('../components/PatternWaves.jsx'))
const GuidedTour = lazy(() => import('../components/demo/GuidedTour'))
const SettingsScreen = lazy(() => import('../components/settings/SettingsScreen'))

function ScreenLoader() {
  return <div className="loading-state"><LatticeLoader label="Cargando" pattern="ripple" fontSize={13} showTimer={false} /></div>
}

type PillItem = {
  label: string
  href: string
  icon: ReactNode
}

const navIcon = (page: keyof typeof pageIcons) => (
  <span className="pill-nav__icon" aria-hidden="true"><HugeiconsIcon icon={pageIcons[page]} size={18} strokeWidth={2} /></span>
)

const navigation: PillItem[] = [
  { label: 'Inicio', href: '#inicio', icon: navIcon('inicio') },
  { label: 'Armario', href: '#armario', icon: navIcon('armario') },
  { label: 'Outfits', href: '#outfits', icon: navIcon('outfits') },
  { label: 'Historial', href: '#historial', icon: navIcon('historial') },
  { label: 'Maleta', href: '#maleta', icon: navIcon('maleta') }
]

const pageHrefs: Record<Page, string> = {
  home: '#inicio',
  history: '#historial',
  wardrobe: '#armario',
  add: '#armario',
  batch: '#armario',
  look: '#armario',
  outfits: '#outfits',
  packing: '#maleta',
  settings: '#ajustes'
}

/** The address of each page, so reloading opens it again. */
const pageAddresses: Record<Page, string> = { ...pageHrefs, add: '#anadir', batch: '#anadir-varias', look: '#anadir-look' }

// Where the wardrobe is kept. Processing and the optional copies are told apart in the privacy page.
const localStorageMessage = 'Tu armario se guarda en este navegador. Las fotos se analizan aquí.'

function getGarmentLabel(garment: Garment) {
  return garment.name.trim() || garment.subcategory || garment.category
}

type AddPage = 'add' | 'batch' | 'look'
const isAddPage = (page: Page): page is AddPage => page === 'add' || page === 'batch' || page === 'look'
/** The way of adding used last: «＋ Añadir prendas» opens it again (a convenience of this browser only). */
const LAST_ADD_KEY = 'molt-last-add-mode'

function lastAddPage(): AddPage {
  try {
    const stored = localStorage.getItem(LAST_ADD_KEY) as Page | null
    return stored && isAddPage(stored) ? stored : 'add'
  } catch {
    return 'add'
  }
}

function App() {
  // Coming out of the example from the tour's last step: straight to adding garments.
  const [page, setPage] = useState<Page>(() => takeAfterDemo() ?? pageFromHash(pageAddresses) ?? 'home')
  usePageHistory({ page, hashes: pageAddresses, onPage: setPage, passing: isAddPage })
  useEffect(() => {
    if (!isAddPage(page)) return
    try { localStorage.setItem(LAST_ADD_KEY, page) } catch { /* private window: it opens «Una prenda» next time */ }
  }, [page])
  const [garments, setGarments] = useState<Garment[]>([])
  const [displayCount, setDisplayCount] = useState(40)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedGarment, setSelectedGarment] = useState<Garment | null>(null)
  const [search, setSearch] = useState('')
  const [categoryFilter, setCategoryFilter] = useState('Todas')
  const [reducedMotion, setReducedMotion] = useState(false)
  const [lookMessage, setLookMessage] = useState('')
  const [outfitAround, setOutfitAround] = useState<{ id: string; nonce: number }>()
  // The idea seen in Inicio, to adjust in Outfits' studio.
  const [outfitLook, setOutfitLook] = useState<{ garmentIds: string[]; name: string; nonce: number }>()
  // Choosing several garments to act on them at once; undefined while not choosing.
  const [chosen, setChosen] = useState<Set<string>>()
  const [chosenBusy, setChosenBusy] = useState(false)
  // Photos shared to Molt from another app (src/sharedPhotos.ts): one opens «Una prenda» with it, several «Varias
  // prendas»; a shared link with no photo is told to share the photo. Taken once, and the address is cleaned.
  const [sharedPhotos, setSharedPhotos] = useState<File[]>()
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    if (!params.has(SHARED_PARAM)) return
    window.history.replaceState(window.history.state, '', window.location.pathname + window.location.hash)
    void takeSharedPhotos().then((files) => {
      if (files.length === 1) {
        setSharedPhotos(files)
        setPage('add')
      } else if (files.length > 1) {
        void import('../components/batchImport/batchQueue').then(({ addPhotos }) => addPhotos(files, true))
        setPage('batch')
      } else {
        setPage('wardrobe')
        setLookMessage('No ha llegado ninguna foto. Desde la tienda o la galería, comparte la imagen (no el enlace) con Molt.')
      }
    })
  }, [])
  // Used once: coming back to Outfits later does not start around that garment again.
  useEffect(() => {
    if (page !== 'outfits') {
      setOutfitAround(undefined)
      setOutfitLook(undefined)
    }
  }, [page])
  // Leaving the wardrobe ends the choosing.
  useEffect(() => {
    if (page !== 'wardrobe') setChosen(undefined)
  }, [page])
  // Lives here, not in the wardrobe screen, so automatic Drive saves also follow changes made in Outfits.
  const drive = useDriveSync()

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updatePreference = () => setReducedMotion(preference.matches)
    updatePreference()
    preference.addEventListener('change', updatePreference)
    return () => preference.removeEventListener('change', updatePreference)
  }, [])

  const refreshGarments = useCallback(async () => {
    const list = await garmentRepository.list()
    setGarments(list)
    return list
  }, [])

  /** Cut-out thumbnails saved as JPEGs on white are remade with their transparency, in the background. */
  const upgradeThumbnails = useCallback((list: Garment[]) => {
    void import('../db/thumbnailUpgrade')
      .then(({ upgradeCutoutThumbnails }) => upgradeCutoutThumbnails(list))
      .then((changed) => { if (changed) reloadThumbnails() })
      .catch((error: unknown) => console.warn('No se pudieron rehacer las miniaturas:', error))
  }, [])

  const demo = isDemo()
  const [leavingDemo, setLeavingDemo] = useState(false)
  const [tourOpen, setTourOpen] = useState(() => demo && takeTourRequest())
  const exitDemo = useCallback((then?: 'batch') => {
    setTourOpen(false)
    setLeavingDemo(true)
    // Loaded when needed: it brings the example garments with it.
    void import('../demo/demoWardrobe').then(({ leaveDemo }) => leaveDemo(undefined, then))
  }, [])
  const tourNavigate = useCallback((next: TourPage) => {
    setSelectedGarment(null)
    setPage(next)
  }, [])

  useEffect(() => {
    // The example database is filled the first time it is opened; the real one is never opened in the example.
    const ready = demo ? import('../demo/demoWardrobe').then(({ seedDemo }) => seedDemo()) : Promise.resolve()
    void ready
      .then(refreshGarments)
      .then(upgradeThumbnails)
      .catch(() => setError('No se pudo abrir el armario. Comprueba el almacenamiento de este navegador.'))
      .finally(() => setLoading(false))
  }, [demo, refreshGarments, upgradeThumbnails])

  const afterImport = useCallback(async () => {
    upgradeThumbnails(await refreshGarments())
  }, [refreshGarments, upgradeThumbnails])

  // Only once there is something to protect: some browsers ask the user, and an empty app has no reason to.
  const hasGarments = garments.length > 0
  useEffect(() => {
    if (hasGarments) void requestPersistentStorage()
  }, [hasGarments])

  const visibleGarments = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase('es')
    return garments.filter((garment) => {
      const searchableText = [garment.code, garment.name, garment.subcategory, garment.brand, ...garment.colors]
        .filter(Boolean)
        .join(' ')
        .toLocaleLowerCase('es')
      return (!normalizedSearch || searchableText.includes(normalizedSearch))
        && (categoryFilter === 'Todas' || garment.category === categoryFilter)
    })
  }, [categoryFilter, garments, search])

  // Only what the search and the category show is acted on: a garment chosen and then filtered out is left alone.
  const chosenGarments = useMemo(() => chosen ? visibleGarments.filter((garment) => chosen.has(garment.id)) : [], [chosen, visibleGarments])

  const toggleChosen = useCallback((id: string) => {
    setChosen((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  async function actOnChosen(act: (garments: Garment[]) => Promise<string | undefined>) {
    if (!chosenGarments.length) return
    setError('')
    setChosenBusy(true)
    try {
      const message = await act(chosenGarments)
      if (message === undefined) return
      await refreshGarments()
      setChosen(undefined)
      setLookMessage(message)
    } catch {
      setError('No se pudieron cambiar las prendas elegidas. Inténtalo de nuevo.')
    } finally {
      setChosenBusy(false)
    }
  }

  const prendas = (count: number) => `${count} ${count === 1 ? 'prenda' : 'prendas'}`

  const setChosenAvailability = (availability: 'laundry' | 'available') => actOnChosen(async (list) => {
    const changing = list.filter((garment) => (garment.availability ?? 'available') !== availability)
    if (changing.length) await garmentRepository.updateMany(changing.map((garment) => ({ ...garment, availability })))
    return availability === 'laundry'
      ? `${prendas(list.length)} en la lavadora: no ${list.length === 1 ? 'saldrá' : 'saldrán'} en los outfits hasta que ${list.length === 1 ? 'vuelva' : 'vuelvan'}.`
      : `${prendas(list.length)} ${list.length === 1 ? 'disponible' : 'disponibles'} de nuevo.`
  })

  const deleteChosen = () => actOnChosen(async (list) => {
    const question = list.length === 1
      ? `¿Eliminar «${getGarmentLabel(list[0]!)}»? No se puede deshacer.`
      : `¿Eliminar ${list.length} prendas? No se puede deshacer. Los outfits guardados con ellas avisarán de que faltan.`
    if (!await askConfirm(question, list.length === 1 ? 'Eliminar prenda' : `Eliminar ${list.length} prendas`)) return undefined
    await garmentRepository.removeMany(list.map((garment) => garment.id))
    return `${prendas(list.length)} ${list.length === 1 ? 'eliminada' : 'eliminadas'}.`
  })

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const garment of garments) counts.set(garment.category, (counts.get(garment.category) ?? 0) + 1)
    return counts
  }, [garments])

  // The tabs of the three ways of adding garments.
  const addModes = (
    <div className="add-modes" role="group" aria-label="Cómo añadir">
      {([['add', 'Una prenda'], ['batch', 'Varias prendas'], ['look', 'Desde un look']] as const).map(([mode, label]) => (
        <button key={mode} type="button" aria-pressed={page === mode} onClick={() => setPage(mode)}>{label}</button>
      ))}
    </div>
  )

  const closeDetail = useCallback(() => setSelectedGarment(null), [])

  const createGarment = useCallback(async (garment: GarmentWithPhotos) => {
    setError('')
    await garmentRepository.create(garment)
    await refreshGarments()
    setPage('wardrobe')
  }, [refreshGarments])

  const updateGarment = useCallback(async (garment: GarmentWithPhotos) => {
    setError('')
    await garmentRepository.update(garment)
    const list = await refreshGarments()
    // The stored data, not the form's object, so the state keeps no photo.
    setSelectedGarment(list.find((entry) => entry.id === garment.id) ?? null)
  }, [refreshGarments])

  const removeGarment = useCallback(async (id: string) => {
    setError('')
    await garmentRepository.remove(id)
    await refreshGarments()
  }, [refreshGarments])

  const updateAvailability = useCallback(async (garment: Garment) => {
    await garmentRepository.update(garment)
    await refreshGarments()
  }, [refreshGarments])

  function handleNavigation(_item: PillItem, index: number, event: MouseEvent<HTMLAnchorElement | HTMLButtonElement>) {
    event.preventDefault()
    const next = (['home', 'wardrobe', 'outfits', 'history', 'packing'] as const)[index]
    if (next) setPage(next)
  }

  return (
    <>
      <Suspense fallback={null}>
      <PatternWaves
        className="app-background"
        preset="pond"
        pattern="dot"
        wave="ripple"
        spacing={13}
        markSize={0.75}
        depth={0.4}
        light={undefined}
        shine={0.3}
        contrast={0.8}
        scale={1.6}
        direction={35}
        color="#8A79B2"
        backgroundColor="#F8F6FB"
        opacity={0.36}
        speed={0.25}
        fade="none"
        interactive
        paused={reducedMotion}
        style={undefined}
      />
      </Suspense>
      <ClickSpark sparkColor="#9786BC" sparkSize={9} sparkRadius={20} sparkCount={7} sparkWidth={1.5} duration={380} style={{ height: 'auto' }}>
      <div className="app-shell">
        <header className="app-header">
          <a className="wordmark" href="#inicio" onClick={(event) => { event.preventDefault(); setPage('home') }} aria-label="Molt, ir al inicio">
            <MoltMark />
            Molt<span aria-hidden="true">.</span>
          </a>
          <div className="header-actions">
            <a className="privacy-note" href="/privacidad.html" title="Privacidad: qué se guarda aquí, qué se procesa aquí y qué sale solo si lo pides"><span className="privacy-indicator" /><span className="privacy-long">{localStorageMessage}</span><span className="privacy-short">Guardado en este navegador</span></a>
            {/* Every setting of the app, in one page. */}
            <a className="icon-button settings-open" href="#ajustes" onClick={(event) => { event.preventDefault(); setPage('settings') }} aria-label="Ajustes" title="Ajustes" aria-current={page === 'settings' ? 'page' : undefined}>
              <HugeiconsIcon icon={Settings02Icon} size={19} />
            </a>
          </div>
        </header>

        {demo && <DemoBanner onLeave={() => exitDemo()} leaving={leavingDemo} onTour={tourOpen ? undefined : () => setTourOpen(true)} />}
        {tourOpen && !loading && <Suspense fallback={null}><GuidedTour onNavigate={tourNavigate} onStart={() => exitDemo('batch')} onClose={() => setTourOpen(false)} /></Suspense>}
        <main className="screen-content">
          {error && <div className="alert" role="alert">{error}</div>}
          {/* Only where reloading loses nothing: never over a form, an outfit or a trip being edited. */}
          {(page === 'home' || page === 'wardrobe') && !selectedGarment && <UpdateNotice />}
          {/* One per page: a failed screen leaves the navigation working, and going to another page recovers. */}
          <ErrorBoundary key={page}>
          {page === 'home' && (
            <Suspense fallback={<ScreenLoader />}>
              <HomeScreen
                garments={garments}
                loading={loading}
                onNavigate={setPage}
                onOpenGarment={setSelectedGarment}
                onAdjust={(look) => {
                  setOutfitLook({ ...look, nonce: Date.now() })
                  setPage('outfits')
                }}
              />
            </Suspense>
          )}

          {page === 'wardrobe' && (
            <section aria-labelledby="wardrobe-title" onKeyDown={(event) => { if (event.key === 'Escape' && chosen) setChosen(undefined) }}>
              <WardrobeData garments={garments} onImported={afterImport} drive={drive}>
                {({ menu, notices, chooseBackup }) => <>
              <div className="page-heading">
                <div>
                                    <h1 id="wardrobe-title">Armario<span>.</span></h1>
                  {garments.length > 0 && <p className="page-intro"><span className="wardrobe-count"><Counter value={garments.length} locale="es" fontSize="1em" fade={0.15} intro={false} /> {garments.length === 1 ? 'prenda' : 'prendas'}</span> en tu colección</p>}
                </div>
                <div className="page-actions">
                  {menu}
                  {/* With nothing yet, the empty wardrobe below offers both ways to add, as the main action. */}
                  {(loading || garments.length > 0) && <StarButton onClick={() => setPage(lastAddPage())}>＋ Añadir prendas</StarButton>}
                </div>
              </div>
              {notices}
              {lookMessage && <p className="export-note" role="status">{lookMessage}</p>}
              {!loading && garments.length === 0 && (
                <EmptyState
                  page="armario"
                  title="Tu armario empieza aquí."
                  text="Haz fotos a tus prendas: Molt las reconoce y les quita el fondo. Puedes añadirlas de una en una o todas de golpe."
                  actions={<>
                    <button className="button button-dark" type="button" onClick={() => setPage('batch')}>Añadir varias de golpe</button>
                    <button className="button button-outline" type="button" onClick={() => setPage('add')}>Añadir una prenda</button>
                  </>}
                  links={<>
                    <DemoButton className="studio-link" />
                    {chooseBackup && <button type="button" className="studio-link" onClick={chooseBackup}>¿Vienes de otro dispositivo? Importa tu copia</button>}
                  </>}
                />
              )}
                </>}
              </WardrobeData>

              <Suspense fallback={null}><BatchReturn onOpen={() => setPage('batch')} /></Suspense>

              {garments.length > 0 && (
                <div className="wardrobe-toolbar">
                  <div className="wardrobe-search-row">
                    <label className="search-field">
                      <HugeiconsIcon icon={Search01Icon} size={16} />
                      <span className="visually-hidden">Buscar prendas</span>
                      <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setDisplayCount(40) }} placeholder="Buscar en tu armario" />
                    </label>
                    <button type="button" className="wardrobe-select" aria-pressed={Boolean(chosen)} aria-label="Seleccionar" title={chosen ? 'Terminar de elegir' : 'Seleccionar varias'} onClick={() => setChosen(chosen ? undefined : new Set())}>
                      <HugeiconsIcon icon={CheckmarkSquare02Icon} size={20} />
                    </button>
                  </div>
                  <div className="category-chips" role="group" aria-label="Filtrar por categoría">
                    {['Todas', ...garmentCategories.filter((category) => categoryCounts.has(category))].map((category) => (
                      <button key={category} type="button" aria-pressed={categoryFilter === category} onClick={() => { setCategoryFilter(category); setDisplayCount(40) }}>
                        {category} <small>{category === 'Todas' ? garments.length : categoryCounts.get(category)}</small>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {loading ? (
                <div className="loading-state"><LatticeLoader label="Abriendo tu armario" pattern="ripple" fontSize={13} showTimer={false} /></div>
              ) : garments.length === 0 ? null : visibleGarments.length === 0 ? (
                <section className="empty-state empty-search">
                  <h2>No encontramos esa prenda.</h2>
                  <p>Cambia el texto o la categoría para ver más resultados.</p>
                </section>
              ) : (
                <ul className="garment-grid" data-choosing={chosen ? '' : undefined}>
                  {visibleGarments.slice(0, displayCount).map((garment) => (
                    <li key={garment.id}>
                      <GarmentCard
                        garment={garment}
                        label={getGarmentLabel(garment)}
                        selected={chosen ? chosen.has(garment.id) : undefined}
                        onOpen={() => chosen ? toggleChosen(garment.id) : setSelectedGarment(garment)}
                        onLongPress={() => chosen ? toggleChosen(garment.id) : setChosen(new Set([garment.id]))}
                      />
                    </li>
                  ))}
                </ul>
              )}
              {displayCount < visibleGarments.length && !loading && (
                <div className="catalog-more">
                  <p>Mostrando {displayCount} de {visibleGarments.length} prendas.</p>
                  <button className="button button-outline" type="button" onClick={() => setDisplayCount((count) => count + 40)}>Cargar 40 más</button>
                </div>
              )}
              {chosen && visibleGarments.length > 0 && (
                <SelectionBar
                  count={chosenGarments.length}
                  total={visibleGarments.length}
                  busy={chosenBusy}
                  onSelectAll={() => setChosen(new Set(visibleGarments.map((garment) => garment.id)))}
                  onClear={() => setChosen(new Set())}
                  onLaundry={() => void setChosenAvailability('laundry')}
                  onAvailable={() => void setChosenAvailability('available')}
                  onDelete={() => void deleteChosen()}
                  onClose={() => setChosen(undefined)}
                />
              )}
            </section>
          )}

          {page === 'add' && !demo && (
            <section className="form-screen" aria-labelledby="add-title">
                            <h1 id="add-title">Añadir prenda<span>.</span></h1>
              {addModes}
              <Suspense fallback={<ScreenLoader />}>
                <GarmentForm
                  onSave={createGarment}
                  onCancel={() => setPage('wardrobe')}
                  submitLabel="Guardar prenda"
                  sharedPhotos={sharedPhotos}
                  wardrobe={garments}
                  onOpenGarment={setSelectedGarment}
                  onSwitchToBatch={(files) => {
                    // Loaded here, not with the app: the batch brings the analyser.
                    void import('../components/batchImport/batchQueue').then(({ addPhotos }) => addPhotos(files))
                    setPage('batch')
                  }}
                />
              </Suspense>
            </section>
          )}

          {page === 'batch' && !demo && (
            <section className="form-screen" aria-labelledby="batch-title">
                            <h1 id="batch-title">Añadir varias prendas<span>.</span></h1>
              {addModes}
              <Suspense fallback={<ScreenLoader />}>
                <BatchImport
                  wardrobe={garments}
                  onDone={(added) => {
                    void refreshGarments()
                    setPage('wardrobe')
                    setLookMessage(`${added} ${added === 1 ? 'prenda añadida' : 'prendas añadidas'}.`)
                  }}
                />
              </Suspense>
            </section>
          )}

          {page === 'look' && !demo && (
            <section className="form-screen" aria-labelledby="look-title">
                            <h1 id="look-title">Desde un look<span>.</span></h1>
              {addModes}
              <p className="page-intro">Añade de una vez todo lo que llevas puesto con una sola foto.</p>
              <Suspense fallback={<ScreenLoader />}>
                <LookImport
                  onDone={(added) => {
                    void refreshGarments()
                    setPage('wardrobe')
                    setLookMessage(`${added} ${added === 1 ? 'prenda añadida' : 'prendas añadidas'} desde el look.`)
                  }}
                  onCancel={() => setPage('add')}
                />
              </Suspense>
            </section>
          )}

          {demo && isAddPage(page) && <DemoAddNotice onLeave={() => exitDemo('batch')} />}

          {page === 'outfits' && (
            <Suspense fallback={<ScreenLoader />}>
              <OutfitGenerator garments={garments} onAvailabilityChange={updateAvailability} onAddGarments={() => setPage('batch')} startGarmentId={outfitAround} startLook={outfitLook} />
            </Suspense>
          )}
          {page === 'history' && (
            <Suspense fallback={<ScreenLoader />}>
              <WearHistory garments={garments} onAddGarments={() => setPage('batch')} onCreateOutfit={() => setPage('outfits')} onOpenGarment={setSelectedGarment} />
            </Suspense>
          )}
          {page === 'packing' && <Suspense fallback={<ScreenLoader />}><TripPlanner garments={garments} onAvailabilityChange={updateAvailability} onAddGarments={() => setPage('batch')} /></Suspense>}
          {page === 'settings' && <Suspense fallback={<ScreenLoader />}><SettingsScreen garments={garments} drive={drive} onImported={afterImport} /></Suspense>}
          </ErrorBoundary>
        </main>

        {/* Content scrolling under the bottom navigation blurs softly instead of being cut; gone at the end of the page. */}
        <GradualBlur target="page" position="bottom" height="6.5rem" strength={1.4} layers={6} autoHide zIndex={15} />
        <PillNav
          items={navigation}
          activeHref={pageHrefs[page]}
          onItemClick={handleNavigation}
          logo={undefined}
          onMenuToggle={undefined}
          style={undefined}
          theme="dark"
          surface="solid"
          layout="split"
          size="md"
          itemStyle="pill"
          hoverEffect="fill"
          indicator="pill"
          barColor="#2D2838"
          textColor="#F8F6FB"
          highlightColor="#B3A6D3"
          highlightTextColor="#2D2838"
          collapse="never"
          intro={false}
          ariaLabel="Navegación principal"
          className="molt-pill-nav"
        />
      </div>
      </ClickSpark>

      {selectedGarment && (
        <Suspense fallback={null}>
          <GarmentDetailPanel
            garment={selectedGarment}
            wardrobe={garments}
            onCreateOutfit={(garment) => {
              setSelectedGarment(null)
              setOutfitAround({ id: garment.id, nonce: Date.now() })
              setPage('outfits')
            }}
            onClose={closeDetail}
            onSave={updateGarment}
            onDelete={removeGarment}
          />
        </Suspense>
      )}
    </>
  )
}

export default App
