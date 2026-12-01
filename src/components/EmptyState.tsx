import type { ReactNode } from 'react'

export type EmptyPage = 'armario' | 'outfits' | 'historial' | 'maleta'

/** The same marks as the bottom navigation, so an empty page is recognised as that tab. */
const marks: Record<EmptyPage, ReactNode> = {
  armario: '▦',
  outfits: '✳',
  historial: '◷',
  maleta: <span className="pill-nav__icon pill-nav__icon--luggage" />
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
  return (
    <section className="empty-state" data-page={page}>
      <div className="empty-mark" aria-hidden="true">{marks[page]}</div>
      <h2>{title}</h2>
      <p>{text}</p>
      {actions && <div className="empty-actions">{actions}</div>}
      {links && <div className="empty-links">{links}</div>}
    </section>
  )
}
