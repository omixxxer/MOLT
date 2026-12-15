import type { ComponentProps, ReactNode } from 'react'
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons'
import { HugeiconsIcon } from '@hugeicons/react'

type Icon = NonNullable<ComponentProps<typeof HugeiconsIcon>['icon']>

/** A group of rows in the index of Ajustes, under its small title. */
export function SettingsList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="settings-list" aria-label={title}>
      <h2 className="settings-list-title">{title}</h2>
      <div className="settings-list-rows">{children}</div>
    </section>
  )
}

interface RowProps {
  icon: Icon
  title: string
  /** Where it stands now («3 colores · Clásico», «Castellón»), at the right. */
  summary?: string
  /** A dot before the summary: something asks for attention. */
  attention?: boolean
  tone?: 'danger'
  onClick?: () => void
  /** A link instead of a page of Ajustes. */
  href?: string
}

/** One row: icon, name, its state and «›». It opens its page of Ajustes (or a link). */
export function SettingsRow({ icon, title, summary, attention, tone, onClick, href }: RowProps) {
  const content = (
    <>
      <span className="settings-row-icon" aria-hidden="true"><HugeiconsIcon icon={icon} size={18} /></span>
      <span className="settings-row-title">{title}</span>
      {summary && <span className="settings-row-summary">{attention && <span className="settings-row-dot" aria-hidden="true" />}{summary}</span>}
      <HugeiconsIcon className="settings-row-chevron" icon={ArrowRight01Icon} size={16} aria-hidden="true" />
    </>
  )
  const label = summary ? `${title}: ${summary}` : title
  if (href) return <a className="settings-row" href={href} aria-label={label} data-tone={tone}>{content}</a>
  return <button type="button" className="settings-row" onClick={onClick} aria-label={label} data-tone={tone}>{content}</button>
}

/** A page of Ajustes: «‹ Ajustes» to go back to the index, its title and what it holds. */
export function SettingsPage({ title, intro, onBack, children }: { title: string; intro?: string; onBack: () => void; children: ReactNode }) {
  return (
    <div className="settings-page">
      <button type="button" className="settings-back" onClick={onBack}><HugeiconsIcon icon={ArrowLeft01Icon} size={16} />Ajustes</button>
      <h1 id="settings-title">{title}<span>.</span></h1>
      {intro && <p className="page-intro">{intro}</p>}
      <div className="settings-page-body">{children}</div>
    </div>
  )
}

/** «hoy a las 21:40», «ayer a las 9:05», «12 dic 2026». */
export function whenLabel(iso: string, now = new Date()): string {
  const date = new Date(iso)
  const hour = new Intl.DateTimeFormat('es', { timeStyle: 'short' }).format(date)
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime()
  const days = Math.round((day(now) - day(date)) / 86_400_000)
  if (days === 0) return `hoy a las ${hour}`
  if (days === 1) return `ayer a las ${hour}`
  return new Intl.DateTimeFormat('es', { dateStyle: 'medium' }).format(date)
}
