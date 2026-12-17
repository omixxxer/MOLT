// @vitest-environment node
// Node Blobs: jsdom ones do not survive the structured clone of fake-indexeddb with their contents.
import { afterEach, describe, expect, it } from 'vitest'
import { blobBytes, createZip, crc32, readZip } from '../ml/zip'
import type { GarmentWithPhotos, Outfit } from '../types/domain'
import { database } from './database'
import { garmentRepository } from './garmentRepository'
import { clearWardrobe, createWardrobeBackup, importWardrobeBackup, readWardrobeBackup } from './wardrobeBackup'

const makeGarment = (id: string, extras: Partial<GarmentWithPhotos> = {}): GarmentWithPhotos => ({
  id,
  name: `Prenda ${id}`,
  category: 'Parte superior',
  subcategory: 'Sudadera con capucha',
  colors: ['Gris'],
  seasons: ['Invierno'],
  styles: [],
  dressLevels: ['Diario'],
  role: 'Top',
  image: new Blob([`foto ${id}`], { type: 'image/jpeg' }),
  thumbnail: new Blob([`miniatura ${id}`], { type: 'image/jpeg' }),
  width: 640,
  height: 800,
  confirmedAttributes: [],
  suggestedAttributes: [],
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...extras
})

const outfit = (id: string, garmentIds: string[]): Outfit => ({
  id, garmentIds, occasion: 'Diario', score: 80, createdAt: '2026-01-02T00:00:00.000Z', favorite: true
})

async function text(blob: Blob | undefined) {
  return new TextDecoder().decode(await blobBytes(blob!))
}

async function clearAll() {
  await Promise.all([database.garments, database.garmentPhotos, database.garmentThumbnails, database.garmentCodeCounters, database.outfits, database.preferences,
    database.outfitFeedback, database.trendPacks, database.plannedOutfits, database.outfitFolders].map((table) => table.clear()))
}

afterEach(clearAll)

describe('wardrobe backup', () => {
  it('erases the whole wardrobe: garments with their photos, outfits and preferences', async () => {
    await garmentRepository.create(makeGarment('a'))
    await database.outfits.add(outfit('o', ['a']))
    await database.preferences.put({ id: 'current', preferredColors: ['Negro'], preferredStyles: [], feedbackWeights: {}, updatedAt: '2026-01-01T00:00:00.000Z' })

    await clearWardrobe()

    expect(await database.garments.count()).toBe(0)
    expect(await database.garmentPhotos.count()).toBe(0)
    expect(await database.garmentThumbnails.count()).toBe(0)
    expect(await database.outfits.count()).toBe(0)
    expect(await database.preferences.count()).toBe(0)
  })

  it('restores garments with every photo, outfits, preferences and code counters', async () => {
    await garmentRepository.create(makeGarment('a', {
      additionalImages: [new Blob(['espalda'], { type: 'image/png' })],
      labelImage: new Blob(['etiqueta'], { type: 'image/webp' }),
      additionalLabelImages: [new Blob(['etiqueta detrás'], { type: 'image/jpeg' })]
    }))
    await garmentRepository.create(makeGarment('b'))
    await garmentRepository.remove('b') // SDC-002 must never be given again
    await database.outfits.add(outfit('o1', ['a']))
    await database.preferences.put({ id: 'current', preferredColors: ['Gris'], preferredStyles: [], feedbackWeights: {}, updatedAt: '' })

    const archive = await createWardrobeBackup(new Date('2026-10-30T12:00:00Z'))
    await clearAll()
    const backup = await readWardrobeBackup(archive)
    expect(backup.exportedAt).toBe('2026-10-30T12:00:00.000Z')
    expect(await importWardrobeBackup(backup, 'replace')).toMatchObject({ added: 1, outfits: 1 })

    const restored = await garmentRepository.withPhotos('a')
    // The data record holds no image: photos and thumbnail go back to their own stores.
    expect(Object.values(await database.garments.get('a') ?? {}).some((value) => value instanceof Blob)).toBe(false)
    expect(await database.garmentPhotos.count()).toBe(1)
    expect(await database.garmentThumbnails.count()).toBe(1)
    expect(restored).toMatchObject({ code: 'SDC-001', name: 'Prenda a', dressLevels: ['Diario'] })
    expect(await text(restored?.image)).toBe('foto a')
    expect(await text(restored?.thumbnail)).toBe('miniatura a')
    expect(await text(restored?.additionalImages?.[0])).toBe('espalda')
    expect(restored?.additionalImages?.[0]?.type).toBe('image/png')
    expect(await text(restored?.labelImage)).toBe('etiqueta')
    expect(await text(restored?.additionalLabelImages?.[0])).toBe('etiqueta detrás')
    expect(await database.outfits.get('o1')).toMatchObject({ garmentIds: ['a'] })
    expect(await database.preferences.get('current')).toMatchObject({ preferredColors: ['Gris'] })
    await garmentRepository.create(makeGarment('c'))
    expect((await database.garments.get('c'))?.code).toBe('SDC-003')
  })

  it('merges keeping the newer version of each garment and giving a new code when one is taken', async () => {
    await garmentRepository.create(makeGarment('shared'))
    await garmentRepository.create(makeGarment('elsewhere'))
    const archive = await createWardrobeBackup()
    await clearAll()

    // On this device: an older copy of «shared» and a different garment that also got SDC-002.
    await garmentRepository.create(makeGarment('shared', { name: 'Antigua' }))
    await garmentRepository.create(makeGarment('local'))
    await garmentRepository.update({ ...makeGarment('shared'), name: 'Antigua', updatedAt: '2025-12-31T00:00:00.000Z' })
    const backup = await readWardrobeBackup(archive)
    backup.garments = backup.garments.map((garment) => garment.id === 'shared'
      ? { ...garment, name: 'Nueva', updatedAt: '2026-02-01T00:00:00.000Z' }
      : garment)
    backup.outfits = [outfit('o2', ['elsewhere'])]

    expect(await importWardrobeBackup(backup, 'merge')).toEqual({ added: 1, updated: 1, unchanged: 0, recoded: 1, outfits: 1 })
    expect(await database.garments.get('shared')).toMatchObject({ name: 'Nueva', code: 'SDC-001' })
    expect((await database.garments.get('local'))?.code).toBe('SDC-002')
    expect((await database.garments.get('elsewhere'))?.code).toBe('SDC-003')
    expect(await database.garments.count()).toBe(3)
    expect(await importWardrobeBackup(await readWardrobeBackup(archive), 'merge')).toMatchObject({ added: 0, unchanged: 2 })
  })

  it('keeps the planned outfits, one per day: merging, a day already planned here keeps its plan', async () => {
    const plan = (id: string, day: string, outfitId: string) => ({ id, day, outfitId, garmentIds: ['a'], createdAt: '2026-12-01T00:00:00.000Z' })
    await database.plannedOutfits.bulkAdd([plan('p1', '2030-01-01', 'o1'), plan('p2', '2030-01-02', 'o1')])
    const archive = await createWardrobeBackup()
    await clearAll()

    await importWardrobeBackup(await readWardrobeBackup(archive), 'replace')
    expect((await database.plannedOutfits.toArray()).map((entry) => entry.id).sort()).toEqual(['p1', 'p2'])

    await clearAll()
    await database.plannedOutfits.add(plan('local', '2030-01-01', 'o9'))
    await importWardrobeBackup(await readWardrobeBackup(archive), 'merge')
    expect((await database.plannedOutfits.orderBy('day').toArray()).map((entry) => entry.id)).toEqual(['local', 'p2'])
  })

  it('keeps the outfit folders; merging adds the ones missing here', async () => {
    const folder = (id: string, name: string) => ({ id, name, createdAt: '2026-12-01T00:00:00.000Z' })
    await database.outfitFolders.bulkAdd([folder('f1', 'Trabajo'), folder('f2', 'Bodas')])
    const archive = await createWardrobeBackup()
    await clearAll()

    await importWardrobeBackup(await readWardrobeBackup(archive), 'replace')
    expect((await database.outfitFolders.toArray()).map((entry) => entry.name).sort()).toEqual(['Bodas', 'Trabajo'])

    await clearAll()
    await database.outfitFolders.add(folder('f1', 'Oficina'))
    await importWardrobeBackup(await readWardrobeBackup(archive), 'merge')
    expect((await database.outfitFolders.toArray()).map((entry) => entry.name).sort()).toEqual(['Bodas', 'Oficina'])
  })

  it('rejects files that are not a backup or come from a newer app', async () => {
    await expect(readWardrobeBackup(new Blob(['hola']))).rejects.toThrow('no es una copia del armario')
    const encoder = new TextEncoder()
    const other = createZip([{ name: 'export.json', data: encoder.encode('{}') }])
    await expect(readWardrobeBackup(other)).rejects.toThrow('no es una copia del armario')
    const newer = createZip([{ name: 'backup.json', data: encoder.encode(JSON.stringify({
      format: 'molt-wardrobe-backup', version: 99, databaseVersion: 1, garments: []
    })) }])
    await expect(readWardrobeBackup(newer)).rejects.toThrow('versión más reciente')
  })
})

describe('backups made before the app was renamed', () => {
  it('still reads them', async () => {
    const legacy = createZip([{ name: 'backup.json', data: new TextEncoder().encode(JSON.stringify({
      format: 'vesta-wardrobe-backup', version: 1, databaseVersion: 6, exportedAt: '2026-11-02T15:38:48.420Z', garments: [], outfits: []
    })) }])
    expect((await readWardrobeBackup(legacy)).exportedAt).toBe('2026-11-02T15:38:48.420Z')
  })
})

describe('zip reader', () => {
  it('reads stored and deflated entries and checks their CRC', async () => {
    const data = new TextEncoder().encode('copia '.repeat(50))
    const stored = await readZip(createZip([{ name: 'a.txt', data }]))
    expect(new TextDecoder().decode(stored.get('a.txt'))).toBe('copia '.repeat(50))

    // A deflated entry, as written by the zip tools of the operating system.
    const deflated = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
    const zip = new Uint8Array(await blobBytes(createZip([{ name: 'a.txt', data: deflated }])))
    const view = new DataView(zip.buffer)
    const centralOffset = view.getUint32(zip.length - 6, true)
    for (const header of [0, centralOffset]) {
      const field = header === 0 ? 8 : 10
      view.setUint16(header + field, 8, true) // method: deflate
      view.setUint32(header + field + 6, crc32(data), true)
      view.setUint32(header + field + 14, data.length, true) // uncompressed size
    }
    const read = await readZip(new Blob([zip]))
    expect(new TextDecoder().decode(read.get('a.txt'))).toBe('copia '.repeat(50))

    view.setUint32(centralOffset + 16, 1, true)
    await expect(readZip(new Blob([zip]))).rejects.toThrow('dañado')
  })
})
