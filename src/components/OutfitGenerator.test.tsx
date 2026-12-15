import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { database } from '../db/database'
import type { Garment, Outfit } from '../types/domain'
import OutfitGenerator from './OutfitGenerator'
import { HOLD_MS } from './pointerDrag'

function makeGarment(id: string, role: Garment['role'], change: Partial<Garment> = {}): Garment {
  return {
    id,
    name: id,
    category: role === 'Top' ? 'Parte superior' : 'Parte inferior',
    subcategory: '',
    colors: ['Azul'],
    seasons: [],
    styles: [],
    dressLevels: ['Diario'],
    role,
    width: 100,
    height: 100,
    confirmedAttributes: [],
    suggestedAttributes: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...change
  }
}

const wardrobe = () => [
  makeGarment('camisa', 'Top'),
  makeGarment('polo', 'Top'),
  makeGarment('vaqueros', 'Bottom'),
  makeGarment('chinos', 'Bottom'),
  makeGarment('zapatillas', 'Calzado')
]

function setup(garments = wardrobe(), extra: Partial<Parameters<typeof OutfitGenerator>[0]> = {}) {
  const onAvailabilityChange = vi.fn().mockResolvedValue(undefined)
  const view = render(<OutfitGenerator garments={garments} onAvailabilityChange={onAvailabilityChange} {...extra} />)
  return { user: userEvent.setup(), onAvailabilityChange, unmount: view.unmount }
}

/** The ideas Molt proposes in the wizard's second step, best first: each a button named «name: garments». */
async function ideas() {
  const list = await screen.findByRole('region', { name: 'Ideas para ti' })
  return within(list).getAllByRole('button').filter((button) => /: /.test(button.getAttribute('aria-label') ?? ''))
}

/** From the ideas, the best one to the studio. */
async function pickIdea(user: ReturnType<typeof userEvent.setup>, index = 0) {
  await user.click((await ideas())[index]!)
}

/** Outfits opens on «Mis outfits»; «Crear outfit», «Sorpréndeme» and the best idea lead to the studio. */
async function studio(garments = wardrobe(), extra: Partial<Parameters<typeof OutfitGenerator>[0]> = {}) {
  const view = setup(garments, extra)
  await view.user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
  await view.user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
  await pickIdea(view.user)
  return view
}

/** The garments on the board, read from the photos of its pieces. */
function onBoard() {
  return within(screen.getByRole('region', { name: 'Outfit' })).queryAllByRole('img').map((image) => image.getAttribute('alt'))
}

async function boardReady() {
  await waitFor(() => expect(onBoard().length).toBeGreaterThan(1))
}

beforeEach(() => localStorage.clear())

// The screen reads each thumbnail from its own store, by garment id.
beforeEach(async () => {
  await database.garmentThumbnails.bulkPut(['camisa', 'polo', 'vaqueros', 'chinos', 'zapatillas', 'lavada'].map((garmentId) => ({ garmentId, thumbnail: new Blob(['t'], { type: 'image/png' }) })))
})

afterEach(async () => {
  await database.open()
  await Promise.all([database.outfits.clear(), database.preferences.clear(), database.outfitFeedback.clear(), database.garmentThumbnails.clear(), database.plannedOutfits.clear(), database.outfitFolders.clear()])
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('OutfitGenerator', () => {
  it('asks for the wardrobe first when it is empty', async () => {
    const onAddGarments = vi.fn()
    const { user } = setup([], { onAddGarments })
    await user.click(await screen.findByRole('button', { name: 'Añadir prendas' }))
    expect(onAddGarments).toHaveBeenCalled()
    expect(screen.queryByRole('tab', { name: 'Mis outfits' })).not.toBeInTheDocument()
  })

  it('opens with an outfit already made, with shoes, and says why', async () => {
    await studio()
    await boardReady()
    const shown = onBoard()
    expect(shown).toContain('zapatillas')
    expect(shown.some((name) => name === 'camisa' || name === 'polo')).toBe(true)
    expect(shown.some((name) => name === 'vaqueros' || name === 'chinos')).toBe(true)
    expect(screen.getByText(/encaje/i)).toBeInTheDocument()
  })

  it('keeps a fixed piece when asking for another combination', async () => {
    const { user } = await studio()
    await boardReady()
    const top = onBoard().find((name) => name === 'camisa' || name === 'polo')!
    await user.click(screen.getByRole('button', { name: `Fijar ${top}` }))
    expect(screen.getByRole('button', { name: `Soltar ${top}` })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Otra con lo fijado' }))
    expect(onBoard()).toContain(top)
  })

  it('changes one piece without touching the others', async () => {
    const { user } = await studio()
    await boardReady()
    const before = onBoard()
    const top = before.find((name) => name === 'camisa' || name === 'polo')!
    await user.click(screen.getByRole('button', { name: `Cambiar ${top}` }))
    const after = onBoard()
    expect(after).not.toContain(top)
    expect(after.filter((name) => name !== 'camisa' && name !== 'polo')).toEqual(before.filter((name) => name !== top))
  })

  it('chooses a garment by hand, which stays fixed, and sends others to the wash from the picker', async () => {
    const { user, onAvailabilityChange } = await studio()
    await boardReady()
    const top = onBoard().find((name) => name === 'camisa' || name === 'polo')!
    const other = top === 'camisa' ? 'polo' : 'camisa'
    await user.click(screen.getByRole('button', { name: new RegExp(`^Elegir parte de arriba: ahora, ${top}`) }))
    const picker = screen.getByRole('dialog', { name: 'Elige parte de arriba' })
    await user.click(within(picker).getByRole('button', { name: `Marcar ${other} como en la lavadora` }))
    expect(onAvailabilityChange).toHaveBeenCalledWith(expect.objectContaining({ id: other, availability: 'laundry' }))
    await user.click(within(picker).getByRole('button', { name: other }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    // The garment's thumbnail is read from the database when it reaches the board.
    await waitFor(() => expect(onBoard()).toContain(other))
    expect(screen.getByRole('button', { name: `Soltar ${other}` })).toBeInTheDocument()
  })

  it('brings back a garment from the wash in the picker', async () => {
    const garments = [...wardrobe(), makeGarment('lavada', 'Top', { availability: 'laundry' })]
    const { user, onAvailabilityChange } = await studio(garments)
    await boardReady()
    expect(onBoard()).not.toContain('lavada')
    const top = onBoard().find((name) => name === 'camisa' || name === 'polo')!
    await user.click(screen.getByRole('button', { name: new RegExp(`^Elegir parte de arriba: ahora, ${top}`) }))
    await user.click(screen.getByRole('button', { name: 'Marcar lavada como disponible' }))
    expect(onAvailabilityChange).toHaveBeenCalledWith(expect.objectContaining({ id: 'lavada', availability: 'available' }))
  })

  it('saves and wears the same outfit as a single record, with feedback', async () => {
    const { user } = await studio()
    await boardReady()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    // Saving shows the outfit, with a name already proposed.
    const dialog = within(screen.getByRole('dialog', { name: 'Guardar outfit' }))
    // An original name, from the colour, the plan and the season, never the garments' names; «Otro nombre» changes it.
    const nameField = dialog.getByRole('textbox', { name: 'Nombre' }) as HTMLInputElement
    const proposed = nameField.value
    expect(proposed).toBeTruthy()
    expect(proposed).not.toMatch(/camisa|polo|vaqueros|chinos|zapatillas/)
    await user.click(dialog.getByRole('button', { name: 'Otro nombre' }))
    expect(nameField.value).not.toBe(proposed)
    await user.click(dialog.getByRole('button', { name: 'Guardar en Mis outfits' }))
    expect(await screen.findByRole('button', { name: 'Guardado' })).toBeDisabled()
    expect(screen.getByText(/está en Mis outfits/)).toBeInTheDocument()
    // «Me lo pongo» asks the day: today is recorded as worn.
    await user.click(screen.getByRole('button', { name: 'Me lo pongo' }))
    await user.click(within(screen.getByRole('dialog', { name: '¿Qué día te lo pones?' })).getByRole('button', { name: /^Hoy/ }))
    expect(await screen.findByText('Apuntado: te lo pones hoy.')).toBeInTheDocument()

    const outfits = await database.outfits.toArray()
    expect(outfits).toHaveLength(1)
    expect(outfits[0]).toEqual(expect.objectContaining({ favorite: true, wornAt: expect.any(String) }))
    expect((await database.outfitFeedback.toArray()).map((event) => event.type).sort()).toEqual(['saved', 'worn'])

    // Today is already down; tomorrow is planned, still the same outfit, and does not count as worn.
    await user.click(screen.getByRole('button', { name: 'Me lo pongo' }))
    const picker = within(screen.getByRole('dialog', { name: '¿Qué día te lo pones?' }))
    expect(picker.getByRole('button', { name: /^Hoy/ })).toBeDisabled()
    await user.click(picker.getByRole('button', { name: /^Mañana/ }))
    expect(await screen.findByText('Planificado para mañana: está en el calendario.')).toBeInTheDocument()
    const [plan] = await database.plannedOutfits.toArray()
    expect(plan).toEqual(expect.objectContaining({ outfitId: outfits[0]!.id }))
    expect(await database.outfits.count()).toBe(1)
    expect(await database.outfitFeedback.where('type').equals('worn').count()).toBe(1)
  })

  it('follows the hour like Inicio: tomorrow from 22:00, and «Hoy / Mañana» from midday', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 11, 14, 23, 0))
      const { user, unmount } = setup()
      await user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
      expect(screen.getByText(/Molt te propone outfits para mañana/)).toBeInTheDocument()
      await user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
      expect(await screen.findByText(/Elegidas por Molt para mañana/)).toBeInTheDocument()
      expect(screen.queryByRole('group', { name: 'Día' })).not.toBeInTheDocument()
      unmount()

      vi.setSystemTime(new Date(2026, 11, 14, 15, 0))
      const second = setup()
      await second.user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
      await second.user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
      expect(await screen.findByText(/Elegidas por Molt para hoy/)).toBeInTheDocument()
      await second.user.click(within(screen.getByRole('group', { name: 'Día' })).getByRole('button', { name: 'Mañana' }))
      expect(await screen.findByText(/Elegidas por Molt para mañana/)).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not propose a discarded combination again', async () => {
    const { user } = await studio()
    await boardReady()
    const discarded = [...onBoard()].sort().join()
    await user.click(screen.getByRole('button', { name: 'No me convence' }))
    await screen.findByText(/no volveremos a proponer/)
    expect([...onBoard()].sort().join()).not.toBe(discarded)
    expect(await database.outfitFeedback.toArray()).toEqual([expect.objectContaining({ type: 'dislike' })])
  })

  it('starts empty and completes the outfit around what was chosen', async () => {
    const { user } = await studio()
    await boardReady()
    await user.click(screen.getByRole('button', { name: 'Empezar de cero' }))
    expect(within(screen.getByRole('region', { name: 'Outfit' })).queryAllByRole('img')).toHaveLength(0)
    await user.click(screen.getByRole('button', { name: 'Elegir parte de abajo' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'chinos' }))
    // Each thumbnail is read from the database when its piece appears.
    await waitFor(() => expect(onBoard()).toEqual(['chinos']))
    await user.click(screen.getByRole('button', { name: 'Completar el outfit' }))
    await waitFor(() => expect(onBoard().some((name) => name === 'camisa' || name === 'polo')).toBe(true))
    expect(onBoard()).toContain('chinos')
  })

  it('opens the studio with the idea chosen in Inicio, and its ideas are one step back', async () => {
    const { user } = setup(wardrobe(), { startLook: { garmentIds: ['polo', 'chinos', 'zapatillas'], name: 'Paseo en azul', nonce: 1 } })
    expect(await screen.findByRole('heading', { level: 1, name: /Crear outfit/ })).toBeInTheDocument()
    await waitFor(() => expect([...onBoard()].sort()).toEqual(['chinos', 'polo', 'zapatillas']))
    await user.click(screen.getByRole('button', { name: /Ideas/ }))
    expect((await ideas()).length).toBeGreaterThan(0)
  })

  it('starts around the garment it comes from: its ideas all have it, and it stays fixed', async () => {
    const { user } = setup(wardrobe(), { startGarmentId: { id: 'polo', nonce: 1 } })
    const found = await ideas()
    expect(found.length).toBeGreaterThan(0)
    for (const idea of found) expect(idea.getAttribute('aria-label')).toMatch(/polo/)
    await pickIdea(user)
    await boardReady()
    expect(onBoard()).toContain('polo')
    expect(screen.getByRole('button', { name: 'Soltar polo' })).toBeInTheDocument()
  })

  it('on a phone shows the ideas one at a time, to go through with the arrows or a swipe', async () => {
    const original = window.matchMedia
    const phone = vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({ ...original(query), matches: query === '(max-width: 720px)' }))
    try {
      const { user } = setup()
      await user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
      await user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
      const first = await ideas()
      expect(first).toHaveLength(1)
      const firstName = first[0]!.getAttribute('aria-label')
      const pager = screen.getByRole('group', { name: 'Ideas de outfit' })
      expect(within(pager).getByText(/^Idea 1 de \d+$/)).toBeInTheDocument()
      await user.click(within(pager).getByRole('button', { name: 'Idea siguiente' }))
      await waitFor(() => expect(within(pager).getByText(/^Idea 2 de \d+$/)).toBeInTheDocument())
      const second = await ideas()
      expect(second[0]!.getAttribute('aria-label')).not.toBe(firstName)
      // Touching the card takes it to the studio.
      await user.click(second[0]!)
      await boardReady()
      expect(screen.getByRole('button', { name: /^Ver las prendas \(\d+\)$/ })).toHaveAttribute('aria-expanded', 'false')
    } finally {
      phone.mockRestore()
    }
  })

  it('tells what is missing when no outfit can be made', async () => {
    const { user } = setup([makeGarment('camisa', 'Top')])
    await user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
    await user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
    expect(await screen.findByRole('status')).toHaveTextContent(/una de abajo/)
  })

  it('creates in three steps: how to begin, the ideas, and the studio with the one chosen', async () => {
    const { user } = setup()
    await user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
    expect(screen.getByRole('heading', { name: '¿Cómo quieres empezar?' })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Outfit' })).not.toBeInTheDocument()

    // By style, on a screen of its own: the plan chosen is the studio's.
    await user.click(screen.getByRole('button', { name: /Por estilo/ }))
    expect(screen.getByRole('heading', { name: '¿Para qué es?' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Sorpréndeme/ })).not.toBeInTheDocument()
    // A plan the wardrobe cannot make says so on its card; the choice so far is summed up by «Ver ideas».
    expect(within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'Formal' })).toHaveAccessibleDescription('Ninguna prenda marcada como formal')
    expect(screen.getByText(/cualquier estética/)).toBeInTheDocument()
    await user.click(within(screen.getByRole('group', { name: 'Plan' })).getByRole('button', { name: 'Arreglado' }))
    await user.click(screen.getByRole('button', { name: 'Ver ideas' }))
    expect(screen.getByText(/^Arreglado\./)).toBeInTheDocument()
    const found = await ideas()
    expect(found.length).toBeGreaterThan(1)
    const [name, garments] = found[1]!.getAttribute('aria-label')!.split(': ')
    await user.click(found[1]!)
    await boardReady()
    expect([...onBoard()].sort().join(', ')).toBe(garments!.split(', ').sort().join(', '))
    expect(screen.getByRole('button', { name: 'Arreglado', pressed: true })).toBeInTheDocument()
    // The idea's name is the one proposed on saving.
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    expect(within(screen.getByRole('dialog', { name: 'Guardar outfit' })).getByRole('textbox', { name: 'Nombre' })).toHaveValue(name)
    await user.keyboard('{Escape}')

    // Back to the first step, from the steps above.
    await user.click(within(screen.getByRole('list', { name: 'Pasos' })).getByRole('button', { name: /Empezar/ }))
    await user.click(screen.getByRole('button', { name: /Desde una prenda/ }))
    expect(screen.getByRole('heading', { name: '¿Con qué prenda?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Empezar con chinos' }))
    for (const idea of await ideas()) expect(idea.getAttribute('aria-label')).toMatch(/chinos/)
    expect(screen.getByText(/^Con chinos/)).toBeInTheDocument()

    // From the ideas back to the garment's screen, and from it to the four ways to begin.
    await user.click(screen.getByRole('button', { name: 'Cambiar prenda' }))
    expect(screen.getByRole('heading', { name: '¿Con qué prenda?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cómo empezar' }))
    await user.click(screen.getByRole('button', { name: /Desde cero/ }))
    expect(screen.getByRole('button', { name: 'Elegir parte de abajo' })).toBeInTheDocument()
    expect(within(screen.getByRole('region', { name: 'Outfit' })).queryAllByRole('img')).toHaveLength(0)
  })

  it('keeps its settings behind an icon, with how an outfit is scored', async () => {
    const { user } = setup()
    await user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
    expect(screen.queryByText('Cómo elige Molt los outfits')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    const dialog = screen.getByRole('dialog', { name: 'Ajustes' })
    expect(within(dialog).getByText('Cómo elige Molt los outfits')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'A mano' }))
    const degrees = within(dialog).getByRole('spinbutton', { name: /Temperatura a mano/ })
    expect(degrees).toHaveValue(18)
    await user.clear(degrees)
    await user.type(degrees, '12')
    await user.click(within(dialog).getByRole('button', { name: 'Un grado más' }))
    await user.click(within(dialog).getByRole('button', { name: 'Un grado menos' }))
    // Colours are tapped, not typed.
    await user.click(within(within(dialog).getByRole('group', { name: 'Colores preferidos' })).getByRole('button', { name: 'Azul marino' }))
    expect(within(dialog).getByText('Azul marino')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Ajustes' })).not.toBeInTheDocument()
    // Something set: the icon says so.
    expect(screen.getByRole('button', { name: /^Ajustes: 12 °C/ })).toHaveAttribute('data-set', 'true')
  })

  it('shows more ideas on asking, none of them repeated', async () => {
    const { user } = setup()
    await user.click((await screen.findAllByRole('button', { name: 'Crear outfit' }))[0]!)
    await user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
    const before = (await ideas()).map((idea) => idea.getAttribute('aria-label')!.split(': ')[1])
    await user.click(screen.getByRole('button', { name: 'Ver más ideas' }))
    const after = (await ideas()).map((idea) => idea.getAttribute('aria-label')!.split(': ')[1])
    expect(after.length).toBeGreaterThanOrEqual(before.length)
    expect(new Set(after.map((garments) => garments!.split(', ').sort().join())).size).toBe(after.length)
    const names = (await ideas()).map((idea) => idea.getAttribute('aria-label')!.split(': ')[0])
    expect(new Set(names).size).toBe(names.length)
  })

  it('opens on Mis outfits, with a button to create one', async () => {
    const { user } = setup()
    expect(await screen.findByText('Aún no hay outfits.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /Mis outfits/ })).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Outfit' })).not.toBeInTheDocument()
    await user.click(screen.getAllByRole('button', { name: 'Crear outfit' })[0]!)
    expect(screen.getByRole('heading', { name: /Crear outfit/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '¿Cómo quieres empezar?' })).toBeInTheDocument()
  })

  it('saves an outfit, which can then be renamed, opened and deleted in Mis outfits', async () => {
    const { user } = await studio()
    await boardReady()
    const shown = onBoard()
    await user.click(screen.getByRole('button', { name: 'Mis outfits' }))
    expect(await screen.findByText('Aún no hay outfits.')).toBeInTheDocument()
    // «Crear outfit» starts again; the same plan gives the same best idea.
    await user.click(screen.getAllByRole('button', { name: 'Crear outfit' })[0]!)
    await user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
    await pickIdea(user)
    await boardReady()
    expect([...onBoard()].sort()).toEqual([...shown].sort())

    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    const name = within(screen.getByRole('dialog', { name: 'Guardar outfit' })).getByRole('textbox', { name: 'Nombre' })
    await user.clear(name)
    await user.type(name, 'Oficina{Enter}')
    await screen.findByRole('button', { name: 'Guardado' })
    await user.click(screen.getByRole('button', { name: 'Ver Mis outfits' }))
    const card = (await screen.findByRole('textbox', { name: 'Nombre del outfit' })).closest('article')!
    expect(within(card).getByText('Idea de Molt')).toBeInTheDocument()
    const title = within(card).getByRole('textbox', { name: 'Nombre del outfit' })
    expect(title).toHaveValue('Oficina')
    await user.clear(title)
    // Enter confirms the name, without a line break in it (the field wraps a long name onto more lines).
    await user.type(title, 'Reunión{Enter}')
    expect(title).not.toHaveFocus()
    await waitFor(async () => expect((await database.outfits.toArray())[0]?.name).toBe('Reunión'))
    expect(title).toHaveValue('Reunión')

    // In front only «Me lo pongo hoy»; turned, the card shows its garments, with «Cambiar» and «Eliminar».
    expect(within(card).queryByRole('button', { name: 'Cambiar Reunión' })).not.toBeInTheDocument()
    const flip = await screen.findByRole('button', { name: 'Reunión: dar la vuelta para ver sus prendas' })
    expect(flip).toHaveAttribute('aria-pressed', 'false')
    await user.click(flip)
    expect(flip).toHaveAttribute('aria-pressed', 'true')
    for (const garment of shown) expect(within(flip).getByText(garment!)).toBeInTheDocument()
    await user.click(within(flip).getByRole('button', { name: 'Cambiar Reunión' }))
    await waitFor(() => expect(onBoard().sort()).toEqual([...shown].sort()))

    await user.click(screen.getByRole('button', { name: 'Mis outfits' }))
    await user.click(await screen.findByRole('button', { name: 'Reunión: dar la vuelta para ver sus prendas' }))
    await user.click(await screen.findByRole('button', { name: 'Eliminar Reunión' }))
    await user.click(await screen.findByRole('button', { name: 'Eliminar outfit' }))
    await waitFor(async () => expect(await database.outfits.count()).toBe(0))
  })

  it('shows the saved outfits in one row: all, folders of the user, occasion and season; one only worn is not there', async () => {
    const garments = [
      makeGarment('camisa', 'Top'),
      makeGarment('vaqueros', 'Bottom'),
      makeGarment('polo', 'Top', { seasons: ['Verano'] }),
      makeGarment('chinos', 'Bottom', { seasons: ['Primavera', 'Verano'] }),
      makeGarment('zapatillas', 'Calzado')
    ]
    const outfit = (id: string, name: string, change: Partial<Outfit>): Outfit => ({ id, name, garmentIds: [], occasion: 'Diario', score: 0, createdAt: '2026-12-01T10:00:00.000Z', favorite: false, ...change })
    await database.outfits.bulkAdd([
      outfit('oficina', 'Oficina', { kind: 'manual', garmentIds: ['camisa', 'vaqueros'] }),
      outfit('cena', 'Cena', { favorite: true, occasion: 'Arreglado', garmentIds: ['polo', 'chinos'] }),
      outfit('puesto', 'Solo puesto', { garmentIds: ['camisa', 'chinos'], wornAt: '2026-12-10T08:00:00.000Z' })
    ])
    const { user } = setup(garments)
    const cards = async () => (await screen.findAllByRole('button', { name: /: dar la vuelta para ver sus prendas$/ })).map((card) => card.getAttribute('aria-label')!.split(':')[0]).sort()
    expect(await cards()).toEqual(['Cena', 'Oficina'])

    // One row: occasion and season are one choice more, like a folder. Summer is in both, so it is not offered.
    const row = screen.getByRole('group', { name: 'Mostrar' })
    expect(within(row).getByRole('button', { name: /^Todos/ })).toHaveAttribute('aria-pressed', 'true')
    expect(within(row).queryByRole('button', { name: 'Verano' })).not.toBeInTheDocument()
    await user.click(within(row).getByRole('button', { name: 'Arreglado' }))
    expect(await cards()).toEqual(['Cena'])
    await user.click(within(row).getByRole('button', { name: 'Invierno' }))
    expect(within(row).getByRole('button', { name: 'Arreglado' })).toHaveAttribute('aria-pressed', 'false')
    expect(await cards()).toEqual(['Oficina'])
    await user.click(within(row).getByRole('button', { name: /^Todos/ }))

    // A new folder (the folder-with-plus button) opens, empty; an outfit goes in from the back of its card.
    await user.click(screen.getByRole('button', { name: 'Nueva carpeta' }))
    await user.type(screen.getByRole('textbox', { name: 'Nombre de la carpeta' }), 'Trabajo{Enter}')
    expect(await screen.findByText(/Esta carpeta está vacía/)).toBeInTheDocument()
    expect(within(row).getByRole('button', { name: /^Trabajo/ })).toHaveAttribute('aria-pressed', 'true')
    await user.click(within(row).getByRole('button', { name: /^Todos/ }))
    await user.click(screen.getByRole('button', { name: 'Oficina: dar la vuelta para ver sus prendas' }))
    await user.click(await screen.findByRole('button', { name: 'Carpetas de Oficina' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Carpetas de Oficina' })).getByRole('checkbox', { name: 'Trabajo' }))
    const [trabajo] = await database.outfitFolders.toArray()
    await waitFor(async () => expect((await database.outfits.get('oficina'))?.folderIds).toEqual([trabajo!.id]))
    await user.click(within(screen.getByRole('dialog', { name: 'Carpetas de Oficina' })).getByRole('button', { name: 'Hecho' }))
    await user.click(within(row).getByRole('button', { name: /^Trabajo/ }))
    expect(within(row).getByRole('button', { name: /^Trabajo/ })).toHaveTextContent(/^Trabajo\s*1$/)
    expect(await cards()).toEqual(['Oficina'])

    // The open folder's «⋯»: renamed, then deleted; its outfits stay.
    await user.click(screen.getByRole('button', { name: 'Opciones de Trabajo' }))
    await user.click(screen.getByRole('button', { name: 'Renombrar' }))
    const rename = screen.getByRole('textbox', { name: 'Nuevo nombre de la carpeta' })
    await user.clear(rename)
    await user.type(rename, 'Oficina diaria{Enter}')
    expect(await within(row).findByRole('button', { name: /^Oficina diaria/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Opciones de Oficina diaria' }))
    await user.click(screen.getByRole('button', { name: 'Borrar carpeta' }))
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Borrar carpeta' }))
    await waitFor(async () => expect(await database.outfitFolders.count()).toBe(0))
    expect((await database.outfits.get('oficina'))?.folderIds).toEqual([])
    expect(await cards()).toEqual(['Cena', 'Oficina'])
  })

  it('files an outfit held and dragged onto a folder, and moves it from one folder to another', async () => {
    const garments = [makeGarment('camisa', 'Top'), makeGarment('vaqueros', 'Bottom'), makeGarment('zapatillas', 'Calzado')]
    await database.outfitFolders.bulkAdd([
      { id: 'trabajo', name: 'Trabajo', createdAt: '2026-12-01T10:00:00.000Z' },
      { id: 'bodas', name: 'Bodas', createdAt: '2026-12-02T10:00:00.000Z' }
    ])
    await database.outfits.add({ id: 'oficina', name: 'Oficina', kind: 'manual', garmentIds: ['camisa', 'vaqueros'], occasion: 'Diario', score: 0, createdAt: '2026-12-01T10:00:00.000Z', favorite: false })
    setup(garments)
    const row = await screen.findByRole('group', { name: 'Mostrar' })
    const card = (await screen.findByRole('button', { name: 'Oficina: dar la vuelta para ver sus prendas' })).closest('.saved-drag')!
    const under = vi.fn<(x: number, y: number) => Element | null>()
    const original = document.elementFromPoint
    document.elementFromPoint = under
    // jsdom has no PointerEvent: a mouse event with the pointer's id and kind stands in.
    const hadPointerEvent = 'PointerEvent' in window
    class TestPointerEvent extends MouseEvent {
      pointerId: number
      pointerType: string
      constructor(type: string, init: PointerEventInit = {}) {
        super(type, init)
        this.pointerId = init.pointerId ?? 0
        this.pointerType = init.pointerType ?? 'mouse'
      }
    }
    if (!hadPointerEvent) Object.assign(window, { PointerEvent: TestPointerEvent })
    try {
      /** Holds the card still, then drags it onto the element and lets go. */
      const dragOnto = async (target: Element) => {
        under.mockReturnValue(card)
        fireEvent.pointerDown(card, { button: 0, pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 })
        await new Promise((resolve) => setTimeout(resolve, HOLD_MS + 50))
        under.mockReturnValue(target)
        fireEvent.pointerMove(window, { pointerId: 1, clientX: 200, clientY: 20 })
        fireEvent.pointerUp(window, { pointerId: 1, clientX: 200, clientY: 20 })
      }
      await dragOnto(within(row).getByRole('button', { name: /^Trabajo/ }))
      await waitFor(async () => expect((await database.outfits.get('oficina'))?.folderIds).toEqual(['trabajo']))
      expect(await screen.findByText('«Oficina» está en Trabajo.')).toBeInTheDocument()

      // From the open folder, onto another: it moves.
      fireEvent.click(within(row).getByRole('button', { name: /^Trabajo/ }))
      const inFolder = (await screen.findByRole('button', { name: 'Oficina: dar la vuelta para ver sus prendas' })).closest('.saved-drag')!
      under.mockReturnValue(inFolder)
      fireEvent.pointerDown(inFolder, { button: 0, pointerId: 2, pointerType: 'mouse', clientX: 10, clientY: 10 })
      await new Promise((resolve) => setTimeout(resolve, HOLD_MS + 50))
      // The folders come up from the bottom while dragging.
      const tray = document.querySelector('.folder-tray')!
      expect(tray).toHaveTextContent('Sacar de Trabajo')
      under.mockReturnValue(tray.querySelector('[data-drop-folder="bodas"]'))
      fireEvent.pointerMove(window, { pointerId: 2, clientX: 200, clientY: 400 })
      expect(document.querySelector('.card-drag-ghost')).toHaveTextContent('Soltar: se mueve a Bodas')
      fireEvent.pointerUp(window, { pointerId: 2, clientX: 200, clientY: 400 })
      await waitFor(async () => expect((await database.outfits.get('oficina'))?.folderIds).toEqual(['bodas']))
      expect(document.querySelector('.folder-tray')).toBeNull()
    } finally {
      document.elementFromPoint = original
      if (!hadPointerEvent) Reflect.deleteProperty(window, 'PointerEvent')
    }
  })

  it('saves an outfit from the studio into a folder made in the same dialog', async () => {
    await database.outfitFolders.add({ id: 'trabajo', name: 'Trabajo', createdAt: '2026-12-01T10:00:00.000Z' })
    const { user } = await studio()
    await boardReady()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    const dialog = screen.getByRole('dialog', { name: 'Guardar outfit' })
    await user.click(within(dialog).getByRole('checkbox', { name: 'Trabajo' }))
    await user.type(within(dialog).getByRole('textbox', { name: 'Nombre de la nueva carpeta' }), 'Viajes{Enter}')
    expect(await within(dialog).findByRole('checkbox', { name: 'Viajes' })).toBeChecked()
    // Enter in the folder field makes the folder; it does not save the outfit yet.
    expect(await database.outfits.count()).toBe(0)
    await user.click(within(dialog).getByRole('button', { name: 'Guardar en Mis outfits' }))
    await screen.findByRole('button', { name: 'Guardado' })
    const [saved] = await database.outfits.toArray()
    const viajes = (await database.outfitFolders.toArray()).find((folder) => folder.name === 'Viajes')!
    expect(saved!.folderIds?.slice().sort()).toEqual(['trabajo', viajes.id].sort())
  })
  it('changes a saved outfit in place, and «Crear outfit» then starts a new one', async () => {
    const { user } = await studio()
    await boardReady()
    const proposal = [...onBoard()].sort()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Guardar outfit' })).getByRole('button', { name: 'Guardar en Mis outfits' }))
    await screen.findByRole('button', { name: 'Guardado' })
    const [stored] = await database.outfits.toArray()

    // «Cambiar» opens it, says so, and saving changes that same outfit.
    await user.click(screen.getByRole('button', { name: 'Ver Mis outfits' }))
    await user.click(await screen.findByRole('button', { name: /dar la vuelta para ver sus prendas/ }))
    await user.click(await screen.findByRole('button', { name: `Cambiar ${stored!.name}` }))
    expect(screen.getByRole('heading', { name: /Cambiar outfit/ })).toBeInTheDocument()
    expect(screen.getByText(/Cambiando/)).toHaveTextContent(stored!.name!)
    expect(screen.getByRole('button', { name: 'Guardado' })).toBeDisabled()
    await boardReady()
    const top = onBoard().find((name) => name === 'camisa' || name === 'polo')!
    await user.click(screen.getByRole('button', { name: `Cambiar ${top}` }))
    await user.click(screen.getByRole('button', { name: 'Guardar cambios' }))
    expect(await screen.findByText(/Cambios guardados/)).toBeInTheDocument()
    const outfits = await database.outfits.toArray()
    expect(outfits).toHaveLength(1)
    expect(outfits[0]).toEqual(expect.objectContaining({ id: stored!.id, name: stored!.name }))
    expect(outfits[0]!.garmentIds).not.toContain(top)

    // Back in «Mis outfits», «Crear outfit» is a new outfit: today's proposal, not the one just changed.
    await user.click(screen.getByRole('button', { name: 'Mis outfits' }))
    await user.click(screen.getAllByRole('button', { name: 'Crear outfit' })[0]!)
    expect(screen.getByRole('heading', { name: /Crear outfit/ })).toBeInTheDocument()
    expect(screen.queryByText(/Cambiando/)).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '¿Cómo quieres empezar?' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Sorpréndeme/ }))
    await pickIdea(user)
    await boardReady()
    expect([...onBoard()].sort()).toEqual(proposal)
    // The saved outfit now has other garments, so this proposal is a new one to save.
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
  })

  it('does not propose again, as a new outfit, one already in Mis outfits', async () => {
    const first = await studio()
    await boardReady()
    const saved = [...onBoard()].sort()
    await first.user.click(screen.getByRole('button', { name: 'Guardar' }))
    await first.user.click(within(screen.getByRole('dialog', { name: 'Guardar outfit' })).getByRole('button', { name: 'Guardar en Mis outfits' }))
    await screen.findByRole('button', { name: 'Guardado' })
    first.unmount()

    await studio()
    await boardReady()
    expect([...onBoard()].sort()).not.toEqual(saved)
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
  })

  it('still proposes a saved outfit when it is the only one that can be made', async () => {
    const only = [makeGarment('camisa', 'Top'), makeGarment('vaqueros', 'Bottom')]
    await database.outfits.put({ id: 'o', garmentIds: ['camisa', 'vaqueros'], occasion: 'Diario', kind: 'generated', score: 80, createdAt: '2026-11-01T00:00:00.000Z', favorite: true })
    await studio(only)
    await boardReady()
    expect([...onBoard()].sort()).toEqual(['camisa', 'vaqueros'])
    expect(screen.getByRole('button', { name: 'Guardado' })).toBeDisabled()
  })

  it('closes the save dialog without saving', async () => {
    const { user } = await studio()
    await boardReady()
    await user.click(screen.getByRole('button', { name: 'Guardar' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeEnabled()
    expect(await database.outfits.count()).toBe(0)
  })

  it('remembers preferences as they are chosen', async () => {
    const { user } = await studio()
    await boardReady()
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    await user.click(within(screen.getByRole('group', { name: 'Estilo preferido' })).getByRole('button', { name: 'Formal' }))
    await waitFor(async () => expect((await database.preferences.get('current'))?.preferredDressLevel).toBe('Formal'))
  })
})
