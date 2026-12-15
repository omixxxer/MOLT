import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from './App'
import { database } from '../db/database'
import { analyzeGarmentImage, readGarmentLabels } from '../ai/clothingAnalyzer'
import { importWardrobeBackup, readWardrobeBackup } from '../db/wardrobeBackup'
import { cutOutGarments } from '../ai/cutout'

// Only the functions that load models are replaced; the rest (e.g. labelSize) are the real ones.
vi.mock('../ai/clothingAnalyzer', async (importOriginal) => ({
  ...await importOriginal<typeof import('../ai/clothingAnalyzer')>(),
  analyzeGarmentImage: vi.fn(),
  readGarmentLabels: vi.fn(),
  MODEL_DOWNLOAD_SIZE: 'test model'
}))

vi.mock('../components/PatternWaves.jsx', () => ({ default: () => null }))

// Cutting out loads a model too; only called when an analysis gives a segmentation.
vi.mock('../ai/cutout', async (importOriginal) => ({
  ...await importOriginal<typeof import('../ai/cutout')>(),
  cutOutGarments: vi.fn(),
  cutoutColors: vi.fn(async () => [])
}))

// A test photo named «name|seconds.jpg» was taken at that second; others have no capture time.
vi.mock('../ai/photoTime', () => ({
  captureTime: vi.fn(async (photo: Blob) => {
    const seconds = (photo as File).name?.match(/\|(\d+)\./)?.[1]
    return seconds ? Date.UTC(2026, 10, 20, 12, 0, Number(seconds)) : undefined
  })
}))

// Reading and writing backups is tested in wardrobeBackup.test.ts with real Blobs; here only the flow.
vi.mock('../db/wardrobeBackup', () => ({
  readWardrobeBackup: vi.fn(),
  importWardrobeBackup: vi.fn(),
  createWardrobeBackup: vi.fn()
}))

vi.mock('../db/imageProcessing', () => ({
  reducePhoto: async (photo: Blob) => photo,
  createThumbnail: async () => ({
    thumbnail: new Blob(['thumbnail'], { type: 'image/jpeg' }),
    width: 120,
    height: 180
  })
}))

/** «Añadir una prenda» in an empty wardrobe, «＋ Añadir prendas» in the heading once there are garments. */
const addGarment = /^(＋ )?añadir (una )?prendas?$/i

const plainGarment = (id: string, name: string) => ({
  id, name, category: 'Parte superior' as const, subcategory: 'Camisa', colors: [], seasons: [], styles: [],
  dressLevels: [], role: 'Top' as const, width: 10, height: 10,
  confirmedAttributes: [], suggestedAttributes: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
})

async function renderInWardrobe() {
  render(<App />)
  await userEvent.setup().click(await screen.findByRole('link', { name: /Armario/ }))
}

afterEach(async () => {
  await Promise.all([database.garments.clear(), database.garmentPhotos.clear(), database.garmentThumbnails.clear()])
  localStorage.clear()
  vi.mocked(analyzeGarmentImage).mockReset()
  vi.restoreAllMocks()
})

describe('wardrobe flow', () => {
  it('imports a backup from Ajustes → Copias de seguridad, letting the user merge it with the current wardrobe', async () => {
    await database.garments.add({
      id: 'local', name: 'Camisa', category: 'Parte superior', subcategory: 'Camisa', colors: [], seasons: [], styles: [],
      dressLevels: [], role: 'Top', width: 10, height: 10,
      confirmedAttributes: [], suggestedAttributes: [], createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z'
    })
    vi.mocked(readWardrobeBackup).mockResolvedValue({
      exportedAt: '2026-10-30T12:00:00.000Z', garments: [], outfits: [], preferences: [], outfitFeedback: [], trendPacks: [],
      garmentCodeCounters: []
    })
    vi.mocked(importWardrobeBackup).mockResolvedValue({ added: 2, updated: 1, unchanged: 0, recoded: 1, outfits: 3 })
    const user = userEvent.setup()
    await renderInWardrobe()
    await screen.findByRole('button', { name: 'Camisa' })

    // Armario keeps no «Datos» menu: copies are in Ajustes.
    expect(screen.queryByText('Datos')).not.toBeInTheDocument()
    await user.click(screen.getByRole('link', { name: 'Ajustes' }))
    await user.click(await screen.findByRole('button', { name: /^Copias de seguridad/ }))
    expect(screen.getByRole('button', { name: /exportar copia del armario/i })).toBeEnabled()
    await user.upload(screen.getByLabelText('Seleccionar copia del armario'), new File(['zip'], 'molt-armario.zip', { type: 'application/zip' }))
    expect(await screen.findByText(/copia del 30 de octubre de 2026/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Combinar con mi armario' }))

    expect(importWardrobeBackup).toHaveBeenCalledWith(expect.objectContaining({ exportedAt: '2026-10-30T12:00:00.000Z' }), 'merge')
    expect(await screen.findByText(/Copia importada: 2 prendas añadidas, 1 actualizada, 3 outfits\. 1 prenda ha recibido un código nuevo/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Combinar con mi armario' })).not.toBeInTheDocument()
  })

  it('opens every setting from the button at the top right: an index whose rows open their own page', async () => {
    vi.mocked(readWardrobeBackup).mockResolvedValue({
      exportedAt: '2026-10-30T12:00:00.000Z', garments: [], outfits: [], preferences: [], outfitFeedback: [], trendPacks: [],
      garmentCodeCounters: []
    })
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('link', { name: 'Ajustes' }))
    expect(await screen.findByRole('heading', { level: 1, name: /Ajustes/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Ajustes' })).toHaveAttribute('aria-current', 'page')
    expect(window.location.hash).toBe('#ajustes')

    expect(screen.getByRole('button', { name: 'Estilo y colores: Sin preferencias' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Acerca de Molt: Versión / })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Privacidad' })).toHaveAttribute('href', '/privacidad.html')
    expect(screen.getByRole('button', { name: /Ver un recorrido/ })).toBeInTheDocument()

    // Saved at once, where Outfits reads it; the index says what was chosen.
    await user.click(screen.getByRole('button', { name: 'Estilo y colores: Sin preferencias' }))
    expect(screen.getByRole('heading', { level: 1, name: /Estilo y colores/ })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Negro' }))
    await waitFor(async () => expect((await database.preferences.get('current'))?.preferredColors).toEqual(['Negro']))
    await user.click(screen.getByRole('button', { name: 'Restablecer' }))
    await waitFor(async () => expect((await database.preferences.get('current'))?.preferredColors).toEqual([]))
    await user.click(screen.getByRole('button', { name: 'Negro' }))
    await user.click(screen.getByRole('button', { name: 'Ajustes' }))
    expect(await screen.findByRole('button', { name: 'Estilo y colores: 1 color' })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Ciudad del tiempo/ }))
    expect(screen.getByRole('region', { name: 'Tu ciudad' })).toBeInTheDocument()
    // Back (the phone's, or the browser's) returns to the index.
    window.history.back()
    expect(await screen.findByRole('button', { name: /^Copias de seguridad/ })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /^Copias de seguridad/ }))
    expect(screen.getByRole('region', { name: 'Estado de las copias' })).toHaveTextContent('Última copia en archivoNinguna')
    await user.upload(screen.getByLabelText('Seleccionar copia del armario'), new File(['zip'], 'molt-armario.zip', { type: 'application/zip' }))
    expect(await screen.findByText(/copia del 30 de octubre de 2026/)).toBeInTheDocument()
    await database.preferences.clear()
  })

  it('keeps adding garments inside the wardrobe flow, not in bottom navigation', async () => {
    const user = userEvent.setup()
    await renderInWardrobe()

    // The note on where the data is kept opens the privacy policy.
    expect(screen.getByRole('link', { name: /Tu armario se guarda en este navegador/ })).toHaveAttribute('href', '/privacidad.html')
    const navigation = screen.getByRole('navigation', { name: 'Navegación principal' })
    expect(navigation).toHaveTextContent('Armario')
    expect(navigation).toHaveTextContent('Outfits')
    expect(navigation).toHaveTextContent('Maleta')
    expect(navigation).toHaveTextContent('Inicio')
    expect(navigation).toHaveTextContent('Historial')
    expect(navigation).not.toHaveTextContent('Añadir')
    await user.click(await screen.findByRole('button', { name: addGarment }))
    expect(screen.getByRole('heading', { name: /añadir prenda/i })).toBeInTheDocument()
  })

  it('asks «¿Ya la tienes?» when the new garment looks like one in the wardrobe', async () => {
    await database.garments.add({ ...plainGarment('old', 'Sudadera gris'), code: 'SUD-001', subcategory: 'Sudadera', colors: ['Gris'] })
    await database.garments.add({ ...plainGarment('black', 'Sudadera negra'), subcategory: 'Sudadera', colors: ['Negro'] })
    vi.mocked(analyzeGarmentImage).mockResolvedValue({
      category: 'Parte superior', subcategory: 'Sudadera', colors: ['Gris'], alternatives: [],
      confidenceByAttribute: { category: 0.95, subcategory: 0.9, colors: 0.8 }, unknownAttributes: [],
      modelId: 'test', modelVersion: 'test', calibrated: true, segmentations: [], analyzedAt: '2026-10-20T12:00:00.000Z'
    })
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['image-bytes'], 'hoodie.png', { type: 'image/png' }))

    const notice = await screen.findByRole('status', { name: '¿Ya la tienes?' })
    expect(within(notice).getByRole('button', { name: 'Ver Sudadera gris (SUD-001)' })).toBeInTheDocument()
    expect(within(notice).queryByText('Sudadera negra')).not.toBeInTheDocument()
    await user.click(within(notice).getByRole('button', { name: 'Ver Sudadera gris (SUD-001)' }))
    expect(await screen.findByRole('dialog', { name: /Sudadera gris/ })).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: 'No, es otra' }))
    expect(screen.queryByRole('status', { name: '¿Ya la tienes?' })).not.toBeInTheDocument()
  })

  it('fills the optional garment name from the local analysis suggestion and saves it', async () => {
    vi.mocked(analyzeGarmentImage).mockResolvedValue({
      category: 'Parte superior',
      subcategory: 'Prenda deportiva',
      colors: ['Gris'],
      alternatives: [],
      confidenceByAttribute: { category: 0.6, subcategory: 0.6, colors: 0.5 },
      unknownAttributes: ['pattern', 'sleeveType', 'neckline', 'fit', 'style', 'formality', 'season'],
      modelId: 'wargoninnovation/wargon-clothing-classifier',
      modelVersion: 'test-revision',
      calibrated: false,
      segmentations: [],
      analyzedAt: '2026-10-20T12:00:00.000Z'
    })
    const user = userEvent.setup()
    await renderInWardrobe()

    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.upload(
      await screen.findByLabelText('Seleccionar fotografía de la prenda'),
      new File(['image-bytes'], 'sportswear.png', { type: 'image/png' })
    )

    const nameInput = screen.getByPlaceholderText('p. ej. Camiseta azul · Marca')
    await waitFor(() => expect(nameInput).toHaveValue('Prenda deportiva gris'))
    expect(analyzeGarmentImage).toHaveBeenCalledTimes(1)
    expect(screen.getByText('No está seguro: revísalo')).toBeInTheDocument()
    // Use is suggested from the type and stops following it once the user changes it.
    expect(screen.getByRole('checkbox', { name: 'Deportivo' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Formal' })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Verano' })).toBeChecked()
    await user.click(screen.getByRole('checkbox', { name: 'Verano' }))
    await user.type(screen.getByLabelText('Marca'), 'Nike')
    expect(nameInput).toHaveValue('Prenda deportiva gris · Nike')
    await user.clear(nameInput)
    await user.type(nameInput, 'Top de entrenamiento')
    await user.clear(screen.getByLabelText('Marca'))
    expect(nameInput).toHaveValue('Top de entrenamiento')
    await user.type(screen.getByLabelText(/Precio/), '19,95')

    await user.click(screen.getByRole('button', { name: /guardar prenda/i }))
    expect(await screen.findByRole('button', { name: 'Top de entrenamiento' })).toBeInTheDocument()
    expect(await database.garments.toArray()).toEqual([
      expect.objectContaining({
        name: 'Top de entrenamiento',
        price: 19.95,
        subcategory: 'Prenda deportiva',
        seasons: ['Primavera', 'Otoño', 'Invierno'],
        dressLevels: ['Deportivo'],
        styles: []
      })
    ])
  })

  it('creates, consults, edits and deletes a garment through the interface', async () => {
    const user = userEvent.setup()
    await renderInWardrobe()

    await user.click(await screen.findByRole('button', { name: addGarment }))
    // Before the first photo there is only the place to add it: the fields come with something to review.
    const upload = await screen.findByLabelText('Seleccionar fotografía de la prenda')
    expect(screen.queryByPlaceholderText('p. ej. Camiseta azul · Marca')).not.toBeInTheDocument()
    const image = new File(['image-bytes'], 'camisa.png', { type: 'image/png' })
    await user.upload(upload, image)
    await user.type(await screen.findByPlaceholderText('p. ej. Camiseta azul · Marca'), 'Camisa favorita')
    await user.click(screen.getByRole('button', { name: /guardar prenda/i }))

    expect(await screen.findByRole('button', { name: 'Camisa favorita' })).toBeInTheDocument()
    expect(await database.garments.count()).toBe(1)
    const [savedGarment] = await database.garments.toArray()
    expect(savedGarment).toMatchObject({
      width: 120,
      height: 180
    })
    // The photo and the thumbnail are saved apart from the garment's data.
    expect(savedGarment).not.toHaveProperty('image')
    expect(savedGarment).not.toHaveProperty('thumbnail')
    expect(await database.garmentPhotos.get(savedGarment!.id)).toHaveProperty('image')
    expect(await database.garmentThumbnails.get(savedGarment!.id)).toHaveProperty('thumbnail')

    await user.click(screen.getByRole('button', { name: 'Camisa favorita' }))
    expect(await screen.findByRole('dialog')).toBeInTheDocument() // the detail panel loads on demand
    expect(screen.getByText('Categoría')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Editar' }))
    // The form appears once the stored photos have been read.
    const editInput = await screen.findByPlaceholderText('p. ej. Camiseta azul · Marca')
    await user.clear(editInput)
    await user.type(editInput, 'Camisa actualizada')
    await user.upload(
      screen.getByLabelText('Seleccionar fotografía de la prenda'),
      new File(['replacement-image'], 'camisa-nueva.png', { type: 'image/png' })
    )
    await waitFor(() => expect(analyzeGarmentImage).toHaveBeenCalledTimes(2))
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))

    expect(await screen.findByRole('heading', { name: 'Camisa actualizada' })).toBeInTheDocument()
    expect(await database.garments.count()).toBe(1)

    // Works where window.confirm is silenced, as in embedded views: it would answer «no» without asking.
    vi.spyOn(window, 'confirm').mockReturnValue(false)
    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('¿Eliminar esta prenda? No se puede deshacer.')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(await database.garments.count()).toBe(1)
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Eliminar' }))
    await user.click(await screen.findByRole('button', { name: 'Eliminar prenda' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(await database.garments.count()).toBe(0)
    expect(await database.garmentPhotos.count()).toBe(0)
    expect(await database.garmentThumbnails.count()).toBe(0)
    expect(screen.getByText('Tu armario empieza aquí.')).toBeInTheDocument()
    expect(window.confirm).not.toHaveBeenCalled()
  })

  it('offers the wardrobe brands first while editing and saves a known brand as it is spelled there', async () => {
    await database.garments.bulkAdd([
      { ...plainGarment('a', 'Camisa'), brand: 'Mi Taller' },
      { ...plainGarment('b', 'Polo'), brand: 'Mi Taller' },
      plainGarment('c', 'Jersey')
    ])
    await database.garmentPhotos.add({ garmentId: 'c', image: new Blob(['image']) })
    const user = userEvent.setup()
    await renderInWardrobe()

    await user.click(await screen.findByRole('button', { name: 'Jersey' }))
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const brandInput = await screen.findByLabelText('Marca')
    const options = [...document.getElementById(brandInput.getAttribute('list')!)!.querySelectorAll('option')].map((option) => option.value)
    expect(options[0]).toBe('Mi Taller')
    expect(options).toContain('Zara')

    await user.type(brandInput, 'mi taller')
    await user.tab()
    expect(brandInput).toHaveValue('Mi Taller')
    await user.clear(brandInput)
    await user.type(brandInput, 'zara')
    await user.click(screen.getByRole('button', { name: /guardar cambios/i }))
    await waitFor(async () => expect((await database.garments.get('c'))?.brand).toBe('Zara'))
  })

  it('combines multiple photos, applies a model alternative and persists the photo set', async () => {
    vi.mocked(analyzeGarmentImage).mockResolvedValue({
      category: 'Parte superior',
      subcategory: 'Camiseta',
      colors: ['Blanco'],
      alternatives: [{ category: 'Parte superior', subcategory: 'Camisa', score: 0.24 }],
      confidenceByAttribute: { category: 0.62, subcategory: 0.62, colors: 0.8 },
      unknownAttributes: ['pattern', 'sleeveType', 'neckline'],
      modelId: 'wargoninnovation/wargon-clothing-classifier',
      modelVersion: 'test-revision',
      calibrated: true,
      segmentations: [],
      analyzedAt: '2026-10-20T12:00:00.000Z'
    })
    const user = userEvent.setup()
    await renderInWardrobe()

    await user.click(await screen.findByRole('button', { name: addGarment }))
    const upload = await screen.findByLabelText('Seleccionar fotografía de la prenda')
    const photos = [
      new File(['front'], 'camisa-frente.png', { type: 'image/png' }),
      new File(['back'], 'camisa-espalda.png', { type: 'image/png' })
    ]
    await user.upload(upload, photos)

    await user.click(await screen.findByRole('button', { name: /Parte superior · Camisa/ }))
    expect(screen.getByPlaceholderText('p. ej. Camiseta azul · Marca')).toHaveValue('Camisa blanca')
    expect(screen.getByPlaceholderText('p. ej. Camiseta')).toHaveValue('Camisa')
    await user.type(screen.getByLabelText('Marca'), 'Zara')
    await waitFor(() => expect(screen.getByPlaceholderText('p. ej. Camiseta azul · Marca')).toHaveValue('Camisa blanca · Zara'))
    // Colours are chips: the suggested one stays, a typed one is added with Enter (a repeated one is ignored).
    await user.type(screen.getByLabelText('Colores'), 'blanco{Enter}Azul{Enter}')
    expect(screen.getByRole('button', { name: 'Quitar Azul' })).toBeInTheDocument()
    await waitFor(() => expect(screen.getByPlaceholderText('p. ej. Camiseta azul · Marca')).toHaveValue('Camisa blanca y azul · Zara'))
    await user.click(screen.getByRole('button', { name: /guardar prenda/i }))

    expect(await screen.findByRole('button', { name: 'Camisa blanca y azul · Zara' })).toBeInTheDocument()
    const [saved] = await database.garments.toArray()
    expect((await database.garmentPhotos.get(saved!.id))?.additionalImages).toHaveLength(1)
    expect(saved?.analysis?.calibrated).toBe(true)
    expect(saved?.analysis?.suggestions.alternatives).toEqual([
      { category: 'Parte superior', subcategory: 'Camisa', score: 0.24 }
    ])
    await user.click(screen.getByRole('button', { name: 'Camisa blanca y azul · Zara' }))
    expect(await screen.findByRole('button', { name: 'Ver foto 2' })).toBeInTheDocument()
    expect(vi.mocked(analyzeGarmentImage)).toHaveBeenCalledWith(expect.arrayContaining([
      expect.any(Blob),
      expect.any(Blob)
    ]))
  }, 15000)

  it('reads the label photo apart from the garment photos and saves it with the garment', async () => {
    vi.mocked(analyzeGarmentImage).mockResolvedValue({
      category: 'Calzado',
      subcategory: 'Zapatillas',
      colors: ['Blanco'],
      alternatives: [],
      confidenceByAttribute: { category: 0.9, subcategory: 0.8, colors: 0.7 },
      unknownAttributes: ['size', 'textileComposition'],
      modelId: 'molt/dinov2-small-heads',
      modelVersion: 'heads-test',
      calibrated: true,
      segmentations: [],
      analyzedAt: '2026-10-30T12:00:00.000Z'
    })
    vi.mocked(readGarmentLabels).mockResolvedValue({
      lines: [{ text: 'M', score: 0.95 }, { text: 'EUR 42', score: 0.95 }],
      brand: { brand: 'Nike', score: 0.95, text: 'NIKE' },
      composition: { value: '100 % piel', text: '100% LEATHER', score: 0.9 }
    })
    const user = userEvent.setup()
    await renderInWardrobe()

    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['shoe'], 'zapatilla.png', { type: 'image/png' }))
    const label = new File(['label'], 'etiqueta.png', { type: 'image/png' })
    await user.upload(screen.getByLabelText('Seleccionar fotos de la etiqueta'), label)

    // A shoe takes the number on the label, not the letter.
    await waitFor(() => expect(screen.getByLabelText('Talla')).toHaveValue('42'))
    expect(screen.getByLabelText('Marca')).toHaveValue('Nike')
    expect(screen.getByLabelText('Composición')).toHaveValue('100 % piel')
    expect(readGarmentLabels).toHaveBeenCalledWith([label])
    // Everything read is there, folded, to see why the size came out.
    const read = screen.getByText('Texto leído en la etiqueta').closest('details')!
    expect(read).not.toHaveAttribute('open')
    expect(within(read).getAllByRole('listitem').map((item) => item.textContent)).toEqual(['M', 'EUR 42'])
    // The label never goes through the garment classifier.
    expect(vi.mocked(analyzeGarmentImage).mock.calls.every(([images]) => !(images as Blob[]).includes(label))).toBe(true)

    await user.click(screen.getByRole('button', { name: /guardar prenda/i }))
    await waitFor(async () => expect(await database.garments.count()).toBe(1))
    const [saved] = await database.garments.toArray()
    expect(saved).toMatchObject({ brand: 'Nike', size: '42', composition: '100 % piel', code: 'ZAP-001' })
    const savedPhotos = await database.garmentPhotos.get(saved!.id)
    expect(savedPhotos?.labelImage).toBeDefined()
    expect(savedPhotos?.additionalImages).toBeUndefined()
    expect(saved?.analysis?.sourcesByAttribute).toMatchObject({ size: 'paddle-ocr', composition: 'paddle-ocr' })
  })

  it('moves a label photo chosen with the garment photos to the label, and puts it back on Deshacer', async () => {
    const analysis = {
      category: 'Parte superior' as const,
      subcategory: 'Camiseta',
      colors: ['Negro'],
      alternatives: [],
      confidenceByAttribute: { category: 0.9, subcategory: 0.8, colors: 0.7 },
      unknownAttributes: [],
      modelId: 'molt/dinov2-small-heads',
      modelVersion: 'heads-test',
      calibrated: true,
      segmentations: [],
      analyzedAt: '2026-11-20T12:00:00.000Z'
    }
    // The second photo reads like a care label: composition and «made in».
    vi.mocked(analyzeGarmentImage).mockImplementation(async (images) => ({
      ...analysis,
      textByPhoto: (images as Blob[]).map((image) => (image as File).name === 'etiqueta.png'
        ? [{ text: '100% COTTON', score: 0.95 }, { text: 'MADE IN PORTUGAL', score: 0.95 }, { text: 'M', score: 0.9 }]
        : [])
    }))
    vi.mocked(readGarmentLabels).mockResolvedValue({
      lines: [{ text: '100% COTTON', score: 0.95 }],
      composition: { value: '100 % algodón', text: '100% COTTON', score: 0.9 }
    })
    const user = userEvent.setup()
    await renderInWardrobe()

    await user.click(await screen.findByRole('button', { name: addGarment }))
    const garment = new File(['front'], 'camiseta.png', { type: 'image/png' })
    const label = new File(['label'], 'etiqueta.png', { type: 'image/png' })
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), [garment, label])

    expect(await screen.findByText(/Una de las fotos es la etiqueta/)).toBeInTheDocument()
    await waitFor(() => expect(screen.getByLabelText('Composición')).toHaveValue('100 % algodón'))
    expect(readGarmentLabels).toHaveBeenCalledWith([label])
    // The garment is analysed again without the label.
    await waitFor(() => expect(vi.mocked(analyzeGarmentImage).mock.lastCall?.[0]).toEqual([garment]))

    await user.click(screen.getByRole('button', { name: 'Deshacer' }))
    expect(screen.queryByText(/Una de las fotos es la etiqueta/)).not.toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(analyzeGarmentImage).mock.lastCall?.[0]).toEqual([garment, label]))
    // Put back on purpose, it stays among the garment photos.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(screen.queryByText(/Una de las fotos es la etiqueta/)).not.toBeInTheDocument()
  })

  it('keeps the usable photos when one of those chosen is too large', async () => {
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))

    const tooLarge = new File(['big'], 'grande.jpg', { type: 'image/jpeg' })
    Object.defineProperty(tooLarge, 'size', { value: 26 * 1024 * 1024 })
    const allowed = new File(['ok'], 'buena.jpg', { type: 'image/jpeg' })
    Object.defineProperty(allowed, 'size', { value: 24 * 1024 * 1024 })
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), [tooLarge, allowed])

    expect(await screen.findByText(/1 archivo no se ha añadido.*25 MB o menos/)).toBeInTheDocument()
    await waitFor(() => expect(vi.mocked(analyzeGarmentImage)).toHaveBeenCalled())
    expect(vi.mocked(analyzeGarmentImage).mock.lastCall?.[0]).toEqual([allowed])
  })

  it('replaces typed brand, size and composition with what a new label photo reads', async () => {
    vi.mocked(analyzeGarmentImage).mockResolvedValue({
      category: 'Parte superior',
      subcategory: 'Camiseta',
      colors: ['Negro'],
      alternatives: [],
      confidenceByAttribute: { category: 0.9, subcategory: 0.8, colors: 0.7 },
      unknownAttributes: [],
      modelId: 'molt/dinov2-small-heads',
      modelVersion: 'heads-test',
      calibrated: true,
      segmentations: [],
      analyzedAt: '2026-10-30T12:00:00.000Z'
    })
    vi.mocked(readGarmentLabels)
      .mockResolvedValueOnce({ lines: [{ text: 'XL', score: 0.95 }], brand: { brand: 'Nike', score: 0.95, text: 'NIKE' } })
      .mockResolvedValueOnce({ lines: [{ text: '-XXL-', score: 0.95 }], composition: { value: '100 % algodón', text: '100% COTTON', score: 0.9 } })
    const user = userEvent.setup()
    await renderInWardrobe()

    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['tee'], 'camiseta.png', { type: 'image/png' }))
    await user.type(screen.getByLabelText('Marca'), 'Zara')
    await user.type(screen.getByLabelText('Talla'), 'S')
    await user.type(screen.getByLabelText('Composición'), '50 % lino')

    await user.upload(screen.getByLabelText('Seleccionar fotos de la etiqueta'), new File(['label 1'], 'etiqueta.png', { type: 'image/png' }))
    await waitFor(() => expect(screen.getByLabelText('Talla')).toHaveValue('XL'))
    expect(screen.getByLabelText('Marca')).toHaveValue('Nike')
    expect(screen.getByLabelText('Composición')).toHaveValue('50 % lino') // not read on this label

    await user.upload(screen.getByLabelText('Añadir otra foto de la etiqueta'), new File(['label two'], 'etiqueta-2.png', { type: 'image/png' }))
    await waitFor(() => expect(screen.getByLabelText('Talla')).toHaveValue('XXL'))
    expect(screen.getByLabelText('Composición')).toHaveValue('100 % algodón')
    expect(screen.getByLabelText('Marca')).toHaveValue('Nike')
    // The second photo (the label's other side) is added, and both are read together and saved.
    expect(vi.mocked(readGarmentLabels).mock.lastCall?.[0]).toHaveLength(2)
    await user.click(screen.getByRole('button', { name: /guardar prenda/i }))
    await waitFor(async () => expect(await database.garments.count()).toBe(1))
    const [saved] = await database.garments.toArray()
    const savedPhotos = await database.garmentPhotos.get(saved!.id)
    expect(savedPhotos?.labelImage).toBeDefined()
    expect(savedPhotos?.additionalLabelImages).toHaveLength(1)
  })

  it('filters the visible catalogue by category and search', async () => {
    const garment = {
      colors: [],
      thumbnail: new Blob(['thumbnail']),
      width: 120,
      height: 180,
      seasons: [],
      styles: [],
      dressLevels: ['Diario' as const],
      image: new Blob(['image']),
      confirmedAttributes: [],
      suggestedAttributes: [],
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z'
    }
    await database.garments.bulkAdd([
      { ...garment, id: 'top-1', name: 'Camisa', category: 'Parte superior', subcategory: '', role: 'Top' },
      { ...garment, id: 'bottom-1', name: 'Vaqueros', category: 'Parte inferior', subcategory: '', role: 'Bottom' }
    ])
    const user = userEvent.setup()
    await renderInWardrobe()

    await screen.findByRole('button', { name: 'Camisa' })
    // Only the categories in the wardrobe are offered, with how many garments each has.
    expect(screen.queryByRole('button', { name: /Calzado/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Parte inferior 1' }))
    expect(screen.queryByRole('button', { name: 'Camisa' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vaqueros' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Todas 2' }))
    await user.type(screen.getByLabelText('Buscar prendas'), 'zzz')
    expect(await screen.findByText('No encontramos esa prenda.')).toBeInTheDocument()
  })

  it('chooses several garments to send to the laundry or delete at once, only among those shown', async () => {
    await database.garments.bulkAdd([plainGarment('a', 'Camisa azul'), plainGarment('b', 'Camisa roja'), plainGarment('c', 'Polo verde')])
    const user = userEvent.setup()
    await renderInWardrobe()
    await screen.findByRole('button', { name: 'Camisa azul' })

    await user.click(screen.getByRole('button', { name: 'Seleccionar' }))
    const bar = screen.getByRole('region', { name: 'Acciones con las prendas elegidas' })
    expect(within(bar).getByRole('button', { name: /Eliminar/ })).toBeDisabled()
    // While choosing, a card is chosen instead of opened.
    await user.click(screen.getByRole('button', { name: 'Camisa azul' }))
    await user.click(screen.getByRole('button', { name: 'Polo verde' }))
    expect(screen.getByRole('button', { name: 'Camisa azul' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(within(bar).getByRole('status')).toHaveTextContent('2 elegidas')

    // A chosen garment hidden by the search is left alone.
    await user.type(screen.getByLabelText('Buscar prendas'), 'azul')
    expect(within(bar).getByRole('status')).toHaveTextContent('1 elegida')
    await user.click(within(bar).getByRole('button', { name: /A la lavadora/ }))
    expect(await screen.findByText(/1 prenda en la lavadora: no saldrá en los outfits/)).toBeInTheDocument()
    expect((await database.garments.get('a'))?.availability).toBe('laundry')
    expect((await database.garments.get('c'))?.availability).toBeUndefined()
    expect(screen.queryByRole('region', { name: 'Acciones con las prendas elegidas' })).not.toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: 'Camisa azul' })).getByText('Lavadora')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Buscar prendas'))
    await user.click(screen.getByRole('button', { name: 'Seleccionar' }))
    await user.click(screen.getByRole('button', { name: 'Elegir las 3' }))
    await user.click(screen.getByRole('button', { name: 'Quitar todas' }))
    await user.click(screen.getByRole('button', { name: 'Camisa roja' }))
    await user.click(screen.getByRole('button', { name: 'Polo verde' }))
    await user.click(screen.getByRole('button', { name: /^Eliminar$/ }))
    const dialog = await screen.findByRole('alertdialog')
    expect(dialog).toHaveTextContent('¿Eliminar 2 prendas? No se puede deshacer.')
    await user.click(within(dialog).getByRole('button', { name: 'Cancelar' }))
    expect(await database.garments.count()).toBe(3)

    await user.click(screen.getByRole('button', { name: /^Eliminar$/ }))
    await user.click(await screen.findByRole('button', { name: 'Eliminar 2 prendas' }))
    expect(await screen.findByText('2 prendas eliminadas.')).toBeInTheDocument()
    expect((await database.garments.toArray()).map((garment) => garment.id)).toEqual(['a'])
    expect(screen.queryByRole('button', { name: 'Polo verde' })).not.toBeInTheDocument()

    // Escape stops choosing.
    await user.click(screen.getByRole('button', { name: 'Seleccionar' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('region', { name: 'Acciones con las prendas elegidas' })).not.toBeInTheDocument()
  })

  it('empty, offers both ways to add, a guided tour and a backup, without the heading button', async () => {
    const user = userEvent.setup()
    await renderInWardrobe()
    expect(await screen.findByRole('heading', { name: 'Tu armario empieza aquí.' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '＋ Añadir prendas' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir varias de golpe' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Añadir una prenda' })).toBeInTheDocument()
    const chooser = screen.getByLabelText('Seleccionar copia del armario')
    const click = vi.spyOn(chooser, 'click')
    await user.click(screen.getByRole('button', { name: /Importa tu copia/ }))
    expect(click).toHaveBeenCalled()
  })

  it('has one button to add garments, which opens the way used last', async () => {
    await database.garments.add(plainGarment('one', 'Camisa'))
    const user = userEvent.setup()
    await renderInWardrobe()
    expect(screen.queryByRole('button', { name: 'Añadir varias' })).not.toBeInTheDocument()
    await user.click(await screen.findByRole('button', { name: '＋ Añadir prendas' }))
    expect(await screen.findByRole('heading', { name: /^añadir prenda/i })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Varias prendas' }))
    await user.click(screen.getByRole('link', { name: /Armario/ }))
    await user.click(await screen.findByRole('button', { name: '＋ Añadir prendas' }))
    expect(await screen.findByRole('heading', { name: /añadir varias prendas/i })).toBeInTheDocument()
  })

  it('suggests «Varias prendas» when the photos of one garment were taken minutes apart', async () => {
    vi.mocked(analyzeGarmentImage).mockResolvedValue({
      category: 'Parte superior',
      subcategory: 'Camiseta',
      colors: ['Negro'],
      alternatives: [],
      confidenceByAttribute: { category: 0.9 },
      unknownAttributes: [],
      modelId: 'molt/dinov2-small-heads',
      modelVersion: 'heads-test',
      calibrated: true,
      segmentations: [],
      analyzedAt: '2026-11-20T12:00:00.000Z'
    })
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))
    const upload = await screen.findByLabelText('Seleccionar fotografía de la prenda')

    // Two photos 10 s apart: one garment, nothing is said.
    await user.upload(upload, [new File(['a'], 'a|0.jpg', { type: 'image/jpeg' }), new File(['b'], 'b|10.jpg', { type: 'image/jpeg' })])
    await waitFor(() => expect(vi.mocked(analyzeGarmentImage)).toHaveBeenCalled())
    expect(screen.queryByText(/¿Son varias prendas\?/)).not.toBeInTheDocument()

    // A third one five minutes later.
    await user.upload(screen.getByLabelText('Seleccionar fotografía de la prenda'), new File(['c'], 'c|310.jpg', { type: 'image/jpeg' }))
    await user.click(await screen.findByRole('button', { name: 'Pasar a Varias prendas' }))
    expect(await screen.findByRole('heading', { name: /añadir varias prendas/i })).toBeInTheDocument()
  })

  it('keeps the type and colours the user chose when another photo is added, until «Analizar de nuevo»', async () => {
    const shirt = {
      category: 'Parte superior' as const,
      subcategory: 'Camisa',
      colors: ['Gris'],
      alternatives: [],
      confidenceByAttribute: { category: 0.9 },
      unknownAttributes: [],
      modelId: 'molt/dinov2-small-heads',
      modelVersion: 'heads-test',
      calibrated: true,
      segmentations: [],
      analyzedAt: '2026-11-25T12:00:00.000Z'
    }
    vi.mocked(analyzeGarmentImage).mockResolvedValue(shirt)
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }))
    const subcategory = await screen.findByRole('combobox', { name: /Subcategoría/ })
    await waitFor(() => expect(subcategory).toHaveValue('Camisa'))

    await user.clear(subcategory)
    await user.type(subcategory, 'Blusa')
    await user.click(screen.getByRole('button', { name: 'Quitar Gris' }))
    await user.upload(screen.getByLabelText('Seleccionar fotografía de la prenda'), new File(['b'], 'b.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(analyzeGarmentImage).toHaveBeenCalledTimes(2))
    await screen.findByText('Molt cree que es')
    expect(subcategory).toHaveValue('Blusa')
    expect(screen.queryByRole('button', { name: 'Quitar Gris' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Analizar de nuevo' }))
    await waitFor(() => expect(subcategory).toHaveValue('Camisa'))
    expect(screen.getByRole('button', { name: 'Quitar Gris' })).toBeInTheDocument()
  })

  it('adds a pasted photo (Ctrl+V), marks it as from the internet and saves the garment out of training', async () => {
    vi.mocked(analyzeGarmentImage).mockResolvedValue({
      category: 'Parte superior', subcategory: 'Camisa', colors: ['Blanco'], alternatives: [], confidenceByAttribute: { category: 0.9 },
      unknownAttributes: [], modelId: 'molt/dinov2-small-heads', modelVersion: 'heads-test', calibrated: true, segmentations: [], analyzedAt: '2026-11-28T12:00:00.000Z'
    })
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))
    expect(await screen.findByText(/Cópiala y pégala aquí \(Ctrl\+V\)/)).toBeInTheDocument()

    const image = new File(['png'], 'image.png', { type: 'image/png' })
    const paste = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(paste, 'clipboardData', { value: { files: [image], items: [{ kind: 'file', type: 'image/png', getAsFile: () => image }] } })
    document.dispatchEvent(paste)
    expect(paste.defaultPrevented).toBe(true)

    await waitFor(() => expect(screen.getByPlaceholderText('p. ej. Camiseta azul · Marca')).toHaveValue('Camisa blanca'))
    await user.click(screen.getByRole('button', { name: /guardar prenda/i }))
    await waitFor(async () => expect(await database.garments.count()).toBe(1))
    expect((await database.garments.toArray())[0]).toMatchObject({ webPhoto: true })
  })

  it('re-analysing a saved garment renames it when its name was the proposed one', async () => {
    const analysis = (category: 'Parte superior' | 'Abrigo', subcategory: string) => ({
      category, subcategory, colors: ['Negro'], alternatives: [], confidenceByAttribute: { category: 0.9 }, unknownAttributes: [],
      modelId: 'molt/dinov2-small-heads', modelVersion: 'heads-test', calibrated: true, segmentations: [], analyzedAt: '2026-11-27T12:00:00.000Z'
    })
    vi.mocked(analyzeGarmentImage).mockResolvedValue(analysis('Parte superior', 'Sudadera con capucha'))
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }))
    await waitFor(() => expect(screen.getByPlaceholderText('p. ej. Camiseta azul · Marca')).toHaveValue('Sudadera con capucha negra'))
    await user.click(screen.getByRole('button', { name: /guardar prenda/i }))

    await user.click(await screen.findByRole('button', { name: 'Sudadera con capucha negra' }))
    await user.click(await screen.findByRole('button', { name: 'Editar' }))
    const name = await screen.findByPlaceholderText('p. ej. Camiseta azul · Marca')
    expect(name).toHaveValue('Sudadera con capucha negra')
    vi.mocked(analyzeGarmentImage).mockResolvedValue(analysis('Abrigo', 'Chaqueta'))
    await user.click(screen.getByRole('button', { name: 'Analizar de nuevo' }))
    await waitFor(() => expect(name).toHaveValue('Chaqueta negra'))

    // A name of the user's own stays.
    await user.clear(name)
    await user.type(name, 'Mi chaqueta de la suerte')
    vi.mocked(analyzeGarmentImage).mockResolvedValue(analysis('Parte superior', 'Sudadera con capucha'))
    await user.click(screen.getByRole('button', { name: 'Analizar de nuevo' }))
    await waitFor(() => expect(screen.getByRole('combobox', { name: /Subcategoría/ })).toHaveValue('Sudadera con capucha'))
    expect(name).toHaveValue('Mi chaqueta de la suerte')
  })

  it('does not keep «Quitando el fondo» from a removed photo when the next analysis fails', async () => {
    // The first photo's cut-out never finishes: it is still running when the photo is removed.
    vi.mocked(cutOutGarments).mockReturnValue(new Promise(() => {}))
    vi.mocked(analyzeGarmentImage).mockResolvedValueOnce({
      category: 'Parte superior',
      subcategory: 'Camiseta',
      colors: ['Negro'],
      alternatives: [],
      confidenceByAttribute: { category: 0.9 },
      unknownAttributes: [],
      modelId: 'molt/dinov2-small-heads',
      modelVersion: 'heads-test',
      calibrated: true,
      segmentations: [{ classes: ['background', 'garment'], grid: 1, probabilities: new Float32Array([0, 1]) }],
      analyzedAt: '2026-11-25T12:00:00.000Z'
    }).mockRejectedValueOnce(new Error('model failed'))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))

    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }))
    expect(await screen.findByText('Quitando el fondo, en curso')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Quitar foto 1' }))
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['b'], 'b.jpg', { type: 'image/jpeg' }))

    expect(await screen.findByText(/No se pudo cargar o ejecutar el modelo/)).toBeInTheDocument()
    expect(screen.queryByText('Quitando el fondo, en curso')).not.toBeInTheDocument()
    expect(screen.getByText('Foto principal')).toBeInTheDocument()
  })

  it('says Molt cannot reach its server when the model was never downloaded, so the fields are filled by hand', async () => {
    const { ModelUnreachableError } = await import('../ai/modelErrors')
    vi.mocked(analyzeGarmentImage).mockRejectedValueOnce(new ModelUnreachableError())
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.upload(await screen.findByLabelText('Seleccionar fotografía de la prenda'), new File(['a'], 'a.jpg', { type: 'image/jpeg' }))

    expect(await screen.findByText(/No se llega al servidor de Molt.*partidos de fútbol.*puedes rellenar los campos a mano/)).toBeInTheDocument()
    expect(screen.queryByText(/No se pudo cargar o ejecutar el modelo/)).not.toBeInTheDocument()
  })

  it('offers the three ways of adding garments as tabs', async () => {
    const user = userEvent.setup()
    await renderInWardrobe()
    await user.click(await screen.findByRole('button', { name: addGarment }))
    await user.click(screen.getByRole('button', { name: 'Varias prendas' }))
    expect(await screen.findByRole('heading', { name: /añadir varias prendas/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Varias prendas' })).toHaveAttribute('aria-pressed', 'true')
    await user.click(screen.getByRole('button', { name: 'Desde un look' }))
    expect(await screen.findByRole('heading', { name: /desde un look/i })).toBeInTheDocument()
  })

  it('opens on Inicio with a welcome whose first step is adding garments, and the tour on request', async () => {
    const user = userEvent.setup()
    const reload = vi.fn()
    vi.spyOn(window, 'location', 'get').mockReturnValue({ ...window.location, reload })
    render(<App />)

    expect(await screen.findByRole('heading', { name: /Te damos la bienvenida/ })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Fotografía tu ropa' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Probar con armario de ejemplo' })).not.toBeInTheDocument()

    // The tour, under the title, starts the example: the tab is marked and the app loads again.
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => { callback(0); return 0 })
    await user.click(screen.getByRole('button', { name: /Ver un recorrido \(1 min\)/ }))
    expect(sessionStorage.getItem('molt-demo')).toBe('1')
    expect(sessionStorage.getItem('molt-tour')).toBe('1')
    // After deleting any example left behind, so it always starts fresh.
    await waitFor(() => expect(reload).toHaveBeenCalled())
    sessionStorage.clear()

    await user.click(screen.getByRole('button', { name: /Varias de golpe/ }))
    expect(await screen.findByRole('heading', { name: /Añadir varias prendas/ })).toBeInTheDocument()
  })
})
