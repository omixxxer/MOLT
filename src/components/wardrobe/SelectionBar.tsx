import { Cancel01Icon, Delete02Icon, Tick02Icon, WashingMachineIcon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

interface SelectionBarProps {
  /** Garments chosen among those shown by the search and the category. */
  count: number
  /** Garments shown by the search and the category, loaded or not yet. */
  total: number
  busy: boolean
  onSelectAll: () => void
  onClear: () => void
  onLaundry: () => void
  onAvailable: () => void
  onDelete: () => void
  onClose: () => void
}

/** What can be done to the garments chosen in the wardrobe, all at once; sits over the bottom navigation. */
export default function SelectionBar({ count, total, busy, onSelectAll, onClear, onLaundry, onAvailable, onDelete, onClose }: SelectionBarProps) {
  const all = count === total && total > 0
  const none = count === 0 || busy
  return (
    <div className="selection-bar" role="region" aria-label="Acciones con las prendas elegidas">
      <div className="selection-bar-count">
        <p role="status"><strong>{count}</strong> {count === 1 ? 'elegida' : 'elegidas'}</p>
        <button type="button" className="studio-link" onClick={all ? onClear : onSelectAll} disabled={busy}>
          {all ? 'Quitar todas' : `Elegir las ${total}`}
        </button>
      </div>
      <div className="selection-bar-actions">
        <button type="button" className="button button-outline" onClick={onLaundry} disabled={none}>
          <HugeiconsIcon icon={WashingMachineIcon} size={16} /><span>A la lavadora</span>
        </button>
        <button type="button" className="button button-outline" onClick={onAvailable} disabled={none}>
          <HugeiconsIcon icon={Tick02Icon} size={16} /><span>Disponibles</span>
        </button>
        <button type="button" className="button button-danger" onClick={onDelete} disabled={none}>
          <HugeiconsIcon icon={Delete02Icon} size={16} /><span>Eliminar</span>
        </button>
      </div>
      <button type="button" className="icon-button selection-bar-close" onClick={onClose} aria-label="Terminar de elegir" title="Terminar de elegir">
        <HugeiconsIcon icon={Cancel01Icon} size={16} />
      </button>
    </div>
  )
}
