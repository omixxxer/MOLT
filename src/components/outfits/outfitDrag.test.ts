import { describe, expect, it } from 'vitest'
import type { Outfit } from '../../types/domain'
import { outfitDrop, outfitHint, type OutfitDragItem } from './outfitDrag'

const outfit = (folderIds?: string[]): Outfit => ({ id: 'o', name: 'Oficina', garmentIds: [], occasion: 'Diario', score: 0, createdAt: '2026-12-01T10:00:00.000Z', favorite: true, ...(folderIds ? { folderIds } : {}) })
const fromAll = (folderIds?: string[]): OutfitDragItem => ({ outfit: outfit(folderIds), garments: [] })
const fromTrabajo: OutfitDragItem = { outfit: outfit(['trabajo']), garments: [], from: { id: 'trabajo', name: 'Trabajo' } }
const bodas = { kind: 'folder' as const, id: 'bodas', name: 'Bodas' }
const trabajo = { kind: 'folder' as const, id: 'trabajo', name: 'Trabajo' }

describe('dropping an outfit on a folder', () => {
  it('adds it from «Todos», where it stays in its other folders', () => {
    expect(outfitDrop(fromAll(['trabajo']), bodas)).toEqual({ type: 'add', folderId: 'bodas' })
    expect(outfitHint(fromAll(['trabajo']), bodas)).toBe('Soltar: a Bodas')
  })

  it('moves it from an open folder to another, and takes it out onto «Todos»', () => {
    expect(outfitDrop(fromTrabajo, bodas)).toEqual({ type: 'move', from: 'trabajo', to: 'bodas' })
    expect(outfitHint(fromTrabajo, bodas)).toBe('Soltar: se mueve a Bodas')
    expect(outfitDrop(fromTrabajo, { kind: 'all' })).toEqual({ type: 'remove', from: 'trabajo' })
    expect(outfitHint(fromTrabajo, { kind: 'all' })).toBe('Soltar: sale de Trabajo')
  })

  it('makes a new folder for it', () => {
    expect(outfitDrop(fromAll(), { kind: 'new' })).toEqual({ type: 'new' })
    expect(outfitDrop(fromTrabajo, { kind: 'new' })).toEqual({ type: 'new' })
  })

  it('does nothing on its own folder, one it is in, an automatic one, «Todos» from «Todos», or nowhere', () => {
    expect(outfitDrop(fromTrabajo, trabajo)).toBeUndefined()
    expect(outfitHint(fromTrabajo, trabajo)).toBe('Ya está en esta carpeta')
    expect(outfitDrop(fromAll(['trabajo']), trabajo)).toBeUndefined()
    expect(outfitHint(fromAll(['trabajo']), trabajo)).toBe('Ya está en Trabajo')
    expect(outfitDrop(fromAll(), { kind: 'auto' })).toBeUndefined()
    expect(outfitHint(fromAll(), { kind: 'auto' })).toBe('Ocasión y temporada se llenan solas')
    expect(outfitDrop(fromAll(), { kind: 'all' })).toBeUndefined()
    expect(outfitDrop(fromAll(), undefined)).toBeUndefined()
    expect(outfitHint(fromAll(), undefined)).toBe('Suelta sobre una carpeta')
  })
})
