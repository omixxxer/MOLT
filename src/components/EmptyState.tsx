import type { ReactNode } from 'react'
import { HugeiconsIcon } from '@hugeicons/react'
import { pageIcons } from './pageIcons'

export type EmptyPage = 'armario' | 'outfits' | 'historial' | 'maleta'

/** A drawing instead of the icon, for the pages that have one (unDraw, see THIRD_PARTY_NOTICES.md). */
const drawings: Partial<Record<EmptyPage, string>> = {
  historial: 'illustrations/historial.svg'
}

interface EmptyStateProps {
  page: EmptyPage
  title: string
  text: string
  /** The main actions (buttons), stacked on a phone. */
  actions?: ReactNode
  /** Smaller links under them (the guided tour, importing a backup). */
  links?: ReactNode
}

/** What a page shows before there is anything to show: what it will do, and how to get there. */
export default function EmptyState({ page, title, text, actions, links }: EmptyStateProps) {
  const drawing = drawings[page]
  return (
    <section className="empty-state" data-page={page}>
      {drawing
        ? <img className="empty-drawing" src={`${import.meta.env.BASE_URL}${drawing}`} alt="" width={240} height={180} />
        : <div className="empty-mark" aria-hidden="true"><HugeiconsIcon icon={pageIcons[page]} size={28} /></div>}
      <h2>{title}</h2>
      <p>{text}</p>
      {actions && <div className="empty-actions">{actions}</div>}
      {links && <div className="empty-links">{links}</div>}
    </section>
  )
}
