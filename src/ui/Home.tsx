import { useMemo } from 'react'
import { daysBetween } from '../domain/dates'
import { accountTotals, averageNeedPerPaycheck, jarBalances, upcomingBills } from '../domain/engine'
import { formatLei } from '../domain/money'
import { daysLeftLabel, Money, Panel } from './common'
import { useApp } from './ctx'
import { CardIcon, CashIcon, Hero, JarSprite, PixelBar, TrophyIcon } from './pixel'

export function Home({ celebrate }: { celebrate: boolean }) {
  const { state, statuses, today, go, sound } = useApp()
  const totals = useMemo(() => accountTotals(jarBalances(state.transactions)), [state.transactions])
  const savings = statuses.find((s) => s.jar.id === state.settings.surplusJarId)
  const need = averageNeedPerPaycheck(statuses, state.settings)
  const bosses = upcomingBills(statuses)
  const quests = statuses.filter((s) => s.jar.kind === 'goal' && !s.done).slice(0, 2)
  const daily = state.settings.paydays.length > 1

  const overdue = statuses.find((s) => s.overdue && s.remaining > 0)
  const unset = statuses.find((s) => s.jar.kind !== 'free' && s.target === 0)
  const message = celebrate
    ? 'YES! Monedele au ajuns în borcane. +1 pentru tine!'
    : overdue
      ? `Atenție: ${overdue.jar.name} e restant! Mai trebuie ${formatLei(overdue.remaining)}.`
      : unset
        ? `Hai să setăm suma pentru „${unset.jar.name}”, ca să știu cât pun deoparte.`
        : need > 0
          ? `Ca să fii pe drumul cel bun, ai nevoie de ~${formatLei(need)} ${daily ? 'pe zi de lucru' : 'pe încasare'}.`
          : 'Adaugă primul borcan și hai să începem jocul!'

  return (
    <div className="screen">
      <section className="stage">
        <div className="stars" aria-hidden />
        <div className="speech panel">
          <div className="speech-name">{state.settings.playerName}</div>
          <p>{message}</p>
          {unset && !celebrate && !overdue && (
            <button className="btn btn-sm" onClick={() => go({ name: 'edit', id: unset.jar.id })}>SETEAZĂ ▶</button>
          )}
        </div>
        <Hero happy={celebrate} />
        <div className="ground" aria-hidden />
      </section>

      <button className="btn btn-coin blink-soft" onClick={() => { sound('coin'); go({ name: 'coin' }) }}>
        ▶ INSERT COIN
      </button>

      <div className="wallets">
        <Panel className="wallet" onClick={() => go({ name: 'card' })}>
          <CardIcon />
          <span className="label">CARD</span>
          <Money v={totals.card} />
        </Panel>
        <Panel className="wallet" onClick={() => go({ name: 'cash' })}>
          <CashIcon />
          <span className="label">CASH</span>
          <Money v={totals.cash} />
        </Panel>
      </div>

      {savings && (
        <Panel className="hiscore" onClick={() => go({ name: 'jar', id: savings.jar.id })}>
          <TrophyIcon scale={5} />
          <div className="grow">
            <div className="label">HI-SCORE · ECONOMII</div>
            <Money v={savings.balance.total} className="big gold" />
            <div className="split">
              <span>💳 <Money v={savings.balance.card} /></span>
              <span>💵 <Money v={savings.balance.cash} /></span>
            </div>
          </div>
        </Panel>
      )}

      {bosses.length > 0 && (
        <Panel title="⚔ URMĂTOARELE FACTURI">
          {bosses.map((b) => {
            const days = daysBetween(today, b.dueDate!)
            return (
              <button key={b.jar.id} className="row tap" onClick={() => go({ name: 'jar', id: b.jar.id })}>
                <JarSprite fill={b.progress} color={b.jar.color} scale={2} overdue={b.overdue} />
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

      <Panel title="🗺 QUESTS" className="quests-mini">
        {quests.length === 0 && <p className="muted">Niciun quest activ. Plănuiește un trip!</p>}
        {quests.map((q) => (
          <button key={q.jar.id} className="row tap" onClick={() => go({ name: 'jar', id: q.jar.id })}>
            <div className="grow">
              <div className="row-head"><span>{q.jar.emoji} {q.jar.name}</span><span className="muted">{Math.round(q.progress * 100)}%</span></div>
              <PixelBar value={q.progress} color={q.jar.color} />
            </div>
          </button>
        ))}
        <button className="btn btn-sm" onClick={() => go({ name: 'quests' })}>TOATE ▶</button>
      </Panel>
    </div>
  )
}
