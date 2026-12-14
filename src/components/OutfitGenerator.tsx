import EmptyState from './EmptyState'
import { useCallback, useEffect, useState } from 'react'
import { useBackLayer } from '../app/backNavigation'
import { DemoButton } from './demo/DemoMode'
import { Add01Icon, ArrowLeft01Icon, SlidersHorizontalIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { database } from '../db/database'
import type { Garment, Outfit, UserPreferences } from '../types/domain'
import { emptyOutfitData, loadOutfitData, type OutfitData } from './outfits/outfitData'
import OutfitSettingsDialog from './outfits/OutfitSettingsDialog'
import OutfitWizard from './outfits/OutfitWizard'
import SavedOutfits from './outfits/SavedOutfits'
import StarButton from './StarButton'

interface OutfitGeneratorProps {
  garments: Garment[]
  onAvailabilityChange: (garment: Garment) => Promise<void>
  /** To the screen for adding garments, offered while the wardrobe is empty. */
  onAddGarments?: () => void
  /** A garment to build an outfit around, coming from its detail in the wardrobe. */
  startGarmentId?: { id: string; nonce: number }
  /** An outfit to adjust, coming from Inicio's «Ver y ajustar»: the studio with it. */
  startLook?: { garmentIds: string[]; name: string; nonce: number }
}

type OutfitView = 'studio' | 'saved'

/**
 * Outfits: «Mis outfits» first (the ones saved, made by hand or worn), and «Crear outfit», a wizard: how to begin, the
 * ideas Molt proposes, and the studio to adjust and save one. Coming from a garment, the ideas around it. Its settings
 * (temperature by hand, preferred colours and styles) open from an icon by the title.
 */
export default function OutfitGenerator({ garments, onAvailabilityChange, onAddGarments, startGarmentId, startLook }: OutfitGeneratorProps) {
  const [view, setView] = useState<OutfitView>(startGarmentId || startLook ? 'studio' : 'saved')
  const [data, setData] = useState<OutfitData>(emptyOutfitData)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  /** Each «Crear outfit» (or «Cambiar», or a garment to start from) is a new run of the wizard. */
  const [session, setSession] = useState<{ key: number; garmentId?: string; editingId?: string; look?: { garmentIds: string[]; name: string } }>(
    () => ({ key: 0, garmentId: startGarmentId?.id, look: startLook && { garmentIds: startLook.garmentIds, name: startLook.name } })
  )
  const [manualTemperature, setManualTemperature] = useState('')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const wardrobeStyles = [...new Set(garments.flatMap((garment) => garment.styles).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))

  const reload = useCallback(async () => {
    setData(await loadOutfitData())
  }, [])

  useEffect(() => {
    let active = true
    loadOutfitData()
      .then((loaded) => { if (active) setData(loaded) })
      .catch(() => { if (active) setError('No se pudo cargar tu historial de outfits.') })
      .finally(() => { if (active) setReady(true) })
    return () => { active = false }
  }, [])

  /** A saved outfit opened to change it («Cambiar»): straight to the studio, and saving changes that outfit. */
  function openOutfit(outfit: Outfit) {
    setSession((current) => ({ key: current.key + 1, editingId: outfit.id }))
    show('studio')
  }

  /** «Crear outfit»: a new outfit, from the first step of the wizard. */
  function createOutfit() {
    setSession((current) => ({ key: current.key + 1 }))
    show('studio')
  }

  // A garment chosen in the wardrobe while this screen is open: the ideas around it.
  useEffect(() => {
    if (!startGarmentId) return
    setSession((current) => (current.garmentId === startGarmentId.id && current.key === 0 ? current : { key: current.key + 1, garmentId: startGarmentId.id }))
    setView('studio')
  }, [startGarmentId?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  // An idea sent from Inicio while this screen is open: the studio with it.
  useEffect(() => {
    if (!startLook) return
    setSession((current) => (current.look && current.key === 0 ? current : { key: current.key + 1, look: { garmentIds: startLook.garmentIds, name: startLook.name } }))
    setView('studio')
  }, [startLook?.nonce]) // eslint-disable-line react-hooks/exhaustive-deps

  const editing = session.editingId ? data.outfits.find((outfit) => outfit.id === session.editingId) : undefined

  async function savePreferences(next: UserPreferences) {
    setData((current) => ({ ...current, preferences: next }))
    try {
      await database.preferences.put({ ...next, updatedAt: new Date().toISOString() })
    } catch {
      setError('No se pudieron guardar las preferencias.')
    }
  }

  const { preferences } = data
  const adjustments = [manualTemperature && `${manualTemperature} °C`, ...preferences.preferredColors, ...preferences.preferredStyles, preferences.preferredDressLevel].filter(Boolean).join(' · ')
  function show(next: OutfitView) {
    setView(next)
    document.getElementById('outfits-title')?.scrollIntoView?.({ block: 'start' })
  }
  // Coming from Inicio with an idea, back returns to Inicio.
  useBackLayer(view === 'studio' && garments.length > 0 && !session.look, () => show('saved'))

  return (
    <section className="feature-screen outfit-generator" aria-labelledby="outfits-title">
      <div className="outfit-heading">
        <h1 id="outfits-title">{view === 'studio' ? (editing ? 'Cambiar outfit' : 'Crear outfit') : 'Mis outfits'}<span>.</span></h1>
        {garments.length > 0 && view === 'studio' && ready && (
          <button
            type="button"
            className="outfit-settings-open"
            onClick={() => setSettingsOpen(true)}
            aria-haspopup="dialog"
            aria-label={adjustments ? `Ajustes: ${adjustments}` : 'Ajustes'}
            title="Ajustes"
            data-set={adjustments ? 'true' : undefined}
          >
            <HugeiconsIcon icon={SlidersHorizontalIcon} size={17} />
            <span aria-hidden="true">Ajustes</span>
          </button>
        )}
        {garments.length > 0 && view === 'saved' && (
          <StarButton className="outfit-create" onClick={createOutfit}><HugeiconsIcon icon={Add01Icon} size={15} />Crear outfit</StarButton>
        )}
      </div>
      {garments.length > 0 && view === 'studio' && (
        <button type="button" className="trip-back" onClick={() => show('saved')}><HugeiconsIcon icon={ArrowLeft01Icon} size={16} />Mis outfits</button>
      )}

      {error && <p className="form-error" role="alert">{error}</p>}
      {garments.length === 0 ? (
        <EmptyState
          page="outfits"
          title="Outfits con tu propia ropa."
          text="Molt combina tus prendas según el plan y el tiempo que hace. Para empezar, añade al menos una parte de arriba y una de abajo."
          actions={onAddGarments && <button className="button button-dark" type="button" onClick={onAddGarments}>Añadir prendas</button>}
          links={<DemoButton className="studio-link" />}
        />
      ) : !ready ? null : (
        <>
          {view === 'saved' && <SavedOutfits garments={garments} data={data} onChanged={reload} onOpen={openOutfit} onCreate={createOutfit} />}
          {view === 'studio' && <div>
            <OutfitWizard
              key={session.key}
              garments={garments}
              data={data}
              manualTemperature={manualTemperature}
              startGarmentId={session.garmentId}
              editing={editing}
              startLook={session.look}
              onChanged={reload}
              onAvailabilityChange={onAvailabilityChange}
              onShowSaved={() => show('saved')}
              onCreateNew={createOutfit}
            />
          </div>}
        </>
      )}
      {settingsOpen && (
        <OutfitSettingsDialog
          preferences={preferences}
          onPreferencesChange={(next) => void savePreferences(next)}
          manualTemperature={manualTemperature}
          onManualTemperatureChange={setManualTemperature}
          wardrobeStyles={wardrobeStyles}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </section>
  )
}
