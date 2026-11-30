import type { ReactNode } from 'react'
import { formatMoney } from '../domain/money'
import type { Bani, Currency, ISODate, Recurrence } from '../domain/types'
import { useApp } from './ctx'

export function Panel({ title, children, className = '', onClick }: { title?: ReactNode; children: ReactNode; className?: string; onClick?: () => void }) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`panel ${onClick ? 'tap' : ''} ${className}`} onClick={onClick}>
      {title && <div className="panel-title">{title}</div>}
      {children}
    </Tag>
  )
}

export function ScreenTitle({ children, onBack }: { children: ReactNode; onBack?: () => void }) {
  const { back, sound } = useApp()
  return (
    <header className="screen-title">
      <button className="btn btn-sm" onClick={() => { sound('click'); (onBack ?? back)() }} aria-label="Înapoi">◀</button>
      <h1>{children}</h1>
    </header>
  )
}

export function Money({ v, currency = 'RON', className = '' }: { v: Bani; currency?: Currency; className?: string }) {
  return <span className={`money ${v < 0 ? 'neg' : ''} ${className}`}>{formatMoney(v, currency)}</span>
}

/** Modal în stil „cutie de dialog” RPG. */
export function Dialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div className="panel dialog" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">{title}</div>
        {children}
      </div>
    </div>
  )
}

/** Comutator de tip arcade (CARD | CASH, LEI | EUR …). */
export function Toggle<T extends string>({ value, options, onChange }: { value: T; options: { v: T; label: ReactNode }[]; onChange: (v: T) => void }) {
  const { sound } = useApp()
  return (
    <div className="toggle" role="radiogroup">
      {options.map((o) => (
        <button key={o.v} role="radio" aria-checked={value === o.v} className={value === o.v ? 'on' : ''} onClick={() => { sound('click'); onChange(o.v) }}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

const MONTHS = ['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'noi', 'dec']
export const WEEKDAYS_SHORT = ['D', 'L', 'Ma', 'Mi', 'J', 'V', 'S']
export const WEEKDAYS_LONG = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă']

export function fmtDate(d: ISODate) {
  const [y, m, day] = d.split('-').map(Number)
  return `${day} ${MONTHS[m - 1]}${y !== new Date().getFullYear() ? ` ${y}` : ''}`
}

export function describeRecurrence(r?: Recurrence) {
  if (!r) return ''
  switch (r.kind) {
    case 'monthly': return `lunar, pe ${r.dayOfMonth}`
    case 'weekly': return `săptămânal, ${WEEKDAYS_LONG[r.weekday]}`
    case 'yearly': return `anual, ${r.day} ${MONTHS[r.month - 1]}`
    case 'once': return `până pe ${fmtDate(r.date)}`
  }
}

export function daysLeftLabel(days: number) {
  if (days < 0) return 'RESTANT'
  if (days === 0) return 'AZI'
  if (days === 1) return 'MÂINE'
  return `${days} ZILE`
}
