import type { ReactNode } from 'react'

export type EmptyPage = 'armario' | 'outfits' | 'historial' | 'maleta'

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
      {/* One drawing per page, named after it (unDraw, see THIRD_PARTY_NOTICES.md). */}
      <img className="empty-drawing" src={`${import.meta.env.BASE_URL}illustrations/${page}.svg`} alt="" width={240} height={180} />
      <h2>{title}</h2>
      <p>{text}</p>
      {actions && <div className="empty-actions">{actions}</div>}
      {links && <div className="empty-links">{links}</div>}
    </section>
  )
}
