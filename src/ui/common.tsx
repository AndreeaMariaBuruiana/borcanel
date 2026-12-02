import type { ReactNode } from 'react'
import { formatMoney } from '../domain/money'
import type { Bani, Currency, ISODate, Recurrence } from '../domain/types'
import { useApp } from './ctx'
import { Icon } from './icons'

export function Panel({ title, icon, children, className = '', onClick }: {
  title?: ReactNode; icon?: string; children: ReactNode; className?: string; onClick?: () => void
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag className={`panel ${onClick ? 'tap' : ''} ${className}`} onClick={onClick}>
      {title && <div className="panel-title">{icon && <Icon name={icon} size={16} />}{title}</div>}
      {children}
    </Tag>
  )
}

export function ScreenTitle({ children, icon, onBack }: { children: ReactNode; icon?: string; onBack?: () => void }) {
  const { back, sound } = useApp()
  return (
    <header className="screen-title">
      <button className="btn btn-sm" onClick={() => { sound('click'); (onBack ?? back)() }} aria-label="Back">BACK</button>
      {icon && <Icon name={icon} size={28} />}
      <h1>{children}</h1>
    </header>
  )
}

export function Money({ v, currency = 'RON', className = '' }: { v: Bani; currency?: Currency; className?: string }) {
  return <span className={`money ${v < 0 ? 'neg' : ''} ${className}`}>{formatMoney(v, currency)}</span>
}

/** Fereastră în stil „cutie de dialog” RPG. */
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

/** Comutator arcade (CARD | CASH, LEI | EUR …). */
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

export const ACCOUNT_OPTIONS = [
  { v: 'card' as const, label: <><Icon name="card" size={14} /> CARD</> },
  { v: 'cash' as const, label: <><Icon name="cash" size={14} /> CASH</> },
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const WEEKDAYS_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']
export const WEEKDAYS_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export function fmtDate(d: ISODate) {
  const [y, m, day] = d.split('-').map(Number)
  return `${MONTHS[m - 1]} ${day}${y !== new Date().getFullYear() ? `, ${y}` : ''}`
}

const ordinal = (n: number) => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`

export function describeRecurrence(r?: Recurrence) {
  if (!r) return 'no deadline'
  switch (r.kind) {
    case 'monthly': return `monthly, on the ${ordinal(r.dayOfMonth)}`
    case 'weekly': return `weekly, ${WEEKDAYS_LONG[r.weekday]}`
    case 'yearly': return `yearly, ${MONTHS[r.month - 1]} ${r.day}`
    case 'once': return `by ${fmtDate(r.date)}`
  }
}

export function daysLeftLabel(days: number) {
  if (days < 0) return 'OVERDUE'
  if (days === 0) return 'TODAY'
  if (days === 1) return 'TOMORROW'
  return `${days} DAYS`
}
