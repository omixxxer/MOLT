import { createPointerDrag } from '../pointerDrag'
import type { Garment, Outfit } from '../../types/domain'

// «Mis outfits»: an outfit card held and dragged onto a folder (the chips of the row, or the tray that comes up from
// the bottom while dragging). The pointer mechanics are pointerDrag.tsx, as in «Varias prendas»; here the hold is
// needed with the mouse too, as a plain drag turns the card.

export interface OutfitDragItem {
  outfit: Outfit
  garments: Garment[]
  /** The folder open when it was picked up, if any: dropping elsewhere moves it out of there. */
  from?: { id: string; name: string }
}

export type OutfitDropTarget =
  | { kind: 'folder'; id: string; name: string }
  | { kind: 'all' }
  | { kind: 'new' }
  /** Occasion and season: they gather outfits by themselves. */
  | { kind: 'auto' }

export type OutfitDrop =
  | { type: 'add'; folderId: string }
  | { type: 'move'; from: string; to: string }
  | { type: 'remove'; from: string }
  | { type: 'new' }

const drag = createPointerDrag<OutfitDragItem, OutfitDropTarget>()
export const OutfitDragProvider = drag.PointerDragProvider
export const useOutfitDrag = drag.usePointerDrag

/** The drop zone under the pointer: data-drop-folder (with data-drop-name), data-drop-all, data-drop-new-folder or data-drop-auto. */
export function outfitTargetAt(x: number, y: number): OutfitDropTarget | undefined {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-folder], [data-drop-all], [data-drop-new-folder], [data-drop-auto]')
  if (!element) return undefined
  if (element.dataset.dropFolder) return { kind: 'folder', id: element.dataset.dropFolder, name: element.dataset.dropName ?? '' }
  if (element.hasAttribute('data-drop-all')) return { kind: 'all' }
  if (element.hasAttribute('data-drop-new-folder')) return { kind: 'new' }
  return { kind: 'auto' }
}

/**
 * What dropping an outfit does. From «Todos», onto a folder adds it there (it stays in the others); from an open
 * folder, onto another moves it, and onto «Todos» takes it out. Nothing onto its own folder, one it is already in,
 * an automatic one or nowhere.
 */
export function outfitDrop(item: OutfitDragItem, target: OutfitDropTarget | undefined): OutfitDrop | undefined {
  if (!target || target.kind === 'auto') return undefined
  if (target.kind === 'new') return { type: 'new' }
  if (target.kind === 'all') return item.from ? { type: 'remove', from: item.from.id } : undefined
  if (target.id === item.from?.id) return undefined
  if (item.from) return { type: 'move', from: item.from.id, to: target.id }
  return item.outfit.folderIds?.includes(target.id) ? undefined : { type: 'add', folderId: target.id }
}

/** What dropping there would do, under the ghost. */
export function outfitHint(item: OutfitDragItem, target: OutfitDropTarget | undefined): string {
  if (target?.kind === 'auto') return 'Ocasión y temporada se llenan solas'
  const drop = outfitDrop(item, target)
  if (!drop) {
    if (target?.kind === 'folder') return target.id === item.from?.id ? 'Ya está en esta carpeta' : `Ya está en ${target.name}`
    return 'Suelta sobre una carpeta'
  }
  if (drop.type === 'new') return 'Soltar: carpeta nueva con este outfit'
  if (drop.type === 'remove') return `Soltar: sale de ${item.from!.name}`
  const name = target?.kind === 'folder' ? target.name : ''
  return drop.type === 'move' ? `Soltar: se mueve a ${name}` : `Soltar: a ${name}`
}
