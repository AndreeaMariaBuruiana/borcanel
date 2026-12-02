import { useMemo, useState } from 'react'
import { daysBetween } from '../domain/dates'
import { accountTotals, averageNeedPerPaycheck, jarBalances, upcomingBills } from '../domain/engine'
import { formatLei } from '../domain/money'
import { monthSummary } from '../domain/plan'
import { BudgetMeter } from './BudgetMeter'
import { daysLeftLabel, Money, Panel } from './common'
import { useApp } from './ctx'
import { Icon, JarWithIcon } from './icons'
import { Hero, PixelBar } from './pixel'
import { SpendDialog } from './Spend'

export function Home({ celebrate }: { celebrate: boolean }) {
  const { state, statuses, today, go, sound } = useApp()
  const [spending, setSpending] = useState(false)
  const totals = useMemo(() => accountTotals(jarBalances(state.transactions), state.settings), [state.transactions, state.settings])
  const month = useMemo(() => monthSummary(state, today, today), [state, today])
  const outcome = useMemo(() => state.transactions.reduce((a, t) => a + (t.type === 'spend' && t.date.startsWith(today.slice(0, 7)) ? t.amount : 0), 0), [state.transactions, today])

  const savings = statuses.find((s) => s.jar.id === state.settings.surplusJarId)
  const start = savings?.start ?? 0
  const need = averageNeedPerPaycheck(statuses, state.settings)
  const bosses = upcomingBills(statuses)
  const budgets = statuses.filter((s) => (s.budget || s.jar.kind === 'invest' || s.jar.kind === 'buffer') && s.target > 0)
  const quests = statuses.filter((s) => s.jar.kind === 'goal' && !s.done).slice(0, 3)
  const daily = state.settings.paydays.length > 1

  const overdue = statuses.find((s) => s.overdue && s.remaining > 0)
  const unset = statuses.find((s) => s.jar.kind !== 'free' && s.target === 0)
  const message = celebrate
    ? 'YES! The coins are in their jars. Nice one!'
    : overdue
      ? `Heads up: ${overdue.jar.name} is overdue! Still need ${formatLei(overdue.remaining)}.`
      : unset
        ? `Let's set an amount for "${unset.jar.name}" so I know how much to put aside.`
        : month.ahead > 0
          ? `${formatLei(month.ahead)} more is planned this month. Expected total: ${formatLei(month.expected)}.`
          : need > 0
            ? `To stay on track you need ~${formatLei(need)} ${daily ? 'per workday' : 'per paycheck'}. Plan your sessions in the calendar!`
            : 'Add your first jar and let the game begin!'

  return (
    <div className="screen">
      <section className="stage">
        <div className="stars" aria-hidden />
        <div className="speech panel">
          <div className="speech-name">{state.settings.playerName}</div>
          <p>{message}</p>
          {!celebrate && !overdue && unset && <button className="btn btn-sm" onClick={() => go({ name: 'edit', id: unset.jar.id })}>SET IT</button>}
        </div>
        <Hero happy={celebrate} />
        <div className="ground" aria-hidden />
      </section>

      <div className="home-actions">
        <button className="btn btn-coin blink-soft" onClick={() => { sound('coin'); go({ name: 'coin' }) }}>
          <Icon name="coin" size={22} /> INSERT COIN
        </button>
        <button className="btn btn-coin btn-spend" onClick={() => { sound('click'); setSpending(true) }}>
          <Icon name="down" size={22} /> SPEND
        </button>
      </div>

      <Panel title="THIS MONTH" icon="calendar" className="flow" onClick={() => go({ name: 'plan' })}>
        <div className="flow-row">
          <div className="flow-cell">
            <Icon name="up" size={24} />
            <div><div className="label">IN</div><Money v={month.earned} className="good" /></div>
          </div>
          <div className="flow-cell">
            <Icon name="down" size={24} />
            <div><div className="label">OUT</div><Money v={outcome} className="warn" /></div>
          </div>
        </div>
        <PixelBar value={month.expected > 0 ? month.earned / month.expected : 0} color="#a7f070" segments={20} />
        <div className="muted small">
          {month.ahead > 0
            ? <>Expected: <Money v={month.expected} className="gold" /> (<Money v={month.ahead} /> still planned)</>
            : <>No sessions planned yet. Tap to open the calendar.</>}
        </div>
      </Panel>

      <div className="wallets">
        <Panel className="wallet" onClick={() => go({ name: 'card' })}>
          <Icon name="card" size={48} />
          <span className="label">CARD</span>
          <Money v={totals.card} />
        </Panel>
        <Panel className="wallet" onClick={() => go({ name: 'cash' })}>
          <Icon name="cash" size={48} />
          <span className="label">CASH</span>
          <Money v={totals.cash} />
        </Panel>
      </div>

      {savings && (
        <Panel className="hiscore" onClick={() => go({ name: 'jar', id: savings.jar.id })}>
          <Icon name="trophy" size={56} />
          <div className="grow">
            <div className="label">HI-SCORE · SAVINGS</div>
            <Money v={savings.balance.total + start} className="big gold" />
            {savings.target > 0 && <><PixelBar value={savings.progress} color="#ffcd75" /><div className="muted small">target <Money v={savings.target} /></div></>}
            {start > 0 && <div className="muted small">incl. <Money v={start} /> starting money</div>}
          </div>
        </Panel>
      )}

      {budgets.length > 0 && (
        <Panel title="JARS TO WATCH" icon="coin">
          {budgets.map((b) => (
            <div key={b.jar.id} className="budget-row">
              <button className="row tap" onClick={() => go({ name: 'jar', id: b.jar.id })}>
                <Icon name={b.jar.icon} size={28} />
                <span className="grow">{b.jar.name}</span>
                {!b.budget && <span className="muted">{b.jar.kind === 'invest' ? 'this week' : 'full'} {Math.round(b.progress * 100)}%</span>}
              </button>
              {b.budget
                ? <BudgetMeter s={b} compact />
                : <>
                    <PixelBar value={b.progress} color={b.jar.color} segments={12} />
                    <div className="muted small">
                      {b.jar.kind === 'invest'
                        ? <><Money v={b.period?.funded ?? 0} /> of <Money v={b.target} /> put aside</>
                        : <><Money v={b.balance.total} /> of <Money v={b.target} /></>}
                    </div>
                  </>}
            </div>
          ))}
        </Panel>
      )}

      {bosses.length > 0 && (
        <Panel title="NEXT BILLS" icon="sword">
          {bosses.map((b) => {
            const days = daysBetween(today, b.dueDate!)
            const covered = b.target > 0 ? b.balance.total / b.target : 0
            return (
              <button key={b.jar.id} className="row tap" onClick={() => go({ name: 'jar', id: b.jar.id })}>
                <JarWithIcon fill={b.progress} color={b.jar.color} icon={b.jar.icon} scale={3} overdue={b.overdue} />
                <div className="grow">
                  <div className="row-head">
                    <span>{b.jar.name}</span>
                    <span className={b.overdue || days <= 2 ? 'tag red' : 'tag'}>{daysLeftLabel(b.overdue ? -1 : days)}</span>
                  </div>
                  <PixelBar value={covered} color={covered >= 1 ? '#a7f070' : '#ef7d57'} />
                  <div className="muted"><Money v={b.balance.total} /> / <Money v={b.target} /></div>
                </div>
              </button>
            )
          })}
        </Panel>
      )}

      <Panel title="QUESTS" icon="flag">
        {quests.length === 0 && <p className="muted">No active quests. Plan a trip!</p>}
        {quests.map((q) => (
          <button key={q.jar.id} className="row tap" onClick={() => go({ name: 'jar', id: q.jar.id })}>
            <Icon name={q.jar.icon} size={28} />
            <div className="grow">
              <div className="row-head"><span>{q.jar.name}</span><span className="muted">{Math.round(q.progress * 100)}%</span></div>
              <PixelBar value={q.progress} color={q.jar.color} />
            </div>
          </button>
        ))}
        <button className="btn btn-sm" onClick={() => go({ name: 'quests' })}>ALL QUESTS</button>
      </Panel>

      {spending && <SpendDialog onClose={() => setSpending(false)} />}
    </div>
  )
}
