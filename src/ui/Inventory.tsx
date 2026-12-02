import { useMemo, useState } from 'react'
import { daysBetween } from '../domain/dates'
import { accountTotals, jarBalances, type JarStatus } from '../domain/engine'
import { parseAmount } from '../domain/money'
import { actions } from '../domain/store'
import type { Account } from '../domain/types'
import { daysLeftLabel, Dialog, Money, Panel, ScreenTitle } from './common'
import { useApp } from './ctx'
import { Icon, JarWithIcon } from './icons'

const KIND_ORDER = { free: 0, buffer: 1, bill: 2, budget: 3, invest: 4, goal: 5 } as const

export function Inventory({ account }: { account: Account }) {
  const { state, statuses, today, go, update, sound } = useApp()
  const totals = useMemo(() => accountTotals(jarBalances(state.transactions), state.settings), [state.transactions, state.settings])
  const [deposit, setDeposit] = useState(false)
  const start = account === 'card' ? state.settings.startCard : state.settings.startCash

  const jars = [...statuses]
    .filter((s) => account === 'card' || s.balance.cash !== 0)
    .sort((a, b) => KIND_ORDER[a.jar.kind] - KIND_ORDER[b.jar.kind])

  return (
    <div className="screen">
      <ScreenTitle icon={account}>{account === 'card' ? 'INVENTORY · CARD' : 'INVENTORY · CASH'}</ScreenTitle>

      <Panel className="inv-total">
        <Icon name={account} size={56} />
        <div>
          <div className="label">TOTAL {account === 'card' ? 'ON CARD' : 'IN CASH'}</div>
          <Money v={totals[account]} className="big gold" />
          {start > 0 && <div className="muted small">incl. <Money v={start} /> starting money, kept outside the jars</div>}
        </div>
      </Panel>

      {account === 'cash' && (
        <button className="btn" disabled={totals.cash <= 0} onClick={() => setDeposit(true)}>DEPOSIT CASH TO CARD</button>
      )}

      <div className="inv-grid">
        {jars.map((s) => <JarTile key={s.jar.id} s={s} account={account} today={today} onClick={() => go({ name: 'jar', id: s.jar.id })} />)}
        {account === 'card' && (
          <button className="slot slot-empty" onClick={() => { sound('click'); go({ name: 'edit' }) }} aria-label="New jar">
            <span>+</span>
            <small>NEW JAR</small>
          </button>
        )}
        {account === 'cash' && jars.length === 0 && <p className="muted">No cash in your jars. When you get paid in cash, pick CASH on the Insert Coin screen.</p>}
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
  let alert = false
  if (s.jar.kind === 'free') tag = 'SURPLUS'
  else if (s.target === 0) { tag = 'SET ME'; alert = true }
  else if (s.budget) tag = s.budget.left < 0 ? 'OVER!' : `${Math.round(s.progress * 100)}% LEFT`
  else if (s.jar.kind === 'invest') tag = `${Math.round(s.progress * 100)}% DONE`
  else if (s.jar.kind === 'buffer') { tag = `${Math.round(s.progress * 100)}% FULL`; alert = s.progress < 1 }
  else if (days !== null) { tag = daysLeftLabel(s.overdue ? -1 : days); alert = s.overdue }
  else if (s.jar.kind === 'goal') tag = `${Math.round(s.progress * 100)}%`
  const overdue = s.overdue && s.remaining > 0
  const fill = s.jar.kind === 'free' ? (s.target > 0 ? s.progress : Math.min(1, s.balance.total / 500000 + 0.1)) : s.progress
  return (
    <button className={`slot ${overdue ? 'slot-alert' : ''}`} onClick={onClick}>
      <JarWithIcon fill={fill} color={s.jar.color} icon={s.jar.icon} scale={4} overdue={overdue} />
      <span className="slot-name">{s.jar.name}</span>
      <Money v={s.balance[account]} className="slot-money" />
      {tag && <span className={`tag ${alert ? 'red' : ''}`}>{tag}</span>}
    </button>
  )
}

function DepositDialog({ options, onClose, onConfirm }: { options: JarStatus[]; onClose: () => void; onConfirm: (jarId: string, amount: number) => void }) {
  const [jarId, setJarId] = useState(options[0]?.jar.id ?? '')
  const max = options.find((o) => o.jar.id === jarId)?.balance.cash ?? 0
  const [amount, setAmount] = useState('')
  const value = parseAmount(amount)
  return (
    <Dialog title="DEPOSIT TO CARD" onClose={onClose}>
      <label className="field">From jar
        <select value={jarId} onChange={(e) => setJarId(e.target.value)}>
          {options.map((o) => <option key={o.jar.id} value={o.jar.id}>{o.jar.name} ({(o.balance.cash / 100).toFixed(2)} lei cash)</option>)}
        </select>
      </label>
      <label className="field">Amount (lei)
        <input inputMode="decimal" value={amount} placeholder={(max / 100).toFixed(2)} onChange={(e) => setAmount(e.target.value)} />
      </label>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>BACK</button>
        <button className="btn btn-go" disabled={value <= 0 || value > max} onClick={() => onConfirm(jarId, value)}>DEPOSIT</button>
      </div>
    </Dialog>
  )
}
