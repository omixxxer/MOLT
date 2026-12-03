import { useEffect, useRef } from 'react'
import { useBackLayer } from '../../app/backNavigation'
import { Cancel01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'
import { MODEL_DOWNLOAD_SIZE } from '../../ai/clothingAnalyzer'

/**
 * «¿Cómo lo sabe?»: where each suggestion of the form comes from. A window over the form, not a page of its own,
 * so a garment half filled in is never left behind.
 */
export default function AnalysisHelp({ onClose }: { onClose: () => void }) {
  useBackLayer(true, onClose)
  const close = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    close.current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      previous?.focus?.()
    }
  }, [onClose])

  return (
    <div className="panel-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="picker analysis-help" role="dialog" aria-modal="true" aria-labelledby="analysis-help-title">
        <header className="picker-header">
          <h2 id="analysis-help-title">Cómo lo sabe Molt</h2>
          <button ref={close} className="close-button" type="button" onClick={onClose} aria-label="Cerrar"><HugeiconsIcon icon={Cancel01Icon} size={16} /></button>
        </header>
        <div className="analysis-help-body">
          <p>Las fotos se analizan en este dispositivo: para analizarlas no se envían a ningún sitio.</p>
          <dl>
            <div><dt>Tipo y estampado</dt><dd>El modelo de Molt mira todas las fotos de la prenda a la vez.</dd></div>
            <div><dt>Cómo de seguro</dt><dd>«Muy probable» casi nunca falla; «Probable» suele acertar; con «No está seguro: revísalo», mira el tipo antes de guardar. Si no es el que propone, prueba las otras opciones o elígelo en Subcategoría.</dd></div>
            <div><dt>Color</dt><dd>Se mide sobre la prenda, no sobre el fondo.</dd></div>
            <div><dt>Marca</dt><dd>Se lee si aparece escrita en la prenda (etiqueta, lengüeta…). Los logos sin letras no se reconocen.</dd></div>
            <div><dt>Talla y composición</dt><dd>Salen de la foto de la etiqueta, que solo se usa para leer texto: no cuenta para el tipo ni el color, y lo que lee sustituye a lo que hubiera en esos campos.</dd></div>
            <div><dt>Temporadas y estilo</dt><dd>Se sugieren según el tipo de prenda, la manga y la composición. Puedes cambiarlos.</dd></div>
          </dl>
          <p className="analysis-help-note">La primera vez se descargan los modelos: {MODEL_DOWNLOAD_SIZE}. Después funcionan sin conexión. Más en <a href="/privacidad.html" target="_blank" rel="noopener">Privacidad</a>.</p>
        </div>
      </div>
    </div>
  )
}
