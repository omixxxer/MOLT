import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { database } from '../../db/database'
import { createOutfitFeedback } from '../../outfits/outfitGenerator'
import { localDay } from '../../stats/wardrobeStats'
import type { Garment, Outfit } from '../../types/domain'
import HomeScreen from '../home/HomeScreen'
import WearHistory from './WearHistory'

function garment(id: string, role: Garment['role'], change: Partial<Garment> = {}): Garment {
  return {
    id, name: id, category: role === 'Top' ? 'Parte superior' : role === 'Bottom' ? 'Parte inferior' : 'Calzado', subcategory: '', colors: ['Azul'], seasons: [], styles: [], dressLevels: ['Diario'], role,
    width: 1, height: 1, confirmedAttributes: [], suggestedAttributes: [],
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...change
  }
}

const wardrobe = () => [garment('camisa', 'Top', { price: 30 }), garment('vaqueros', 'Bottom'), garment('botas', 'Calzado'), garment('olvidada', 'Top')]
const dayFormat = new Intl.DateTimeFormat('es', { weekday: 'long', day: 'numeric', month: 'long' })

const saved = (wornAt?: string): Outfit => ({
  id: 'guardado', garmentIds: ['camisa', 'vaqueros'], occasion: 'Diario', name: 'Oficina', score: 80, createdAt: '2026-01-02T00:00:00.000Z', favorite: true, wornAt
})

function setup(garments = wardrobe()) {
  const props = { onAddGarments: vi.fn(), onCreateOutfit: vi.fn(), onOpenGarment: vi.fn() }
  render(<WearHistory garments={garments} {...props} />)
  return { user: userEvent.setup(), ...props }
}

// The screen reads each thumbnail from its own store, by garment id.
beforeEach(async () => {
  await database.garmentThumbnails.bulkPut(['camisa', 'vaqueros', 'botas', 'olvidada'].map((garmentId) => ({ garmentId, thumbnail: new Blob(['t'], { type: 'image/png' }) })))
})

afterEach(async () => {
  await database.open()
  await Promise.all([database.outfits.clear(), database.outfitFeedback.clear(), database.preferences.clear(), database.garmentThumbnails.clear(), database.plannedOutfits.clear()])
  localStorage.clear()
})

describe('WearHistory', () => {
  it('asks for garments first', async () => {
    const { user, onAddGarments } = setup([])
    await user.click(screen.getByRole('button', { name: 'Añadir prendas' }))
    expect(onAddGarments).toHaveBeenCalled()
  })

  it('shows what was worn today and takes it out of the day', async () => {
    await database.outfits.put(saved(new Date().toISOString()))
    await database.outfitFeedback.add(createOutfitFeedback('worn', ['camisa', 'vaqueros'], 'guardado'))
    const { user } = setup()

    const detail = await screen.findByRole('region', { name: 'Día seleccionado' })
    expect(await within(detail).findByRole('img', { name: 'camisa' })).toBeInTheDocument()
    expect(within(detail).getByRole('heading', { name: 'Oficina' })).toBeInTheDocument()
    expect(screen.getByText('1 de ' + new Date().getDate() + ' días apuntados')).toBeInTheDocument()

    await user.click(within(detail).getByRole('button', { name: 'Quitar de este día' }))
    expect(await within(detail).findByText('Aún no has apuntado nada hoy.')).toBeInTheDocument()
    expect(await database.outfitFeedback.count()).toBe(0)
    expect((await database.outfits.get('guardado'))?.wornAt).toBeUndefined()
  })

  it('records a saved outfit on a past day, and plans one for a coming day without counting it', async () => {
    await database.outfits.put(saved())
    const { user } = setup()
    await screen.findByRole('region', { name: 'Calendario' })

    await user.click(screen.getByRole('button', { name: 'Mes anterior' }))
    const previous = new Date()
    previous.setDate(1)
    previous.setMonth(previous.getMonth() - 1)
    previous.setDate(10)
    previous.setHours(12, 0, 0, 0)
    await user.click(screen.getByRole('button', { name: dayFormat.format(previous) }))
    await user.click(screen.getByRole('button', { name: 'Apuntar un outfit guardado' }))
    await user.click(screen.getByRole('button', { name: 'Apuntar Oficina' }))

    await waitFor(async () => expect(await database.outfitFeedback.count()).toBe(1))
    const [event] = await database.outfitFeedback.toArray()
    expect(localDay(new Date(event!.createdAt))).toBe(localDay(previous))
    expect(await screen.findByRole('button', { name: `${dayFormat.format(previous)}: un outfit` })).toBeInTheDocument()

    // A coming day: planned, shown dashed, and not counted until it is confirmed on its day.
    await user.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    await user.click(screen.getByRole('button', { name: 'Mes siguiente' }))
    const coming = new Date()
    coming.setDate(1)
    coming.setMonth(coming.getMonth() + 1)
    coming.setDate(10)
    coming.setHours(12, 0, 0, 0)
    await user.click(screen.getByRole('button', { name: dayFormat.format(coming) }))
    expect(screen.getByText('Nada planificado para este día.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Planificar un outfit guardado' }))
    await user.click(screen.getByRole('button', { name: 'Planificar Oficina' }))
    expect(await screen.findByRole('button', { name: `${dayFormat.format(coming)}: un outfit planificado` })).toBeInTheDocument()
    const detail = screen.getByRole('region', { name: 'Día seleccionado' })
    expect(within(detail).getByRole('heading', { name: 'Planificado: Oficina' })).toBeInTheDocument()
    expect(within(detail).getByText('Cuenta cuando lo confirmes ese día.')).toBeInTheDocument()
    expect(await database.outfitFeedback.count()).toBe(1)
    expect((await database.plannedOutfits.toArray()).map((plan) => plan.day)).toEqual([localDay(coming)])

    await user.click(within(detail).getByRole('button', { name: 'Quitar el plan' }))
    expect(await within(detail).findByText('Nada planificado para este día.')).toBeInTheDocument()
    expect(await database.plannedOutfits.count()).toBe(0)
  })

  it('offers to create today\'s outfit', async () => {
    const { user, onCreateOutfit } = setup()
    await user.click(await screen.findByRole('button', { name: 'Crear el de hoy' }))
    expect(onCreateOutfit).toHaveBeenCalled()
  })

  it('shows the statistics of the chosen period, and opens a garment', async () => {
    await database.outfitFeedback.bulkAdd([
      createOutfitFeedback('worn', ['camisa', 'vaqueros'], undefined, new Date().toISOString()),
      createOutfitFeedback('worn', ['botas'], undefined, new Date(Date.now() - 100 * 86_400_000).toISOString())
    ])
    const { user, onOpenGarment } = setup()

    await user.click(await screen.findByRole('tab', { name: 'Estadísticas' }))
    expect(screen.getByText('2 de 4')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Lo que más llevas' })).toBeInTheDocument()
    expect(screen.getByText(/30,00\s€ en 1 prenda con precio/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Todo' }))
    expect(screen.getByText('3 de 4')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /olvidada/ }))
    expect(onOpenGarment).toHaveBeenCalledWith(expect.objectContaining({ id: 'olvidada' }))
  })
})

describe('HomeScreen', () => {
  // Midday: from 22:00 on, Inicio dresses for tomorrow.
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date(2026, 11, 14, 12, 0))
  })
  afterEach(() => vi.useRealTimers())

  function home() {
    const props = { onNavigate: vi.fn(), onOpenGarment: vi.fn(), onAdjust: vi.fn() }
    render(<HomeScreen garments={wardrobe()} loading={false} {...props} />)
    return { user: userEvent.setup(), ...props }
  }

  /** «Me lo pongo», and the day asked: «Hoy», «Mañana», or another date. */
  async function wearOn(user: ReturnType<typeof userEvent.setup>, day: 'Hoy' | 'Mañana' | string) {
    await user.click(await screen.findByRole('button', { name: 'Me lo pongo' }))
    const picker = within(screen.getByRole('dialog', { name: '¿Qué día te lo pones?' }))
    if (day === 'Hoy' || day === 'Mañana') {
      await user.click(picker.getByRole('button', { name: new RegExp(`^${day}`) }))
      return
    }
    // A date field takes its value whole, as a date picker sets it.
    fireEvent.change(picker.getByLabelText('Otro día'), { target: { value: day } })
    await user.click(picker.getByRole('button', { name: /^(Apuntar|Planificar)$/ }))
  }

  it('proposes an outfit for today, and wearing it shows it as worn and counts it', async () => {
    const { user, onNavigate } = home()
    await wearOn(user, 'Hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy llevas' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Me lo pongo' })).not.toBeInTheDocument()
    expect(await database.outfits.count()).toBe(1)
    expect(await database.outfitFeedback.count()).toBe(1)
    await user.click(screen.getByRole('button', { name: /Ver el historial: 1 día apuntado/ }))
    expect(onNavigate).toHaveBeenCalledWith('history')
  })

  it('in the evening proposes for tomorrow, and keeps what is prepared for the next morning without counting it', async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 23, 0))
    const { user } = home()
    expect(await screen.findByRole('heading', { name: 'Para mañana' })).toBeInTheDocument()
    // At night the day asked comes with tomorrow first and marked.
    await user.click(screen.getByRole('button', { name: 'Me lo pongo' }))
    const options = within(screen.getByRole('dialog', { name: '¿Qué día te lo pones?' })).getAllByRole('button')
    expect(options[0]).toHaveTextContent(/^Mañana/)
    expect(options[0]).toHaveAttribute('data-suggested')
    await user.click(options[0]!)
    expect(await screen.findByText('Preparado. Mañana lo tendrás aquí para confirmarlo.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Me lo pongo' })).not.toBeInTheDocument()
    // A plan, not a wearing: nothing counts until it is worn on its day.
    expect(await database.outfitFeedback.count()).toBe(0)
    const [plan] = await database.plannedOutfits.toArray()
    expect(plan!.day).toBe('2026-12-15')
    cleanup()

    vi.setSystemTime(new Date(2026, 11, 15, 8, 0))
    home()
    expect(await screen.findByRole('heading', { name: 'Para hoy' })).toBeInTheDocument()
    expect(await screen.findByText('Lo dejaste preparado para hoy.')).toBeInTheDocument()
    await wearOn(user, 'Hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy llevas' })).toBeInTheDocument()
    const [event] = await database.outfitFeedback.toArray()
    expect([...event!.garmentIds].sort()).toEqual([...plan!.garmentIds].sort())
    expect(await database.plannedOutfits.count()).toBe(0)
  })

  it('offers a few different ideas, adjusts or wears the one being looked at', async () => {
    const { user, onAdjust } = home()
    const today = await screen.findByRole('region', { name: 'Outfit del día' })
    expect(await within(today).findByText(/^Idea 1 de [23]$/)).toBeInTheDocument()
    const collage = () => within(today).getAllByRole('img').find((image) => image.classList.contains('outfit-collage'))!.getAttribute('aria-label')
    const first = collage()
    await user.click(within(today).getByRole('button', { name: 'Idea siguiente' }))
    expect(await within(today).findByText(/^Idea 2 de [23]$/)).toBeInTheDocument()
    const second = collage()
    expect(second).not.toBe(first)

    // «Ver y ajustar» takes this idea to Outfits' studio, with the name it has here.
    await user.click(within(today).getByRole('button', { name: 'Ver y ajustar' }))
    const [look] = onAdjust.mock.calls[0]!
    expect(look.garmentIds.join(', ')).toBe(second)
    expect(within(today).getByText(look.name)).toHaveClass('home-today-name')

    await wearOn(user, 'Hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy llevas' })).toBeInTheDocument()
    expect(collage()).toBe(second)
    // What is worn is one outfit: nothing to swipe.
    expect(within(today).queryByRole('group', { name: 'Ideas de outfit' })).not.toBeInTheDocument()
  })

  /** The garments of every idea on the deck, going through it. */
  async function deck(user: ReturnType<typeof userEvent.setup>) {
    const today = within(await screen.findByRole('region', { name: 'Outfit del día' }))
    const looks: string[] = []
    for (;;) {
      looks.push(today.getAllByRole('img').find((image) => image.classList.contains('outfit-collage'))!.getAttribute('aria-label')!.split(', ').sort().join(', '))
      const next = today.queryByRole('button', { name: 'Idea siguiente' })
      if (!next || next.hasAttribute('disabled')) return looks
      await user.click(next)
      await today.findByText(new RegExp(`^Idea ${looks.length + 1} de`))
    }
  }

  const bigWardrobe = () => [...['a', 'b', 'c'].flatMap((id) => [garment(`top-${id}`, 'Top'), garment(`bajo-${id}`, 'Bottom')]), garment('botas', 'Calzado')]

  it('«Otras ideas» brings different ones, still there on coming back, and goes round when all are seen', async () => {
    const props = { onNavigate: vi.fn(), onOpenGarment: vi.fn(), onAdjust: vi.fn() }
    const user = userEvent.setup()
    render(<HomeScreen garments={bigWardrobe()} loading={false} {...props} />)
    const first = await deck(user)
    await user.click(screen.getByRole('button', { name: 'Otras ideas' }))
    expect(screen.getByText('Idea 1 de 3')).toBeInTheDocument()
    const second = await deck(user)
    expect(second.filter((look) => first.includes(look))).toEqual([])
    cleanup()

    render(<HomeScreen garments={bigWardrobe()} loading={false} {...props} />)
    expect(await deck(user)).toEqual(second)
    // 3 tops × 3 bottoms: nine combinations, three at a time.
    await user.click(screen.getByRole('button', { name: 'Otras ideas' }))
    const third = await deck(user)
    expect(new Set([...first, ...second, ...third]).size).toBe(9)
    await user.click(screen.getByRole('button', { name: 'Otras ideas' }))
    expect(screen.getByText(/Ya has visto todas las ideas/)).toBeInTheDocument()
    expect((await deck(user)).filter((look) => third.includes(look))).toEqual([])
  })

  it('says so when there is no other combination, and does not take the same clothes without a jewel for one', async () => {
    const user = userEvent.setup()
    render(<HomeScreen garments={[garment('camisa', 'Top'), garment('vaqueros', 'Bottom'), garment('anillo', 'Joya', { category: 'Joyería', colors: ['Dorado'] })]} loading={false} onNavigate={vi.fn()} onOpenGarment={vi.fn()} onAdjust={vi.fn()} />)
    const only = await deck(user)
    expect(only).toEqual(['anillo, camisa, vaqueros'])
    await user.click(screen.getByRole('button', { name: 'Otras ideas' }))
    expect(screen.getByText('No hay más combinaciones con la ropa que tienes disponible.')).toBeInTheDocument()
    expect(await deck(user)).toEqual(only)
  })

  it('passes over ideas of each day on its own, and offers no others for what is worn', async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 18, 0))
    const user = userEvent.setup()
    render(<HomeScreen garments={bigWardrobe()} loading={false} onNavigate={vi.fn()} onOpenGarment={vi.fn()} onAdjust={vi.fn()} />)
    const today = await deck(user)
    await user.click(screen.getByRole('button', { name: 'Mañana', pressed: false }))
    const tomorrow = await deck(user)
    await user.click(screen.getByRole('button', { name: 'Otras ideas' }))
    expect((await deck(user)).filter((look) => tomorrow.includes(look))).toEqual([])
    await user.click(screen.getByRole('button', { name: 'Hoy', pressed: false }))
    expect(await deck(user)).toEqual(today)
    await wearOn(user, 'Hoy')
    expect(await screen.findByRole('heading', { name: 'Hoy llevas' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Otras ideas' })).not.toBeInTheDocument()
  })

  it('does not propose for tomorrow what is planned for today, nor for today what is planned for tomorrow', async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 18, 0))
    const user = userEvent.setup()
    const props = { onNavigate: vi.fn(), onOpenGarment: vi.fn(), onAdjust: vi.fn() }
    for (const [planned, other, day] of [['Hoy', 'Mañana', '2026-12-14'], ['Mañana', 'Hoy', '2026-12-15']] as const) {
      const choose = async (label: string) => user.click(within(await screen.findByRole('group', { name: 'Día' })).getByRole('button', { name: label }))
      render(<HomeScreen garments={bigWardrobe()} loading={false} {...props} />)
      await choose(other)
      const [favourite] = await deck(user)
      cleanup()
      await database.plannedOutfits.add({ id: day, day, outfitId: 'x', garmentIds: favourite!.split(', '), createdAt: '2026-12-13T10:00:00.000Z' })
      render(<HomeScreen garments={bigWardrobe()} loading={false} {...props} />)
      await choose(planned)
      expect(await deck(user)).toEqual([favourite])
      await choose(other)
      const looks = await deck(user)
      expect(looks).not.toContain(favourite)
      expect(looks[0]!.split(', ').filter((id) => id !== 'botas' && favourite!.includes(id))).toEqual([])
      cleanup()
      await database.plannedOutfits.clear()
    }
  })

  it('looks at the history: what was worn yesterday rests today', async () => {
    const user = userEvent.setup()
    const props = { onNavigate: vi.fn(), onOpenGarment: vi.fn(), onAdjust: vi.fn() }
    render(<HomeScreen garments={bigWardrobe()} loading={false} {...props} />)
    const [favourite] = await deck(user)
    cleanup()
    await database.outfitFeedback.add(createOutfitFeedback('worn', favourite!.split(', '), undefined, new Date(2026, 11, 13, 12).toISOString()))
    render(<HomeScreen garments={bigWardrobe()} loading={false} {...props} />)
    // Not that outfit again, and none of its clothes in the first idea.
    const [first, ...rest] = await deck(user)
    expect([first, ...rest]).not.toContain(favourite)
    expect(first!.split(', ').filter((id) => id !== 'botas' && favourite!.includes(id))).toEqual([])
  })

  it('in the morning offers only today, for whoever is about to leave home', async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 9, 0))
    home()
    expect(await screen.findByRole('heading', { name: 'Para hoy' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Me lo pongo' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Día' })).not.toBeInTheDocument()
  })

  it('records a day gone, and plans another coming one, from the day asked', async () => {
    const { user } = home()
    await wearOn(user, '2026-12-10')
    expect(await screen.findByText(/Apuntado el jueves,? 10 de diciembre en el calendario\./)).toBeInTheDocument()
    const [event] = await database.outfitFeedback.toArray()
    expect(localDay(new Date(event!.createdAt))).toBe('2026-12-10')
    // Today is still to do.
    expect(screen.getByRole('heading', { name: 'Para hoy' })).toBeInTheDocument()

    await wearOn(user, '2026-12-20')
    expect(await screen.findByText(/Planificado para el domingo,? 20 de diciembre\. Lo verás en el calendario\./)).toBeInTheDocument()
    expect((await database.plannedOutfits.toArray()).map((plan) => plan.day)).toEqual(['2026-12-20'])
    expect(await database.outfitFeedback.count()).toBe(1)
  })

  it('brings the plan once kept in this browser to the database', async () => {
    localStorage.setItem('molt-planned-outfit', JSON.stringify({ day: '2026-12-14', garmentIds: ['camisa', 'vaqueros', 'botas'] }))
    home()
    expect(await screen.findByText('Lo dejaste preparado para hoy.')).toBeInTheDocument()
    expect(localStorage.getItem('molt-planned-outfit')).toBeNull()
    const [plan] = await database.plannedOutfits.toArray()
    expect(plan).toEqual(expect.objectContaining({ day: '2026-12-14', garmentIds: ['camisa', 'vaqueros', 'botas'] }))
    expect(await database.outfits.get(plan!.outfitId)).toBeDefined()
  })

  it('from midday until 22:00 dresses for today, with tomorrow to choose (also when going out to dinner)', async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 21, 30))
    const { user } = home()
    expect(await screen.findByRole('heading', { name: 'Para hoy' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Mañana', pressed: false }))
    expect(screen.getByRole('heading', { name: 'Para mañana' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Me lo pongo' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Hoy', pressed: false }))
    expect(screen.getByRole('heading', { name: 'Para hoy' })).toBeInTheDocument()
  })

  it('from 22:00 offers only tomorrow, and takes a plan away', async () => {
    vi.setSystemTime(new Date(2026, 11, 14, 22, 30))
    const { user } = home()
    expect(await screen.findByRole('heading', { name: 'Para mañana' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Día' })).not.toBeInTheDocument()
    await wearOn(user, 'Mañana')
    await user.click(await screen.findByRole('button', { name: 'Quitar lo preparado' }))
    expect(await screen.findByRole('button', { name: 'Me lo pongo' })).toBeInTheDocument()
    expect(await database.plannedOutfits.count()).toBe(0)
  })

  it('guides the first steps: what is missing, then the first outfit, and ticks them off as they are done', async () => {
    const props = { onNavigate: vi.fn(), onOpenGarment: vi.fn(), onAdjust: vi.fn() }
    const { rerender } = render(<HomeScreen garments={[garment('camisa', 'Top')]} loading={false} {...props} />)
    const user = userEvent.setup()
    const steps = await screen.findByRole('region', { name: 'Primeros pasos' })
    expect(within(steps).getByText('0 de 3 hechos')).toBeInTheDocument()
    expect(within(steps).getByText(/Tienes 1 prenda\. Falta una parte de abajo/)).toBeInTheDocument()
    await user.click(within(steps).getByRole('button', { name: 'Añadir prendas' }))
    expect(props.onNavigate).toHaveBeenCalledWith('batch')

    rerender(<HomeScreen garments={wardrobe()} loading={false} {...props} />)
    expect(await within(steps).findByText('1 de 3 hechos')).toBeInTheDocument()
    await user.click(within(steps).getByRole('button', { name: 'Crear outfit' }))
    expect(props.onNavigate).toHaveBeenCalledWith('outfits')

    await wearOn(user, 'Hoy')
    expect(await within(steps).findByText('3 de 3 hechos')).toBeInTheDocument()
    await user.click(within(steps).getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('region', { name: 'Primeros pasos' })).not.toBeInTheDocument()
  })

  it('hides the first steps when asked', async () => {
    const { user } = home()
    await user.click(await screen.findByRole('button', { name: 'Ocultar' }))
    expect(screen.queryByRole('region', { name: 'Primeros pasos' })).not.toBeInTheDocument()
  })

  it('offers the tour while starting out, and not once the first steps are done', async () => {
    const { user } = home()
    await screen.findByRole('button', { name: 'Me lo pongo' })
    expect(screen.getAllByRole('button', { name: /Ver un recorrido \(1 min\)/ }).length).toBeGreaterThan(0)
    await wearOn(user, 'Hoy')
    await screen.findByRole('heading', { name: 'Hoy llevas' })
    await user.click(screen.getByRole('button', { name: 'Cerrar' }))
    expect(screen.queryByRole('button', { name: /Ver un recorrido/ })).not.toBeInTheDocument()
  })
})
