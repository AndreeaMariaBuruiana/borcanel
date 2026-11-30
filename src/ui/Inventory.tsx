import { useMemo, useState } from 'react'
import { daysBetween } from '../domain/dates'
import { accountTotals, jarBalances, type JarStatus } from '../domain/engine'
import { parseAmount } from '../domain/money'
import { actions } from '../domain/store'
import type { Account } from '../domain/types'
import { daysLeftLabel, Dialog, Money, Panel, ScreenTitle } from './common'
import { useApp } from './ctx'
import { CardIcon, CashIcon, JarSprite } from './pixel'

const KIND_ORDER = { free: 0, bill: 1, budget: 2, goal: 3 } as const

export function Inventory({ account }: { account: Account }) {
  const { state, statuses, today, go, update, sound } = useApp()
  const totals = useMemo(() => accountTotals(jarBalances(state.transactions)), [state.transactions])
  const [deposit, setDeposit] = useState(false)

  const jars = [...statuses]
    .filter((s) => account === 'card' || s.balance.cash !== 0)
    .sort((a, b) => KIND_ORDER[a.jar.kind] - KIND_ORDER[b.jar.kind])

  return (
    <div className="screen">
      <ScreenTitle>{account === 'card' ? 'INVENTAR · CARD' : 'INVENTAR · CASH'}</ScreenTitle>

      <Panel className="inv-total">
        {account === 'card' ? <CardIcon scale={5} /> : <CashIcon scale={5} />}
        <div>
          <div className="label">TOTAL {account === 'card' ? 'PE CARD' : 'CASH'}</div>
          <Money v={totals[account]} className="big gold" />
        </div>
      </Panel>

      {account === 'cash' && (
        <button className="btn" disabled={totals.cash <= 0} onClick={() => setDeposit(true)}>⇄ DEPUN CASH PE CARD</button>
      )}

      <div className="inv-grid">
        {jars.map((s) => <JarTile key={s.jar.id} s={s} account={account} today={today} onClick={() => go({ name: 'jar', id: s.jar.id })} />)}
        {account === 'card' && (
          <button className="slot slot-empty" onClick={() => { sound('click'); go({ name: 'edit' }) }} aria-label="Borcan nou">
            <span>+</span>
            <small>BORCAN NOU</small>
          </button>
        )}
        {account === 'cash' && jars.length === 0 && <p className="muted">N-ai bani cash în borcane. Când încasezi cash, alege „CASH” la INSERT COIN.</p>}
      </div>

      {deposit && (
        <DepositDialog
          onClose={() => setDeposit(false)}
          options={jars.filter((s) => s.balance.cash > 0)}
          onConfirm={(jarId, amount) => {
            update((st) => actions.transfer(st, { jarId, account: 'cash' }, { jarId, account: 'card' }, amount, today))
            sound('coin')
            setDeposit(false)
          }}
        />
      )}
    </div>
  )
}

function JarTile({ s, account, today, onClick }: { s: JarStatus; account: Account; today: string; onClick: () => void }) {
  const days = s.dueDate ? daysBetween(today, s.dueDate) : null
  let tag = ''
  if (s.jar.kind === 'free') tag = 'SURPLUS'
  else if (s.target === 0) tag = 'SETEAZĂ'
  else if (s.jar.kind === 'budget') tag = 'BUGET'
  else if (days !== null) tag = daysLeftLabel(s.overdue ? -1 : days)
  return (
    <button className={`slot ${s.overdue && s.remaining > 0 ? 'slot-alert' : ''}`} onClick={onClick}>
      <JarSprite fill={s.jar.kind === 'free' ? Math.min(1, s.balance.total / 500000 + 0.1) : s.progress} color={s.jar.color} scale={4} overdue={s.overdue && s.remaining > 0} />
      <span className="slot-name">{s.jar.emoji} {s.jar.name}</span>
      <Money v={s.balance[account]} className="slot-money" />
      {tag && <span className={`tag ${tag === 'RESTANT' || tag === 'SETEAZĂ' ? 'red' : ''}`}>{tag}</span>}
    </button>
  )
}

function DepositDialog({ options, onClose, onConfirm }: { options: JarStatus[]; onClose: () => void; onConfirm: (jarId: string, amount: number) => void }) {
  const [jarId, setJarId] = useState(options[0]?.jar.id ?? '')
  const max = options.find((o) => o.jar.id === jarId)?.balance.cash ?? 0
  const [amount, setAmount] = useState('')
  const value = parseAmount(amount)
  return (
    <Dialog title="DEPUN PE CARD" onClose={onClose}>
      <label className="field">Din borcanul
        <select value={jarId} onChange={(e) => setJarId(e.target.value)}>
          {options.map((o) => <option key={o.jar.id} value={o.jar.id}>{o.jar.name} ({(o.balance.cash / 100).toFixed(2)} lei cash)</option>)}
        </select>
      </label>
      <label className="field">Sumă (lei)
        <input inputMode="decimal" value={amount} placeholder={(max / 100).toFixed(2)} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>ÎNAPOI</button>
        <button className="btn btn-go" disabled={value <= 0 || value > max} onClick={() => onConfirm(jarId, value)}>DEPUN</button>
      </div>
    </Dialog>
  )
}
