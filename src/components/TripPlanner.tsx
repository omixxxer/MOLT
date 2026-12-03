import EmptyState from './EmptyState'
import { useCallback, useEffect, useState } from 'react'
import { useBackLayer } from '../app/backNavigation'
import { DemoButton } from './demo/DemoMode'
import { Add01Icon, ArrowLeft01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { database } from '../db/database'
import type { Garment, Trip } from '../types/domain'
import { dayFromToday } from '../weather/openMeteo'
import { emptyOutfitData, loadOutfitData, type OutfitData } from './outfits/outfitData'
import { askConfirm } from './confirmDialog'
import TripCard from './trips/TripCard'
import TripForm from './trips/TripForm'
import TripView from './trips/TripView'
import StarButton from './StarButton'

interface TripPlannerProps {
  garments: Garment[]
  onAvailabilityChange: (garment: Garment) => Promise<void>
  /** To the screen for adding garments, offered while the wardrobe is empty. */
  onAddGarments?: () => void
}

/**
 * Your trips: a list of them first (the ones under way or coming up, then the past ones), from which each opens, and
 * «Nuevo viaje». With no trips yet, the form for the first one.
 */
export default function TripPlanner({ garments, onAvailabilityChange, onAddGarments }: TripPlannerProps) {
  const [trips, setTrips] = useState<Trip[]>()
  /** undefined: the list of trips. */
  const [openId, setOpenId] = useState<string | 'new'>()
  const [data, setData] = useState<OutfitData>(emptyOutfitData)
  /** The trips chosen to delete from the list; undefined while not choosing. */
  const [chosen, setChosen] = useState<string[]>()
  const [error, setError] = useState('')
  const today = dayFromToday(0)

  const reloadData = useCallback(async () => setData(await loadOutfitData()), [])

  useEffect(() => {
    let active = true
    Promise.all([database.trips.orderBy('startDate').toArray(), loadOutfitData()])
      .then(([stored, outfitData]) => {
        if (!active) return
        setTrips(stored)
        setData(outfitData)
        if (!stored.length) setOpenId('new')
      })
      .catch(() => { if (active) setError('No se pudieron abrir tus viajes.') })
    return () => { active = false }
  }, [])

  async function saveTrip(trip: Trip) {
    setTrips((list) => [...(list ?? []).filter((item) => item.id !== trip.id), trip].sort((a, b) => a.startDate.localeCompare(b.startDate)))
    try {
      await database.trips.put(trip)
    } catch {
      setError('No se pudo guardar el viaje en este dispositivo.')
    }
  }

  async function removeTrip(trip: Trip) {
    try {
      await database.trips.delete(trip.id)
      const remaining = (trips ?? []).filter((item) => item.id !== trip.id)
      setTrips(remaining)
      setOpenId(remaining.length ? undefined : 'new')
    } catch {
      setError('No se pudo eliminar el viaje.')
    }
  }

  async function removeChosen(ids: string[]) {
    const only = ids.length === 1 ? trips?.find((trip) => trip.id === ids[0]) : undefined
    const what = only ? `el viaje a ${only.place.name}` : `${ids.length} viajes`
    if (!await askConfirm(`¿Eliminar ${what}? No se puede deshacer. Las prendas siguen en tu armario.`, only ? 'Eliminar viaje' : `Eliminar ${ids.length} viajes`)) return
    setError('')
    try {
      await database.trips.bulkDelete(ids)
      const remaining = (trips ?? []).filter((trip) => !ids.includes(trip.id))
      setTrips(remaining)
      setChosen(undefined)
      if (!remaining.length) setOpenId('new')
    } catch {
      setError(ids.length === 1 ? 'No se pudo eliminar el viaje.' : 'No se pudieron eliminar los viajes.')
    }
  }

  function card(trip: Trip) {
    return (
      <TripCard
        key={trip.id}
        trip={trip}
        garments={garments}
        today={today}
        selected={chosen?.includes(trip.id)}
        onOpen={() => chosen
          ? setChosen(chosen.includes(trip.id) ? chosen.filter((id) => id !== trip.id) : [...chosen, trip.id])
          : show(trip.id)}
      />
    )
  }

  function show(id: string | 'new' | undefined) {
    setOpenId(id)
    document.getElementById('trip-title')?.scrollIntoView?.({ block: 'start' })
  }
  useBackLayer(openId !== undefined && Boolean(trips?.length), () => show(undefined))
  useBackLayer(chosen !== undefined, () => setChosen(undefined))

  const open = trips?.find((trip) => trip.id === openId)
  const coming = (trips ?? []).filter((trip) => trip.endDate >= today)
  const past = (trips ?? []).filter((trip) => trip.endDate < today).reverse()
  const back = trips && trips.length > 0 && openId !== undefined && (
    <button type="button" className="trip-back" onClick={() => show(undefined)}>
      <HugeiconsIcon icon={ArrowLeft01Icon} size={16} />Tus viajes
    </button>
  )

  return (
    <section className="feature-screen trip-planner" aria-labelledby="trip-title">
      <div className="trip-planner-head">
        <h1 id="trip-title">Maleta<span>.</span></h1>
        {trips && trips.length > 0 && openId === undefined && garments.length > 0 && (
          chosen
            ? <button type="button" className="button button-outline" onClick={() => setChosen(undefined)}>Cancelar</button>
            : <div className="trip-planner-actions">
                <button type="button" className="button button-outline" onClick={() => setChosen([])}>Seleccionar</button>
                <StarButton onClick={() => show('new')}>
                  <HugeiconsIcon icon={Add01Icon} size={15} />Nuevo viaje
                </StarButton>
              </div>
        )}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      {!garments.length ? (
        <EmptyState
          page="maleta"
          title="La maleta, con lo que ya tienes."
          text="Molt reparte un outfit por día con tus prendas y el tiempo del destino. Añade tu ropa y vuelve aquí."
          actions={onAddGarments && <button className="button button-dark" type="button" onClick={onAddGarments}>Añadir prendas</button>}
          links={<DemoButton className="studio-link" />}
        />
      ) : trips && <>
        {back}
        {openId === undefined && (
          <div className="trip-home">
            {coming.length > 0 && (
              <section aria-labelledby="trips-coming">
                <h2 id="trips-coming" className="trip-home-title">En curso y próximos</h2>
                <ul className="trip-cards">
                  {coming.map(card)}
                </ul>
              </section>
            )}
            {coming.length === 0 && !chosen && (
              <section className="trip-home-empty">
                <p>No tienes ningún viaje por delante.</p>
                <button type="button" className="button button-dark" onClick={() => show('new')}><HugeiconsIcon icon={Add01Icon} size={15} />Preparar un viaje</button>
              </section>
            )}
            {past.length > 0 && (
              <section aria-labelledby="trips-past">
                <h2 id="trips-past" className="trip-home-title">Pasados</h2>
                <ul className="trip-cards trip-cards-past">
                  {past.map(card)}
                </ul>
              </section>
            )}
            {chosen && (
              <div className="batch-dock trip-select-dock" role="group" aria-label="Viajes seleccionados">
                <div className="batch-dock-row">
                  <span role="status">{chosen.length === 0 ? 'Toca los viajes' : chosen.length === 1 ? '1 viaje' : `${chosen.length} viajes`}</span>
                  <div>
                    <button type="button" className="button button-outline" onClick={() => setChosen(chosen.length === trips.length ? [] : trips.map((trip) => trip.id))}>{chosen.length === trips.length ? 'Ninguno' : 'Todos'}</button>
                    <button type="button" className="button button-danger" disabled={chosen.length === 0} onClick={() => void removeChosen(chosen)}>Eliminar</button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
        {openId === 'new' && (
          <TripForm garments={garments} data={data} onCreated={async (trip) => { await saveTrip(trip); show(trip.id) }} />
        )}
        {open && (
          <TripView
            key={open.id}
            trip={open}
            garments={garments}
            data={data}
            onChange={saveTrip}
            onDelete={removeTrip}
            onDataChanged={reloadData}
            onAvailabilityChange={onAvailabilityChange}
          />
        )}
      </>}
    </section>
  )
}
