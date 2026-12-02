import { useMemo, useState } from 'react'
import { dayNum, endOfMonth, monthDays, shiftMonth, weekday } from '../domain/dates'
import { monthlyNeed } from '../domain/engine'
import { formatLei, parseAmount } from '../domain/money'
import { monthSummary, projectSessions, type DayPlan } from '../domain/plan'
import { actions } from '../domain/store'
import type { Account, ISODate, Transaction } from '../domain/types'
import { ACCOUNT_OPTIONS, Dialog, fmtDate, Money, Panel, ScreenTitle, Toggle } from './common'
import { useApp } from './ctx'
import { Icon } from './icons'

const MONTHS_LONG = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER']
const HEAD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
/** sumă scurtă pentru celulele calendarului: 1250 lei → „1250”, 85,5 → „86” */
const short = (b: number) => String(Math.round(b / 100))

/** Calendarul cu ședințe: pui pe fiecare zi cât estimezi că încasezi, iar aplicația arată unde vor ajunge banii. */
export function Plan() {
  const { state, statuses, today } = useApp()
  const [month, setMonth] = useState(() => shiftMonth(today, 0))
  const [open, setOpen] = useState<ISODate | null>(null)

  const sum = useMemo(() => monthSummary(state, month, today), [state, month, today])
  const until = endOfMonth(month)
  const future = dayNum(until) >= dayNum(today)
  const projection = useMemo(() => (future ? projectSessions(state, today, until) : null), [state, today, until, future])
  const need = monthlyNeed(statuses, state.settings)
  const [y, m] = month.split('-').map(Number)
  const lead = (weekday(month) + 6) % 7
  const jar = (id: string) => state.jars.find((j) => j.id === id)
  const openDay = sum.days.find((d) => d.date === open)

  return (
    <div className="screen">
      <ScreenTitle icon="calendar">PLAN</ScreenTitle>

      <Panel className="cal">
        <div className="cal-nav">
          <button className="btn btn-sm" onClick={() => setMonth(shiftMonth(month, -1))}>PREV</button>
          <span className="cal-title">{MONTHS_LONG[m - 1]} {y}</span>
          <button className="btn btn-sm" onClick={() => setMonth(shiftMonth(month, 1))}>NEXT</button>
        </div>
        <div className="cal-grid">
          {HEAD.map((h) => <span key={h} className="cal-head">{h}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={`b${i}`} />)}
          {sum.days.map((d) => {
            const past = dayNum(d.date) < dayNum(today)
            const missed = past && d.planned > 0 && d.actual === 0
            return (
              <button key={d.date} className={`cal-day ${d.date === today ? 'today' : ''} ${past ? 'past' : ''} ${d.planned > 0 ? 'has' : ''}`} onClick={() => setOpen(d.date)}>
                <span className="cal-num">{Number(d.date.slice(8))}</span>
                {d.actual > 0 && <span className="cal-actual">+{short(d.actual)}</span>}
                {d.planned > 0 && d.actual === 0 && <span className={missed ? 'cal-missed' : 'cal-planned'}>{short(d.planned)}</span>}
                {d.plannedCash > 0 && d.actual === 0 && <span className="cal-cash">CASH</span>}
              </button>
            )
          })}
        </div>
        <p className="muted small">Tap a day to add what you expect to earn there. These are only estimates: when a session is done, log it yourself with INSERT COIN. <span className="gold">Gold</span> = planned, <span className="good">green</span> = received. CASH = paid in cash{state.settings.cashToSavings ? ', goes straight to Savings' : ''}.</p>
      </Panel>

      <Panel title="THIS MONTH" icon="coin">
        <dl className="stats">
          <dt>Received</dt><dd><Money v={sum.earned} className="good" /></dd>
          <dt>Still planned</dt><dd><Money v={sum.ahead} className="gold" />{sum.aheadCash > 0 && <span className="muted"> (<Money v={sum.aheadCash} /> cash{state.settings.cashToSavings ? ', to Savings' : ''})</span>}</dd>
          <dt>Expected total</dt><dd><Money v={sum.expected} className="big gold" /></dd>
          {sum.missed > 0 && <><dt>Planned but not logged</dt><dd><Money v={sum.missed} className="warn" /></dd></>}
          <dt>Your jars need</dt><dd>≈ <Money v={need} /> a month</dd>
        </dl>
        {need > 0 && (sum.expected >= need
          ? <p className="good">Covers your jars. About <Money v={sum.expected - need} /> extra goes to Savings.</p>
          : <p className="warn">Short by about <Money v={need - sum.expected} />. Plan more sessions or expect smaller savings.</p>)}
      </Panel>

      {projection && projection.total > 0 && (
        <Panel title="IF THE PLAN HOLDS" icon="flag">
          <p className="muted small">Where the <Money v={projection.total} /> still planned until {fmtDate(until)} would go, split like a real paycheck.</p>
          {[...projection.perJar.entries()].sort((a, b) => b[1] - a[1]).map(([id, v]) => (
            <div key={id} className="alloc-row">
              <Icon name={jar(id)?.icon ?? 'jar'} size={20} />
              <span className="grow">{jar(id)?.name ?? '?'}</span>
              <Money v={v} className="gold" />
            </div>
          ))}
          {projection.bills.length > 0 && (
            <>
              <div className="tier-title">BILLS DUE</div>
              {projection.bills.map((b) => (
                <div key={b.jarId} className="alloc-row">
                  <Icon name={jar(b.jarId)?.icon ?? 'sword'} size={18} />
                  <span className="grow">{jar(b.jarId)?.name} · {fmtDate(b.due)}</span>
                  {b.ok ? <span className="good">READY</span> : <span className="warn">SHORT <Money v={b.target - b.projected} /></span>}
                </div>
              ))}
            </>
          )}
        </Panel>
      )}

      {openDay && <DayDialog day={openDay} onClose={() => setOpen(null)} />}
    </div>
  )
}

function DayDialog({ day, onClose }: { day: DayPlan; onClose: () => void }) {
  const { state, update, sound } = useApp()
  const [raw, setRaw] = useState('')
  const [account, setAccount] = useState<Account>('card')
  const toSavings = state.settings.cashToSavings
  const received = state.transactions.filter((t): t is Extract<Transaction, { type: 'income' }> => t.type === 'income' && t.date === day.date)
  const [note, setNote] = useState('')
  const [repeat, setRepeat] = useState<'once' | 'weekly'>('once')
  const value = parseAmount(raw)
  const repeatDates = repeat === 'weekly'
    ? monthDays(day.date).filter((d) => dayNum(d) >= dayNum(day.date) && (dayNum(d) - dayNum(day.date)) % 7 === 0)
    : [day.date]

  const add = () => {
    if (value <= 0) return
    update((s) => repeatDates.reduce((st, d) => actions.addSession(st, d, value, note.trim() || undefined, account), s))
    sound('coin')
    setRaw('')
    setNote('')
  }

  return (
    <Dialog title={fmtDate(day.date).toUpperCase()} onClose={onClose}>
      {received.length > 0 && <div className="tier-title">RECEIVED (LOGGED BY YOU)</div>}
      {received.map((t) => (
        <div key={t.id} className="alloc-row">
          <Icon name="up" size={18} />
          <span className="grow">{t.note ?? 'Paycheck'}{t.account === 'cash' && <span className="tag">CASH</span>}</span>
          <Money v={t.amount} className="good" />
          <button className="btn btn-sm btn-danger" onClick={() => {
            if (confirm(`Delete this ${formatLei(t.amount)} paycheck? The money comes back out of the jars it was split into.`)) { update((st) => actions.deleteTx(st, t.id)); sound('click') }
          }}>DEL</button>
        </div>
      ))}

      <div className="tier-title">PLANNED (ESTIMATE ONLY)</div>

      {day.sessions.length === 0 && <p className="muted">Nothing planned for this day.</p>}
      {day.sessions.map((s) => (
        <div key={s.id} className="alloc-row">
          <Icon name="calendar" size={18} />
          <span className="grow">{s.note ?? 'Session'}{s.account === 'cash' && <span className="tag">CASH</span>}</span>
          <Money v={s.amount} className="gold" />
          <button className="btn btn-sm btn-danger" onClick={() => { update((st) => actions.deleteSession(st, s.id)); sound('click') }}>DEL</button>
        </div>
      ))}

      <div className="tier-title">ADD A SESSION</div>
      <div className="field-row nowrap">
        <input className="amount-in" inputMode="decimal" placeholder="lei" value={raw} onChange={(e) => setRaw(e.target.value)} aria-label="Expected amount" />
        <input className="grow" placeholder="what / who (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Toggle value={account} onChange={setAccount} options={ACCOUNT_OPTIONS} />
      {account === 'cash' && <p className="muted small">{toSavings ? 'Cash goes straight to Savings, it is not split into jars.' : 'Cash is split into jars like card money (see Options).'}</p>}
      <Toggle value={repeat} onChange={setRepeat} options={[{ v: 'once', label: 'ONLY THIS DAY' }, { v: 'weekly', label: 'EVERY WEEK THIS MONTH' }]} />
      {repeat === 'weekly' && <p className="muted small">Adds it on {repeatDates.length} days: {repeatDates.map((d) => Number(d.slice(8))).join(', ')}.</p>}

      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>CLOSE</button>
        <button className="btn btn-go" disabled={value <= 0} onClick={add}>ADD</button>
      </div>
    </Dialog>
  )
}

