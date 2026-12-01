import { useEffect, useMemo, useState } from 'react'
import { compareCutouts } from '../../ai/duplicateImages'
import { possibleDuplicates, type DuplicateQuery, type PossibleDuplicate } from '../../ai/duplicates'
import type { Garment } from '../../types/domain'
import { GarmentThumbnail } from '../GarmentPhoto'

/**
 * The wardrobe's garments that may be the one being added (duplicates.ts), once `ready` (the analysis and the cut-out
 * have finished, so the notice does not come and go while they work). Those in `dismissed` are left out.
 */
export function usePossibleDuplicates(query: DuplicateQuery, cutout: Blob | undefined, wardrobe: Garment[] | undefined, ready: boolean, dismissed: ReadonlySet<string>): PossibleDuplicate[] {
  const { category, subcategory, pattern, brand, size, composition } = query
  const colorKey = query.colors.join('|')
  const alternativeKey = (query.alternatives ?? []).map((entry) => `${entry.category}>${entry.subcategory}`).join('|')
  const candidates = useMemo(
    () => ready && wardrobe?.length
      ? possibleDuplicates({
          category, subcategory, colors: colorKey ? colorKey.split('|') : [], pattern, brand, size, composition,
          ...(alternativeKey ? { alternatives: alternativeKey.split('|').map((entry) => { const [other, type] = entry.split('>'); return { category: other!, subcategory: type! } }) } : {})
        }, wardrobe, dismissed)
      : [],
    [ready, wardrobe, dismissed, category, subcategory, colorKey, pattern, brand, size, composition, alternativeKey]
  )
  const [shown, setShown] = useState<PossibleDuplicate[]>([])
  useEffect(() => {
    if (!candidates.length) {
      setShown([])
      return
    }
    let current = true
    void compareCutouts(cutout, candidates).then((result) => { if (current) setShown(result) })
    return () => { current = false }
  }, [candidates, cutout])
  return shown
}

interface DuplicateNoticeProps {
  matches: PossibleDuplicate[]
  disabled?: boolean
  /** Opens the garment of the wardrobe, to compare. */
  onOpen?: (garment: Garment) => void
  /** It is another garment: the notice goes away for these. */
  onDismiss: () => void
  /** It is the same: leave without saving (in the form) or leave it out (in «Varias prendas»). */
  onSame?: () => void
  sameLabel?: string
}

/** «¿Ya la tienes?»: the garments it looks like, to open, and what to do. */
export default function DuplicateNotice({ matches, disabled, onOpen, onDismiss, onSame, sameLabel = 'Sí, ya la tengo: no guardar' }: DuplicateNoticeProps) {
  if (!matches.length) return null
  const one = matches.length === 1
  return (
    <section className="duplicate-notice" role="status" aria-label="¿Ya la tienes?">
      <p><strong>¿Ya la tienes?</strong> {one ? 'Se parece a una prenda de tu armario.' : `Se parece a ${matches.length} prendas de tu armario.`}</p>
      <ul className="duplicate-list">
        {matches.map(({ garment }) => {
          const content = <>
            <span className="duplicate-thumb" {...(garment.hasCutout ? { 'data-cutout': '' } : {})}><GarmentThumbnail garment={garment} alt="" /></span>
            <span className="duplicate-name">{garment.name}</span>
            {garment.code && <span className="duplicate-code">{garment.code}</span>}
          </>
          return (
            <li key={garment.id}>
              {onOpen
                ? <button type="button" className="duplicate-garment" onClick={() => onOpen(garment)} disabled={disabled} aria-label={`Ver ${garment.name}${garment.code ? ` (${garment.code})` : ''}`}>{content}</button>
                : <span className="duplicate-garment">{content}</span>}
            </li>
          )
        })}
      </ul>
      <div className="crop-hint-actions">
        <button type="button" onClick={onDismiss} disabled={disabled}>{one ? 'No, es otra' : 'No, es otra prenda'}</button>
        {onSame && <button type="button" className="crop-hint-dismiss" onClick={onSame} disabled={disabled}>{sameLabel}</button>}
      </div>
    </section>
  )
}
