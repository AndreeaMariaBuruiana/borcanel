import { daysBetween } from '../domain/dates'
import type { JarStatus } from '../domain/engine'
import { Money } from './common'
import { useApp } from './ctx'
import { PixelBar } from './pixel'

/** Bara unui buget: pornește plină și SCADE pe măsură ce cheltui. */
export function BudgetMeter({ s, compact = false }: { s: JarStatus; compact?: boolean }) {
  const { today } = useApp()
  const b = s.budget
  if (!b) return null
  const ratio = s.target > 0 ? b.left / s.target : 0
  const color = ratio > 0.5 ? '#a7f070' : ratio > 0.2 ? '#ffcd75' : '#ef7d57'
  const days = s.dueDate ? daysBetween(today, s.dueDate) : 0
  const period = s.jar.recurrence?.kind === 'weekly' ? 'this week' : s.jar.recurrence?.kind === 'yearly' ? 'this year' : 'this month'

  return (
    <div className="meter">
      <div className="row-head">
        <span><Money v={b.left} className={b.left < 0 ? '' : 'gold'} /> <span className="muted">left</span></span>
        <span className="muted">of <Money v={s.target} /></span>
      </div>
      <PixelBar value={ratio} color={color} segments={compact ? 12 : 16} />
      <div className="row-head small muted">
        <span>spent {period}: <Money v={b.spent} /></span>
        <span>{s.jar.sweepLeftover ? 'leftover moves' : 'resets'} in {days} {days === 1 ? 'day' : 'days'}</span>
      </div>
      {!compact && s.balance.total < b.left && (
        <p className="muted small">In the jar right now: <Money v={s.balance.total} />. The rest arrives with your next paychecks.</p>
      )}
      {b.left < 0 && <p className="warn small">Over budget by <Money v={-b.left} />! The difference was taken from your other jars.</p>}
    </div>
  )
}
