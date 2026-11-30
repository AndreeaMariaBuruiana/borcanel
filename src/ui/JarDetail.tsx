import { useState } from 'react'
import { daysBetween } from '../domain/dates'
import { partsProgress } from '../domain/engine'
import { formatMoney, fromLei, parseAmount } from '../domain/money'
import { actions } from '../domain/store'
import type { Account, Transaction } from '../domain/types'
import { daysLeftLabel, describeRecurrence, Dialog, fmtDate, Money, Panel, ScreenTitle, Toggle } from './common'
import { useApp } from './ctx'
import { JarSprite, PixelBar } from './pixel'

const KIND_LABEL = { bill: 'FACTURĂ', budget: 'BUGET FIX', goal: 'QUEST', free: 'SURPLUS' }

type Mode = null | 'pay' | 'spend' | 'move' | 'adjust'

export function JarDetail({ id }: { id: string }) {
  const { state, statuses, today, go, back, update, sound } = useApp()
  const s = statuses.find((x) => x.jar.id === id)
  const [mode, setMode] = useState<Mode>(null)
  if (!s) return <div className="screen"><ScreenTitle>?</ScreenTitle><p>Borcanul nu mai există.</p></div>
  const { jar } = s
  const isSurplus = jar.id === state.settings.surplusJarId
  const days = s.dueDate ? daysBetween(today, s.dueDate) : null
  const history = state.transactions.filter((t) => touches(t, id)).slice(-12).reverse()

  return (
    <div className="screen">
      <ScreenTitle>{jar.emoji} {jar.name.toUpperCase()}</ScreenTitle>

      <Panel className="jar-hero">
        <JarSprite fill={jar.kind === 'free' ? 0.6 : s.progress} color={jar.color} scale={8} overdue={s.overdue && s.remaining > 0} />
        <div className="grow">
          <span className="tag">{KIND_LABEL[jar.kind]}</span>
          <Money v={s.balance.total} className="big gold" />
          {s.target > 0 && (
            <div className="muted">
              din <Money v={s.target} />{jar.currency === 'EUR' && <> ({formatMoney(jar.amount, 'EUR')})</>}
            </div>
          )}
          <div className="split">
            <span>💳 <Money v={s.balance.card} /></span>
            <span>💵 <Money v={s.balance.cash} /></span>
          </div>
        </div>
      </Panel>

      {jar.kind !== 'free' && (
        <Panel title="STATUS">
          {s.target === 0 ? (
            <p className="warn">Suma nu e setată încă. <button className="btn btn-sm" onClick={() => go({ name: 'edit', id })}>SETEAZĂ</button></p>
          ) : (
            <>
              <PixelBar value={s.progress} color={jar.color} segments={16} />
              <dl className="stats">
                <dt>Când</dt><dd>{describeRecurrence(jar.recurrence)}</dd>
                {s.dueDate && <><dt>{jar.kind === 'budget' ? 'Perioada nouă' : 'Termen'}</dt><dd>{fmtDate(s.dueDate)} · {daysLeftLabel(s.overdue ? -1 : days!)}</dd></>}
                {jar.kind === 'budget' && <><dt>Alimentat</dt><dd>{Math.round(s.progress * 100)}% din bugetul perioadei</dd></>}
                <dt>Mai trebuie</dt><dd><Money v={s.remaining} /></dd>
                <dt>Din următoarea încasare</dt><dd><Money v={s.ideal} className="gold" /> {s.paychecksLeft > 0 && <span className="muted">({s.paychecksLeft} încasări rămase)</span>}</dd>
              </dl>
            </>
          )}
        </Panel>
      )}

      {jar.parts && jar.parts.length > 0 && (
        <Panel title="DEFALCARE">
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
        {jar.kind === 'bill' && s.dueDate && <button className="btn btn-go" onClick={() => setMode('pay')}>✔ AM PLĂTIT</button>}
        {jar.kind !== 'bill' && <button className="btn btn-go" onClick={() => setMode('spend')}>− CHELTUIALĂ</button>}
        <button className="btn" onClick={() => setMode('move')}>⇄ MUTĂ BANI</button>
        <button className="btn" onClick={() => setMode('adjust')}>± CORECTEAZĂ</button>
        {!isSurplus && <button className="btn" onClick={() => go({ name: 'edit', id })}>✎ EDITEAZĂ</button>}
        {!isSurplus && (
          <button className="btn btn-danger" onClick={() => {
            if (confirm(`Arhivezi „${jar.name}”? Banii rămași în el nu se pierd din istoric.`)) { update((st) => actions.archiveJar(st, id)); back() }
          }}>✖ ARHIVEAZĂ</button>
        )}
      </div>

      {history.length > 0 && (
        <Panel title="ISTORIC">
          {history.map((t) => <HistoryRow key={t.id} t={t} jarId={id} />)}
        </Panel>
      )}

      {mode === 'pay' && (
        <MoneyDialog title={`PLĂTESC ${jar.name.toUpperCase()}`} defaultLei={s.target} hint={s.dueDate ? `Scadența din ${fmtDate(s.dueDate)}` : undefined}
          onClose={() => setMode(null)}
          onConfirm={(amount, account, note) => {
            update((st) => actions.spend(st, id, account, amount, today, note, s.dueDate!))
            sound('pay'); setMode(null)
          }} />
      )}
      {mode === 'spend' && (
        <MoneyDialog title="CHELTUIALĂ" onClose={() => setMode(null)}
          onConfirm={(amount, account, note) => { update((st) => actions.spend(st, id, account, amount, today, note)); sound('pay'); setMode(null) }} />
      )}
      {mode === 'adjust' && (
        <MoneyDialog title="CORECTEAZĂ SOLDUL" signed hint="Pozitiv = adaugi bani existenți (ex. sold inițial). Negativ = scazi." onClose={() => setMode(null)}
          onConfirm={(amount, account, note) => { update((st) => actions.adjust(st, id, account, amount, today, note ?? 'corecție')); sound('click'); setMode(null) }} />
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
  switch (t.type) {
    case 'income': label = `Încasare ${t.account}`; v = t.allocations.find((a) => a.jarId === jarId)?.amount ?? 0; break
    case 'spend': label = t.billDue ? `Plată ${fmtDate(t.billDue)}` : (t.note ?? 'Cheltuială'); v = -t.amount; break
    case 'adjust': label = t.note ?? 'Corecție'; v = t.amount; break
    case 'transfer':
      if (t.fromJarId === t.toJarId) { label = `${t.fromAccount} → ${t.toAccount}`; v = 0 }
      else if (t.fromJarId === jarId) { label = `→ ${name(t.toJarId)}`; v = -t.amount }
      else { label = `← ${name(t.fromJarId)}`; v = t.amount }
  }
  return (
    <div className="hist-row">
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
      <label className="field">Sumă (lei)
        <input inputMode={signed ? 'text' : 'decimal'} autoFocus value={raw} onChange={(e) => setRaw(e.target.value)} />
      </label>
      <Toggle value={account} onChange={setAccount} options={[{ v: 'card', label: '💳 CARD' }, { v: 'cash', label: '💵 CASH' }]} />
      <label className="field">Notă
        <input value={note} placeholder="opțional" onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>ÎNAPOI</button>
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
    <Dialog title="MUTĂ BANI" onClose={onClose}>
      <label className="field">În borcanul
        <select value={toId} onChange={(e) => setToId(e.target.value)}>
          {statuses.map((s) => <option key={s.jar.id} value={s.jar.id}>{s.jar.name}{s.jar.id === fromId ? ' (același – schimb card/cash)' : ''}</option>)}
        </select>
      </label>
      <label className="field">Sumă (lei)
        <input inputMode="decimal" value={raw} onChange={(e) => setRaw(e.target.value)} />
      </label>
      {toJar?.currency === 'EUR' && value > 0 && <p className="muted">≈ {formatMoney(fromLei(value, 'EUR', state.settings), 'EUR')}</p>}
      <div className="field">Din <Toggle value={fromAcc} onChange={setFromAcc} options={[{ v: 'card', label: 'CARD' }, { v: 'cash', label: 'CASH' }]} /></div>
      <div className="field">În <Toggle value={toAcc} onChange={setToAcc} options={[{ v: 'card', label: 'CARD' }, { v: 'cash', label: 'CASH' }]} /></div>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>ÎNAPOI</button>
        <button className="btn btn-go" disabled={value <= 0 || (toId === fromId && fromAcc === toAcc)} onClick={() => {
          update((st) => actions.transfer(st, { jarId: fromId, account: fromAcc }, { jarId: toId, account: toAcc }, value, today))
          sound('coin'); onClose()
        }}>MUTĂ</button>
      </div>
    </Dialog>
  )
}
