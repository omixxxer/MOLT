import type { ReactNode } from 'react'
import { createPointerDrag } from '../pointerDrag'
import { useObjectUrl } from '../useObjectUrl'
import { mergeInto, movePhoto } from './batchQueue'

// Regrouping the review by dragging (the pointer mechanics are pointerDrag.tsx): a whole card onto another joins the
// two garments; one photo onto another card moves it there, onto a card's label strip makes it that garment's
// label, and onto «Nueva prenda» makes it a garment of its own. The buttons on each card do the same without
// dragging (and with the keyboard).

export type DragItem =
  | { kind: 'garment'; garmentId: string; image: Blob }
  | { kind: 'photo'; garmentId: string; photoId: string; image: Blob }

export interface DropTarget { garmentId?: string; zone: 'card' | 'label' | 'new' }

const drag = createPointerDrag<DragItem, DropTarget>()
export const useCardDrag = drag.usePointerDrag

/** Where the pointer is: the closest drop zone under it (data-drop-label, data-drop-garment or data-drop-new). */
export function targetAt(x: number, y: number): DropTarget | undefined {
  const element = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-drop-label], [data-drop-garment], [data-drop-new]')
  if (!element) return undefined
  if (element.hasAttribute('data-drop-new')) return { zone: 'new' }
  const garmentId = element.dataset.dropLabel ?? element.dataset.dropGarment
  return garmentId ? { garmentId, zone: element.hasAttribute('data-drop-label') ? 'label' : 'card' } : undefined
}

/** What a drop does; nothing when it lands where it came from or nowhere. */
export function dropItem(item: DragItem, target: DropTarget | undefined) {
  if (!target) return
  if (item.kind === 'garment') {
    if (target.garmentId && target.garmentId !== item.garmentId) mergeInto(item.garmentId, target.garmentId)
    return
  }
  if (target.zone === 'new') movePhoto(item.garmentId, item.photoId, 'new', 'photo')
  else if (target.garmentId) movePhoto(item.garmentId, item.photoId, target.garmentId, target.zone === 'label' ? 'label' : 'photo')
}

/** What dropping there would do, under the ghost. */
export function cardHint(item: DragItem, over: DropTarget | undefined): string {
  const what = item.kind === 'garment' ? 'la prenda' : 'la foto'
  if (!over) return `Suelta sobre otra prenda para mover ${what}`
  if (over.zone === 'new') return 'Soltar: será una prenda nueva'
  if (over.garmentId === item.garmentId) {
    return over.zone === 'label' && item.kind === 'photo' ? 'Soltar: será su etiqueta' : 'Es la misma prenda'
  }
  return over.zone === 'label' && item.kind === 'photo' ? 'Soltar: será la etiqueta de esa prenda' : 'Soltar: se unirá a esa prenda'
}

function GhostImage({ image }: { image: Blob }) {
  const url = useObjectUrl(image)
  return url ? <img src={url} alt="" /> : null
}

export function CardDragProvider({ children }: { children: ReactNode }) {
  return (
    <drag.PointerDragProvider targetAt={targetAt} onDrop={dropItem} hint={cardHint} ghost={(item) => <GhostImage image={item.image} />}>
      {children}
    </drag.PointerDragProvider>
  )
}
