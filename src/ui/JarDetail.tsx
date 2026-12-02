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
import { SpendDialog } from './Spend'

const KIND_LABEL = { bill: 'BILL', budget: 'BUDGET', invest: 'INVEST', buffer: 'BUFFER', goal: 'QUEST', free: 'SAVINGS' }

type Mode = null | 'pay' | 'spend' | 'more' | 'move' | 'adjust'

export function JarDetail({ id }: { id: string }) {
  const { state, statuses, today, go, back, update, sound } = useApp()
  const s = statuses.find((x) => x.jar.id === id)
  const [mode, setMode] = useState<Mode>(null)
  if (!s) return <div className="screen"><ScreenTitle>?</ScreenTitle><p>This jar doesn't exist anymore.</p></div>
  const { jar } = s
  const isSurplus = jar.id === state.settings.surplusJarId
  const days = s.dueDate ? daysBetween(today, s.dueDate) : null
  const history = state.transactions.filter((t) => touches(t, id)).slice(-15).reverse()
  const start = s.start ?? 0

  const main = jar.kind === 'bill'
    ? { label: 'PAID IT', mode: 'pay' as const, cls: 'btn-go' }
    : jar.kind === 'buffer'
      ? { label: 'PAY A BILL', mode: 'spend' as const, cls: 'btn-danger' }
      : jar.kind === 'invest'
        ? { label: 'INVESTED IT', mode: 'spend' as const, cls: 'btn-go' }
        : { label: 'SPEND', mode: 'spend' as const, cls: 'btn-danger' }

  return (
    <div className="screen">
      <ScreenTitle icon={jar.icon}>{jar.name.toUpperCase()}</ScreenTitle>

      <Panel className="jar-hero">
        <JarWithIcon fill={jar.kind === 'free' && s.target === 0 ? 0.6 : s.progress} color={jar.color} icon={jar.icon} scale={7} overdue={s.overdue && s.remaining > 0} />
        <div className="grow">
          <span className="tag">{KIND_LABEL[jar.kind]}</span>
          <Money v={s.balance.total} className="big gold" />
          {s.target > 0 && !s.budget && jar.kind !== 'invest' && !isSurplus && (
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

      <div className="action-row">
        <button className={`btn ${main.cls} grow`} onClick={() => setMode(main.mode)}>{main.label}</button>
        <button className="btn" onClick={() => setMode('more')}>MORE</button>
      </div>

      {s.budget && s.target > 0 && (
        <Panel title="LEFT TO SPEND">
          <BudgetMeter s={s} />
          <dl className="stats">
            <dt>Schedule</dt><dd>{describeRecurrence(jar.recurrence)}</dd>
            <dt>From next paycheck</dt><dd><Money v={s.ideal} className="gold" /> <span className="muted">({s.paychecksLeft} paychecks left)</span></dd>
            {jar.sweepLeftover && <><dt>Leftover</dt><dd>goes to the jars that need it most, the rest to Savings</dd></>}
          </dl>
        </Panel>
      )}

      {jar.kind === 'invest' && (
        <Panel title="THIS PERIOD">
          {s.target === 0 ? (
            <p className="warn">No target set yet. <button className="btn btn-sm" onClick={() => go({ name: 'edit', id })}>SET IT</button></p>
          ) : (
            <>
              <PixelBar value={s.progress} color={jar.color} segments={16} />
              <dl className="stats">
                <dt>Put aside</dt><dd><Money v={s.period?.funded ?? 0} /> of <Money v={s.target} /></dd>
                <dt>Schedule</dt><dd>{describeRecurrence(jar.recurrence)}</dd>
                <dt>From next paycheck</dt><dd><Money v={s.ideal} className="gold" /> <span className="muted">({s.paychecksLeft} paychecks left)</span></dd>
                <dt>After that</dt><dd>everything extra goes to Savings</dd>
              </dl>
              {s.done && <p className="good">Target reached for this period!</p>}
            </>
          )}
        </Panel>
      )}

      {jar.kind === 'buffer' && (
        <Panel title="BUFFER">
          <PixelBar value={s.progress} color={jar.color} segments={16} />
          <dl className="stats">
            <dt>Kept at</dt><dd><Money v={s.target} /></dd>
            <dt>Missing</dt><dd><Money v={s.remaining} className={s.remaining > 0 ? 'warn' : 'good'} /></dd>
          </dl>
          <p className="muted small">Pay bills from here. Whatever you take out gets refilled from your next paychecks, before anything else.</p>
        </Panel>
      )}

      {(jar.kind === 'bill' || jar.kind === 'goal') && (
        <Panel title="STATUS">
          {s.target === 0 ? (
            <p className="warn">No amount set yet. <button className="btn btn-sm" onClick={() => go({ name: 'edit', id })}>SET IT</button></p>
          ) : (
            <>
              <PixelBar value={s.progress} color={jar.color} segments={16} />
              <dl className="stats">
                <dt>When</dt><dd>{describeRecurrence(jar.recurrence)}</dd>
                {s.dueDate && <><dt>Deadline</dt><dd>{fmtDate(s.dueDate)} · {daysLeftLabel(s.overdue ? -1 : days!)}</dd></>}
                <dt>Still needed</dt><dd><Money v={s.remaining} /></dd>
                <dt>From next paycheck</dt><dd><Money v={s.ideal} className="gold" />{s.dueDate && <span className="muted"> ({s.paychecksLeft} paychecks left)</span>}</dd>
              </dl>
              {s.done && <p className="good">QUEST COMPLETE!</p>}
            </>
          )}
        </Panel>
      )}

      {isSurplus && (
        <Panel title="SAVINGS">
          <p className="muted">Everything left over after your jars get their share lands here automatically.</p>
          {start > 0 && <p>Plus your starting money: <Money v={start} /> <span className="muted">(not in any jar). Total: <Money v={s.balance.total + start} className="gold" /></span></p>}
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

      {history.length > 0 && (
        <Panel title="HISTORY">
          {history.map((t) => <HistoryRow key={t.id} t={t} jarId={id} />)}
        </Panel>
      )}

      {mode === 'more' && (
        <Dialog title={jar.name.toUpperCase()} onClose={() => setMode(null)}>
          <div className="menu">
            <button className="btn" onClick={() => setMode('move')}>MOVE TO ANOTHER JAR</button>
            <button className="btn" onClick={() => setMode('adjust')}>FIX THE BALANCE</button>
            {!isSurplus && <button className="btn" onClick={() => go({ name: 'edit', id })}>EDIT JAR</button>}
            {!isSurplus && (
              <button className="btn btn-ghost" onClick={() => {
                if (confirm(`Archive "${jar.name}"? Its history stays in the log.`)) { update((st) => actions.archiveJar(st, id)); back() }
              }}>ARCHIVE</button>
            )}
            <button className="btn btn-ghost" onClick={() => setMode(null)}>CLOSE</button>
          </div>
        </Dialog>
      )}
      {mode === 'pay' && (
        <MoneyDialog title={`PAY ${jar.name.toUpperCase()}`} defaultLei={s.target} hint={s.dueDate ? `For the ${fmtDate(s.dueDate)} due date` : undefined}
          onClose={() => setMode(null)}
          onConfirm={(amount, account, note) => {
            update((st) => actions.spend(st, id, account, amount, today, note, s.dueDate!))
            sound('pay'); setMode(null)
          }} />
      )}
      {mode === 'spend' && <SpendDialog jarId={id} title={main.label} onClose={() => setMode(null)} />}
      {mode === 'adjust' && (
        <MoneyDialog title="FIX THE BALANCE" signed hint="Positive adds money you already have. Negative removes it. Use this only to correct mistakes." onClose={() => setMode(null)}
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
    case 'income': label = `Paycheck (${t.account})`; v = t.allocations.find((a) => a.jarId === jarId)?.amount ?? 0; icon = 'up'; break
    case 'spend': label = t.billDue ? `Paid · ${fmtDate(t.billDue)}` : (t.note ?? 'Spent'); v = -t.amount; icon = 'down'; break
    case 'adjust': label = t.note ?? 'Adjustment'; v = t.amount; break
    case 'transfer':
      if (t.fromJarId === t.toJarId) { label = `${t.fromAccount} to ${t.toAccount}`; v = 0 }
      else if (t.fromJarId === jarId) { label = t.cover ? `Covered ${name(t.toJarId)} overspend` : `To ${name(t.toJarId)}`; v = -t.amount }
      else { label = t.cover ? `Cover from ${name(t.fromJarId)}` : t.sweepFor ? `Leftover from ${name(t.fromJarId)}` : `From ${name(t.fromJarId)}`; v = t.amount }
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

/** Mută bani dintr-un borcan în altul, pe același cont (card la card, cash la cash). */
function MoveDialog({ fromId, onClose }: { fromId: string; onClose: () => void }) {
  const { state, statuses, today, update, sound } = useApp()
  const targets = statuses.filter((s) => s.jar.id !== fromId)
  const from = statuses.find((s) => s.jar.id === fromId)
  const [toId, setToId] = useState(targets[0]?.jar.id ?? '')
  const [account, setAccount] = useState<Account>('card')
  const [raw, setRaw] = useState('')
  const value = parseAmount(raw)
  const toJar = state.jars.find((j) => j.id === toId)
  return (
    <Dialog title="MOVE MONEY" onClose={onClose}>
      <label className="field">To jar
        <select value={toId} onChange={(e) => setToId(e.target.value)}>
          {targets.map((s) => <option key={s.jar.id} value={s.jar.id}>{s.jar.name}</option>)}
        </select>
      </label>
      <div className="field">Which money
        <Toggle value={account} onChange={setAccount} options={ACCOUNT_OPTIONS} />
        <span className="muted small">Available: <Money v={from?.balance[account] ?? 0} /></span>
      </div>
      <label className="field">Amount (lei)
        <input inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} />
      </label>
      {toJar?.currency === 'EUR' && value > 0 && <p className="muted">≈ {formatMoney(fromLei(value, 'EUR', state.settings), 'EUR')}</p>}
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>BACK</button>
        <button className="btn btn-go" disabled={value <= 0 || !toId} onClick={() => {
          update((st) => actions.transfer(st, { jarId: fromId, account }, { jarId: toId, account }, value, today))
          sound('coin'); onClose()
        }}>MOVE</button>
      </div>
    </Dialog>
  )
}
