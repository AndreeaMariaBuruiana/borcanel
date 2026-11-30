import { useMemo, useState } from 'react'
import { daysBetween } from '../domain/dates'
import { accountTotals, averageNeedPerPaycheck, jarBalances, monthFlow, upcomingBills } from '../domain/engine'
import { formatLei } from '../domain/money'
import { actions } from '../domain/store'
import { BudgetMeter } from './BudgetMeter'
import { daysLeftLabel, Money, Panel } from './common'
import { useApp } from './ctx'
import { Icon, JarWithIcon } from './icons'
import { MoneyDialog } from './JarDetail'
import { Hero, PixelBar } from './pixel'

export function Home({ celebrate }: { celebrate: boolean }) {
  const { state, statuses, today, go, sound, update } = useApp()
  const totals = useMemo(() => accountTotals(jarBalances(state.transactions)), [state.transactions])
  const flow = useMemo(() => monthFlow(state.transactions, today), [state.transactions, today])
  const [refillId, setRefillId] = useState<string | null>(null)

  const savings = statuses.find((s) => s.jar.id === state.settings.surplusJarId)
  const need = averageNeedPerPaycheck(statuses, state.settings)
  const bosses = upcomingBills(statuses)
  const budgets = statuses.filter((s) => s.budget && s.target > 0)
  const quests = statuses.filter((s) => s.jar.kind === 'goal' && !s.done).slice(0, 3)
  const daily = state.settings.paydays.length > 1

  const overdue = statuses.find((s) => s.overdue && s.remaining > 0)
  const refill = statuses.find((s) => s.budget?.refillPending && s.target > 0)
  const unset = statuses.find((s) => s.jar.kind !== 'free' && s.target === 0)
  const message = celebrate
    ? 'YES! The coins are in their jars. Nice one!'
    : overdue
      ? `Heads up: ${overdue.jar.name} is overdue! Still need ${formatLei(overdue.remaining)}.`
      : refill
        ? `Did your ${refill.jar.name} money arrive? Tap the jar to fill it up.`
        : unset
          ? `Let's set an amount for "${unset.jar.name}" so I know how much to put aside.`
          : need > 0
            ? `To stay on track you need ~${formatLei(need)} ${daily ? 'per workday' : 'per paycheck'}.`
            : 'Add your first jar and let the game begin!'

  const refillJar = statuses.find((s) => s.jar.id === refillId)

  return (
    <div className="screen">
      <section className="stage">
        <div className="stars" aria-hidden />
        <div className="speech panel">
          <div className="speech-name">{state.settings.playerName}</div>
          <p>{message}</p>
          {!celebrate && !overdue && refill && <button className="btn btn-sm btn-go" onClick={() => setRefillId(refill.jar.id)}>+ IT ARRIVED</button>}
          {!celebrate && !overdue && !refill && unset && <button className="btn btn-sm" onClick={() => go({ name: 'edit', id: unset.jar.id })}>SET IT ▶</button>}
        </div>
        <Hero happy={celebrate} />
        <div className="ground" aria-hidden />
      </section>

      <button className="btn btn-coin blink-soft" onClick={() => { sound('coin'); go({ name: 'coin' }) }}>
        <Icon name="coin" size={22} /> INSERT COIN
      </button>

      <Panel title={`THIS MONTH`} className="flow">
        <div className="flow-row">
          <div className="flow-cell">
            <Icon name="up" size={24} />
            <div><div className="label">INCOME</div><Money v={flow.income} className="good" /></div>
          </div>
          <div className="flow-cell">
            <Icon name="down" size={24} />
            <div><div className="label">OUTCOME</div><Money v={flow.outcome} className="warn" /></div>
          </div>
        </div>
        <PixelBar value={flow.income > 0 ? flow.outcome / flow.income : 0} color="#ef7d57" segments={20} />
        <div className="muted small">
          {flow.income >= flow.outcome ? <>Net: <Money v={flow.income - flow.outcome} className="good" /> kept this month</> : <>Spent <Money v={flow.outcome - flow.income} /> more than came in</>}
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
            <Money v={savings.balance.total} className="big gold" />
            {savings.target > 0 && <><PixelBar value={savings.progress} color="#ffcd75" /><div className="muted small">target <Money v={savings.target} /></div></>}
            <div className="split">
              <span><Icon name="card" size={16} /> <Money v={savings.balance.card} /></span>
              <span><Icon name="cash" size={16} /> <Money v={savings.balance.cash} /></span>
            </div>
          </div>
        </Panel>
      )}

      {budgets.length > 0 && (
        <Panel title="BUDGETS" icon="coin">
          {budgets.map((b) => (
            <div key={b.jar.id} className="budget-row">
              <button className="row tap" onClick={() => go({ name: 'jar', id: b.jar.id })}>
                <Icon name={b.jar.icon} size={28} />
                <span className="grow">{b.jar.name}</span>
              </button>
              <BudgetMeter s={b} compact onRefill={() => setRefillId(b.jar.id)} />
            </div>
          ))}
        </Panel>
      )}

      {bosses.length > 0 && (
        <Panel title="NEXT BILLS" icon="sword">
          {bosses.map((b) => {
            const days = daysBetween(today, b.dueDate!)
            return (
              <button key={b.jar.id} className="row tap" onClick={() => go({ name: 'jar', id: b.jar.id })}>
                <JarWithIcon fill={b.progress} color={b.jar.color} icon={b.jar.icon} scale={3} overdue={b.overdue} />
                <div className="grow">
                  <div className="row-head">
                    <span>{b.jar.name}</span>
                    <span className={b.overdue || days <= 2 ? 'tag red' : 'tag'}>{daysLeftLabel(b.overdue ? -1 : days)}</span>
                  </div>
                  <PixelBar value={b.progress} color={b.progress >= 1 ? '#a7f070' : '#ef7d57'} />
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
        <button className="btn btn-sm" onClick={() => go({ name: 'quests' })}>ALL QUESTS ▶</button>
      </Panel>

      {refillJar && (
        <MoneyDialog title={`${refillJar.jar.name.toUpperCase()} MONEY IN`} defaultLei={refillJar.target}
          hint="Money that comes in just for this jar. It doesn't get split across your other jars."
          onClose={() => setRefillId(null)}
          onConfirm={(amount, account, note) => {
            update((s) => actions.refill(s, refillJar.jar.id, account, amount, today, note))
            sound('jackpot'); setRefillId(null)
          }} />
      )}
    </div>
  )
}
