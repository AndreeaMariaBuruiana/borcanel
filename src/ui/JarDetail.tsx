import { useState } from 'react'
import { daysBetween } from '../domain/dates'
import { partsProgress } from '../domain/engine'
import { formatMoney, fromLei, parseAmount } from '../domain/money'
import { actions } from '../domain/store'
import type { Account, Transaction } from '../domain/types'
import { BudgetMeter } from './BudgetMeter'
import { ACCOUNT_OPTIONS, daysLeftLabel, describeRecurrence, Dialog, fmtDate, Money, Panel, ScreenTitle, Toggle } from './common'
import { useApp } from './ctx'
import { Icon, JarWithIcon } from './icons'
import { PixelBar } from './pixel'

const KIND_LABEL = { bill: 'BILL', budget: 'BUDGET', goal: 'QUEST', free: 'SAVINGS' }

type Mode = null | 'pay' | 'spend' | 'move' | 'adjust'

export function JarDetail({ id }: { id: string }) {
  const { state, statuses, today, go, back, update, sound } = useApp()
  const s = statuses.find((x) => x.jar.id === id)
  const [mode, setMode] = useState<Mode>(null)
  if (!s) return <div className="screen"><ScreenTitle>?</ScreenTitle><p>This jar doesn't exist anymore.</p></div>
  const { jar } = s
  const isSurplus = jar.id === state.settings.surplusJarId
  const own = jar.kind === 'budget' && jar.funding === 'own'
  const days = s.dueDate ? daysBetween(today, s.dueDate) : null
  const history = state.transactions.filter((t) => touches(t, id)).slice(-15).reverse()
  const feeders = state.sources.filter((x) => !x.archived && x.splits.some((sp) => sp.jarId === id))
  const moneyIn = () => feeders[0] && go({ name: 'coin', sourceId: feeders[0].id })

  return (
    <div className="screen">
      <ScreenTitle icon={jar.icon}>{jar.name.toUpperCase()}</ScreenTitle>

      <Panel className="jar-hero">
        <JarWithIcon fill={jar.kind === 'free' && s.target === 0 ? 0.6 : s.progress} color={jar.color} icon={jar.icon} scale={7} overdue={s.overdue && s.remaining > 0} />
        <div className="grow">
          <span className="tag">{KIND_LABEL[jar.kind]}{own ? ' · OWN INCOME' : ''}</span>
          <Money v={s.balance.total} className="big gold" />
          {s.target > 0 && !s.budget && (
            <div className="muted">
              of <Money v={s.target} />{jar.currency === 'EUR' && <> ({formatMoney(jar.amount, 'EUR')})</>}
            </div>
          )}
          <div className="split">
            <span><Icon name="card" size={16} /> <Money v={s.balance.card} /></span>
            <span><Icon name="cash" size={16} /> <Money v={s.balance.cash} /></span>
          </div>
        </div>
      </Panel>

      {s.budget && s.target > 0 && (
        <Panel title={own ? 'LEFT UNTIL NEXT REFILL' : 'LEFT TO SPEND'}>
          <BudgetMeter s={s} />
          <dl className="stats">
            <dt>Schedule</dt><dd>{describeRecurrence(jar.recurrence)}</dd>
            {own
              ? <><dt>Money comes in</dt><dd>{feeders.length ? feeders.map((f) => f.name).join(', ') : <Money v={s.target} />}, not from paychecks</dd></>
              : <><dt>From next paycheck</dt><dd><Money v={s.ideal} className="gold" /> <span className="muted">({s.paychecksLeft} paychecks left)</span></dd></>}
            {jar.sweepLeftover && <><dt>Leftover</dt><dd>goes to Savings when the period ends</dd></>}
          </dl>
        </Panel>
      )}

      {!s.budget && jar.kind !== 'free' && (
        <Panel title="STATUS">
          {s.target === 0 ? (
            <p className="warn">No amount set yet. <button className="btn btn-sm" onClick={() => go({ name: 'edit', id })}>SET IT</button></p>
          ) : (
            <>
              <PixelBar value={s.progress} color={jar.color} segments={16} />
              <dl className="stats">
                <dt>When</dt><dd>{describeRecurrence(jar.recurrence)}</dd>
                {s.dueDate && <><dt>Deadline</dt><dd>{fmtDate(s.dueDate)} · {daysLeftLabel(s.overdue ? -1 : days!)}</dd></>}
                {(s.expected ?? 0) > 0 && <><dt>Coming from {feeders.map((f) => f.name).join(', ')}</dt><dd><Money v={s.expected!} className="good" /> before the deadline</dd></>}
                <dt>{(s.expected ?? 0) > 0 ? 'You still need' : 'Still needed'}</dt><dd><Money v={s.remaining} /></dd>
                <dt>From next paycheck</dt><dd><Money v={s.ideal} className="gold" />{s.dueDate && <span className="muted"> ({s.paychecksLeft} paychecks left)</span>}</dd>
              </dl>
              {s.done && <p className="good">★ QUEST COMPLETE!</p>}
            </>
          )}
        </Panel>
      )}

      {isSurplus && (
        <Panel title="SAVINGS">
          <p className="muted">Everything left over after your jars get their share lands here automatically.</p>
          {s.target > 0 && <><PixelBar value={s.progress} color="#ffcd75" segments={16} /><p>Target: <Money v={s.target} /> · {Math.round(s.progress * 100)}%</p></>}
          <button className="btn btn-sm" onClick={() => go({ name: 'edit', id })}>{s.target > 0 ? 'CHANGE TARGET' : 'SET A TARGET'}</button>
        </Panel>
      )}

      {jar.parts && jar.parts.length > 0 && (
        <Panel title="BREAKDOWN">
          {partsProgress(jar, s.balance.total, state.settings).map((p) => (
            <div key={p.part.id} className="part">
              <div className="row-head">
                <span>{p.part.name}</span>
                <span><Money v={p.haveLei} /> / {formatMoney(p.part.amount, jar.currency)}</span>
              </div>
              <PixelBar value={p.progress} color={jar.color} />
            </div>
          ))}
        </Panel>
      )}

      <div className="action-grid">
        {jar.kind === 'bill' && s.dueDate && <button className="btn btn-go" onClick={() => setMode('pay')}>✔ PAID IT</button>}
        {feeders.length > 0 && <button className="btn btn-go" onClick={moneyIn}>+ MONEY IN</button>}
        {jar.kind !== 'bill' && <button className="btn btn-danger" onClick={() => setMode('spend')}>− SPEND</button>}
        <button className="btn" onClick={() => setMode('move')}>⇄ MOVE</button>
        <button className="btn" onClick={() => setMode('adjust')}>± ADJUST</button>
        {!isSurplus && <button className="btn" onClick={() => go({ name: 'edit', id })}>✎ EDIT</button>}
        {!isSurplus && (
          <button className="btn btn-ghost" onClick={() => {
            if (confirm(`Archive "${jar.name}"? Its history stays in the log.`)) { update((st) => actions.archiveJar(st, id)); back() }
          }}>✖ ARCHIVE</button>
        )}
      </div>

      {history.length > 0 && (
        <Panel title="HISTORY">
          {history.map((t) => <HistoryRow key={t.id} t={t} jarId={id} />)}
        </Panel>
      )}

      {mode === 'pay' && (
        <MoneyDialog title={`PAY ${jar.name.toUpperCase()}`} defaultLei={s.target} hint={s.dueDate ? `For the ${fmtDate(s.dueDate)} due date` : undefined}
          onClose={() => setMode(null)}
          onConfirm={(amount, account, note) => {
            update((st) => actions.spend(st, id, account, amount, today, note, s.dueDate!))
            sound('pay'); setMode(null)
          }} />
      )}
      {mode === 'spend' && (
        <MoneyDialog title="SPEND" onClose={() => setMode(null)}
          onConfirm={(amount, account, note) => { update((st) => actions.spend(st, id, account, amount, today, note)); sound('pay'); setMode(null) }} />
      )}
      {mode === 'adjust' && (
        <MoneyDialog title="ADJUST BALANCE" signed hint="Positive adds money you already have (e.g. a starting balance). Negative removes it." onClose={() => setMode(null)}
          onConfirm={(amount, account, note) => { update((st) => actions.adjust(st, id, account, amount, today, note ?? 'adjustment')); sound('click'); setMode(null) }} />
      )}
      {mode === 'move' && <MoveDialog fromId={id} onClose={() => setMode(null)} />}
    </div>
  )
}

function touches(t: Transaction, id: string) {
  switch (t.type) {
    case 'income': return t.allocations.some((a) => a.jarId === id)
    case 'transfer': return t.fromJarId === id || t.toJarId === id
    default: return t.jarId === id
  }
}

function HistoryRow({ t, jarId }: { t: Transaction; jarId: string }) {
  const { state } = useApp()
  const name = (id: string) => state.jars.find((j) => j.id === id)?.name ?? '?'
  let label = ''
  let v = 0
  let icon = 'coin'
  switch (t.type) {
    case 'income': label = t.sourceId ? (state.sources.find((x) => x.id === t.sourceId)?.name ?? 'Money in') : t.refill ? 'Money in' : `Paycheck (${t.account})`; v = t.allocations.find((a) => a.jarId === jarId)?.amount ?? 0; icon = 'up'; break
    case 'spend': label = t.billDue ? `Paid · ${fmtDate(t.billDue)}` : (t.note ?? 'Spent'); v = -t.amount; icon = 'down'; break
    case 'adjust': label = t.note ?? 'Adjustment'; v = t.amount; break
    case 'transfer':
      if (t.fromJarId === t.toJarId) { label = `${t.fromAccount} → ${t.toAccount}`; v = 0 }
      else if (t.fromJarId === jarId) { label = `→ ${name(t.toJarId)}`; v = -t.amount }
      else { label = `← ${name(t.fromJarId)}`; v = t.amount }
  }
  return (
    <div className="hist-row">
      <Icon name={icon} size={16} />
      <span className="muted">{fmtDate(t.date)}</span>
      <span className="grow">{label}</span>
      <Money v={v} className={v >= 0 ? 'good' : ''} />
    </div>
  )
}

export function MoneyDialog({ title, hint, defaultLei, signed, onClose, onConfirm }: {
  title: string; hint?: string; defaultLei?: number; signed?: boolean
  onClose: () => void; onConfirm: (amountLei: number, account: Account, note?: string) => void
}) {
  const [raw, setRaw] = useState(defaultLei ? String(defaultLei / 100) : '')
  const [account, setAccount] = useState<Account>('card')
  const [note, setNote] = useState('')
  const negative = signed && raw.trim().startsWith('-')
  const value = parseAmount(raw.replace('-', '')) * (negative ? -1 : 1)
  return (
    <Dialog title={title} onClose={onClose}>
      {hint && <p className="muted">{hint}</p>}
      <label className="field">Amount (lei)
        <input inputMode={signed ? 'text' : 'decimal'} autoFocus value={raw} onChange={(e) => setRaw(e.target.value)} />
      </label>
      <Toggle value={account} onChange={setAccount} options={ACCOUNT_OPTIONS} />
      <label className="field">Note
        <input value={note} placeholder="optional" onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>BACK</button>
        <button className="btn btn-go" disabled={value === 0} onClick={() => onConfirm(value, account, note || undefined)}>OK</button>
      </div>
    </Dialog>
  )
}

function MoveDialog({ fromId, onClose }: { fromId: string; onClose: () => void }) {
  const { state, statuses, today, update, sound } = useApp()
  const [toId, setToId] = useState(statuses.find((s) => s.jar.id !== fromId)?.jar.id ?? fromId)
  const [fromAcc, setFromAcc] = useState<Account>('card')
  const [toAcc, setToAcc] = useState<Account>('card')
  const [raw, setRaw] = useState('')
  const value = parseAmount(raw)
  const toJar = state.jars.find((j) => j.id === toId)
  return (
    <Dialog title="MOVE MONEY" onClose={onClose}>
      <label className="field">To jar
        <select value={toId} onChange={(e) => setToId(e.target.value)}>
          {statuses.map((s) => <option key={s.jar.id} value={s.jar.id}>{s.jar.name}{s.jar.id === fromId ? ' (same jar – swap card/cash)' : ''}</option>)}
        </select>
      </label>
      <label className="field">Amount (lei)
        <input inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} />
      </label>
      {toJar?.currency === 'EUR' && value > 0 && <p className="muted">≈ {formatMoney(fromLei(value, 'EUR', state.settings), 'EUR')}</p>}
      <div className="field">From <Toggle value={fromAcc} onChange={setFromAcc} options={ACCOUNT_OPTIONS} /></div>
      <div className="field">To <Toggle value={toAcc} onChange={setToAcc} options={ACCOUNT_OPTIONS} /></div>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>BACK</button>
        <button className="btn btn-go" disabled={value <= 0 || (toId === fromId && fromAcc === toAcc)} onClick={() => {
          update((st) => actions.transfer(st, { jarId: fromId, account: fromAcc }, { jarId: toId, account: toAcc }, value, today))
          sound('coin'); onClose()
        }}>MOVE</button>
      </div>
    </Dialog>
  )
}
