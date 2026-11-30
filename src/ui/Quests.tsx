import { daysBetween } from '../domain/dates'
import { formatMoney } from '../domain/money'
import { fmtDate, Money, Panel, ScreenTitle } from './common'
import { useApp } from './ctx'
import { Icon, JarWithIcon } from './icons'
import { PixelBar } from './pixel'

export function Quests() {
  const { statuses, today, go } = useApp()
  const quests = statuses.filter((s) => s.jar.kind === 'goal')
  const active = quests.filter((q) => !q.done)
  const finished = quests.filter((q) => q.done)

  return (
    <div className="screen">
      <ScreenTitle icon="flag">QUEST LOG</ScreenTitle>
      <button className="btn btn-go btn-big" onClick={() => go({ name: 'edit', kind: 'goal' })}>+ NEW QUEST</button>
      {active.length === 0 && <Panel><p className="muted">No quests yet. A beach trip? A new laptop? Add it and every paycheck chips in, right after your bills.</p></Panel>}
      {active.map((q) => (
        <Panel key={q.jar.id} className="quest" onClick={() => go({ name: 'jar', id: q.jar.id })}>
          <div className="quest-head">
            <JarWithIcon fill={q.progress} color={q.jar.color} icon={q.jar.icon} scale={3} />
            <div className="grow">
              <div className="quest-name">{q.jar.name}</div>
              <div className="muted">{q.dueDate ? `${fmtDate(q.dueDate)} · ${daysBetween(today, q.dueDate)} days to go` : 'no deadline'}</div>
            </div>
            <span className="gold">{Math.round(q.progress * 100)}%</span>
          </div>
          <PixelBar value={q.progress} color={q.jar.color} segments={16} />
          <div className="row-head">
            <span><Money v={q.balance.total} /> / <Money v={q.target} />{q.jar.currency === 'EUR' && <span className="muted"> ({formatMoney(q.jar.amount, 'EUR')})</span>}</span>
            <span className="muted">+<Money v={q.ideal} />/paycheck</span>
          </div>
          {q.jar.parts && q.jar.parts.length > 0 && <div className="muted small">{q.jar.parts.map((p) => p.name).join(' · ')}</div>}
        </Panel>
      ))}
      {finished.length > 0 && (
        <Panel title="★ COMPLETED">
          {finished.map((q) => (
            <button key={q.jar.id} className="row tap" onClick={() => go({ name: 'jar', id: q.jar.id })}>
              <Icon name={q.jar.icon} size={24} />
              <span className="grow">{q.jar.name}</span>
              <Money v={q.balance.total} />
            </button>
          ))}
        </Panel>
      )}
    </div>
  )
}
