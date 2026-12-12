import { useEffect, useRef, useState } from 'react'
import { useBackLayer } from '../app/backNavigation'
import { europeanEquivalent } from '../ai/labelParser'
import { categoryIdForLabel } from '../ml/taxonomy'
import { askConfirm } from './confirmDialog'
import type { Garment, GarmentCategory, GarmentWithPhotos } from '../types/domain'
import GarmentPhoto from './GarmentPhoto'
import GarmentForm, { type FormSectionId } from './GarmentForm'
import { useGarmentWithPhotos } from './useGarmentImages'

interface GarmentDetailPanelProps {
  garment: Garment
  onClose: () => void
  onSave: (garment: GarmentWithPhotos) => Promise<void>
  onDelete: (id: string) => Promise<void>
  /** To the outfits screen, to build an outfit around this garment. */
  onCreateOutfit?: (garment: Garment) => void
  /** The wardrobe, whose brands the form offers while editing. */
  wardrobe?: Garment[]
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('es', { dateStyle: 'medium' }).format(new Date(date))
}

/** Categories whose garments usually have no size. */
const withoutSize: GarmentCategory[] = ['Accesorio', 'Joyería']

/** What «Completar datos» asks for, in the form's order. Not what is optional there, nor a size where there is none. */
function missingFields(garment: Garment) {
  const fields: { label: string; section: FormSectionId; missing: boolean }[] = [
    { label: 'colores', section: 'garment', missing: garment.colors.length === 0 },
    { label: 'estampado', section: 'garment', missing: !garment.pattern },
    { label: 'marca', section: 'label', missing: !garment.brand },
    { label: 'talla', section: 'label', missing: !garment.size && !withoutSize.includes(garment.category) },
    { label: 'temporadas', section: 'usage', missing: garment.seasons.length === 0 },
    { label: 'estilo', section: 'usage', missing: garment.dressLevels.length === 0 }
  ]
  return fields.filter((field) => field.missing)
}

export default function GarmentDetailPanel({ garment, onClose, onSave, onDelete, onCreateOutfit, wardrobe }: GarmentDetailPanelProps) {
  const panelRef = useRef<HTMLElement>(null)
  const [isEditing, setIsEditing] = useState(false)
  useBackLayer(true, onClose)
  useBackLayer(isEditing, () => setIsEditing(false))
  const [startAt, setStartAt] = useState<FormSectionId>()
  const [deleteError, setDeleteError] = useState('')
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0)
  // A US or UK size is kept as written; its approximate European size is shown next to it.
  const european = garment.size ? europeanEquivalent(garment.size, categoryIdForLabel(garment.category)) : undefined
  // The original photos are only read here, when the detail opens; the wardrobe list never carries them.
  const { photos: stored, failed: photosFailed } = useGarmentWithPhotos(garment)
  const photos = stored ? [stored.image, ...(stored.additionalImages ?? [])] : []
  // The cut-out first (as in the gallery), then the photos, and the label photo last, apart from them.
  const first = stored?.cutout ? 1 : 0
  const labels = stored?.labelImage ? [stored.labelImage, ...(stored.additionalLabelImages ?? [])] : []
  const viewable = [...(stored?.cutout ? [stored.cutout] : []), ...photos, ...labels]
  const photosStatus = !stored && (
    <p className="loading-state" role="status">{photosFailed ? 'No se pudieron leer las fotografías de esta prenda.' : 'Cargando fotografías…'}</p>
  )
  const selectedPhoto = viewable[selectedPhotoIndex] ?? photos[0]
  const missing = missingFields(garment)
  const thumbLabel = (index: number) => index < first ? 'Ver sin fondo' : index >= first + photos.length ? (labels.length > 1 ? `Ver etiqueta ${index - first - photos.length + 1}` : 'Ver etiqueta') : `Ver foto ${index - first + 1}`

  useEffect(() => {
    setSelectedPhotoIndex(0)
  }, [garment.id])

  useEffect(() => {
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    panelRef.current?.focus()

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'Tab' || !panelRef.current) return
      const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex="0"]'
      ))
      if (!focusable.length) {
        event.preventDefault()
        panelRef.current.focus()
        return
      }
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (!first || !last) return
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panelRef.current)) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      if (previousFocus?.isConnected) previousFocus.focus()
    }
  }, [onClose])

  function edit(section?: FormSectionId) {
    setStartAt(section)
    setIsEditing(true)
  }

  async function confirmDelete() {
    if (!await askConfirm('¿Eliminar esta prenda? No se puede deshacer.', 'Eliminar prenda')) return
    setDeleteError('')
    try {
      await onDelete(garment.id)
      onClose()
    } catch {
      setDeleteError('No se pudo eliminar la prenda. Inténtalo de nuevo.')
    }
  }

  return (
    <div className="panel-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section ref={panelRef} className={`detail-panel ${isEditing ? 'editing' : ''}`} role="dialog" aria-modal="true" aria-labelledby="detail-title" tabIndex={-1}>
        <header className="detail-header">
          <p className="eyebrow">{isEditing ? 'EDITAR PRENDA' : 'DETALLE DE LA PRENDA'}{garment.code && <span className="garment-code">{garment.code}</span>}</p>
          <button className="close-button" type="button" onClick={onClose} aria-label="Cerrar detalle">×</button>
        </header>
        {isEditing ? (
          <>
            <h2 className="detail-heading" id="detail-title">Editar prenda</h2>
            {photosStatus}
            {stored && <GarmentForm
              garment={garment}
              stored={stored}
              startAt={startAt}
              wardrobe={wardrobe}
              onSave={async (updated) => {
                await onSave(updated)
                setIsEditing(false)
              }}
              onCancel={() => setIsEditing(false)}
            />}
          </>
        ) : (
          <>
            <h2 className="detail-heading" id="detail-title">{garment.name.trim() || garment.subcategory || garment.category}</h2>
            {photosStatus}
            {selectedPhoto && (
              <>
                <GarmentPhoto image={selectedPhoto} className="detail-photo" alt={garment.name || garment.category} />
                {viewable.length > 1 && (
                  <div className="detail-photo-list" aria-label="Fotos de la prenda">
                    {viewable.map((photo, index) => (
                      <button
                        className={`${index === selectedPhotoIndex ? 'selected' : ''} ${index >= first + photos.length ? 'label-thumb' : ''}`}
                        type="button"
                        key={index}
                        onClick={() => setSelectedPhotoIndex(index)}
                        aria-label={thumbLabel(index)}
                        aria-pressed={index === selectedPhotoIndex}
                      >
                        <GarmentPhoto image={photo} alt="" />
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
            <dl className="property-list">
              <div><dt>Categoría</dt><dd>{garment.category}{garment.subcategory && ` · ${garment.subcategory}`}</dd></div>
              {garment.colors.length > 0 && <div><dt>Colores</dt><dd>{garment.colors.join(', ')}</dd></div>}
              {garment.pattern && <div><dt>Estampado</dt><dd>{garment.pattern}</dd></div>}
              {garment.brand && <div><dt>Marca</dt><dd>{garment.brand}</dd></div>}
              {garment.size && <div><dt>Talla</dt><dd>{european ? `${garment.size} (≈ ${european} EU)` : garment.size}</dd></div>}
              {garment.composition && <div><dt>Composición</dt><dd>{garment.composition}</dd></div>}
              {garment.price !== undefined && <div><dt>Precio</dt><dd>{new Intl.NumberFormat('es', { style: 'currency', currency: 'EUR' }).format(garment.price)}</dd></div>}
              {garment.seasons.length > 0 && <div><dt>Temporadas</dt><dd>{garment.seasons.join(', ')}</dd></div>}
              {garment.dressLevels.length > 0 && <div><dt>Estilo</dt><dd>{garment.dressLevels.join(', ')}</dd></div>}
              {garment.styles.length > 0 && <div><dt>Estética</dt><dd>{garment.styles.join(', ')}</dd></div>}
              {garment.notes && <div className="property-notes"><dt>Notas</dt><dd>{garment.notes}</dd></div>}
              <div><dt>Añadida</dt><dd>{formatDate(garment.createdAt)}</dd></div>
            </dl>
            {missing.length > 0 && (
              <div className="detail-missing">
                <p>Falta: {missing.map((field) => field.label).join(', ')}.</p>
                <button className="button button-outline" type="button" onClick={() => edit(missing[0]?.section)}>Completar datos</button>
              </div>
            )}
            {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
            <footer className="detail-actions">
              <button className="button button-danger" type="button" onClick={() => void confirmDelete()}>Eliminar</button>
              {onCreateOutfit && <button className="button button-outline" type="button" onClick={() => onCreateOutfit(garment)}>Crear outfit con esta prenda</button>}
              <button className="button button-dark" type="button" onClick={() => edit()}>Editar</button>
            </footer>
          </>
        )}
      </section>
    </div>
  )
}
