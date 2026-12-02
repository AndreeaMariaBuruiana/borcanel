import { useState } from 'react'
import { planOverspend } from '../domain/engine'
import { parseAmount } from '../domain/money'
import { actions } from '../domain/store'
import type { Account } from '../domain/types'
import { ACCOUNT_OPTIONS, Dialog, Money, Toggle } from './common'
import { useApp } from './ctx'
import { Icon } from './icons'

/**
 * Logare rapidă a unei cheltuieli. Fără `jarId` poți alege borcanul (implicit primul buget, Spending).
 * Dacă depășești bugetul, arată de unde se acoperă diferența înainte să confirmi.
 */
export function SpendDialog({ jarId, title = 'SPEND', onClose }: { jarId?: string; title?: string; onClose: () => void }) {
  const { state, statuses, today, update, sound } = useApp()
  const choices = statuses.filter((s) => s.jar.kind !== 'bill')
  const [selected, setSelected] = useState(jarId ?? choices.find((s) => s.jar.kind === 'budget')?.jar.id ?? choices[0]?.jar.id ?? '')
  const [raw, setRaw] = useState('')
  const [account, setAccount] = useState<Account>('card')
  const [note, setNote] = useState('')
  const amount = parseAmount(raw)
  const s = statuses.find((x) => x.jar.id === selected)
  const plan = planOverspend(selected, account, amount, statuses)
  const jar = (id: string) => state.jars.find((j) => j.id === id)

  const confirm = () => {
    if (amount <= 0 || !selected) return
    update((st) => actions.spendSmart(st, selected, account, amount, today, note || undefined))
    sound(plan.excess > 0 ? 'error' : 'pay')
    onClose()
  }

  return (
    <Dialog title={title} onClose={onClose}>
      <div className="coin-row">
        <Icon name={s?.jar.icon ?? 'down'} size={32} />
        <input className="big-input" inputMode="decimal" autoFocus placeholder="0" value={raw}
          onChange={(e) => setRaw(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && confirm()} aria-label="Amount spent" />
        <span className="unit">LEI</span>
      </div>

      <Toggle value={account} onChange={setAccount} options={ACCOUNT_OPTIONS} />

      {!jarId && choices.length > 1 && (
        <div className="source-pick">
          {choices.map((c) => (
            <button key={c.jar.id} className={selected === c.jar.id ? 'on' : ''} onClick={() => setSelected(c.jar.id)}>
              <Icon name={c.jar.icon} size={20} /> {c.jar.name.toUpperCase()}
            </button>
          ))}
        </div>
      )}

      {s?.budget && (
        <p className="muted">Left to spend: <Money v={Math.max(0, s.budget.left)} className="gold" /></p>
      )}
      {!s?.budget && s && <p className="muted">In the jar ({account}): <Money v={s.balance[account]} /></p>}

      {plan.excess > 0 && (
        <div className="over-box">
          <p className="warn">Over budget by <Money v={plan.excess} />. Taking it from:</p>
          {plan.draws.map((d) => (
            <div key={d.jarId} className="alloc-row">
              <Icon name={jar(d.jarId)?.icon ?? 'jar'} size={18} />
              <span className="grow">{jar(d.jarId)?.name}</span>
              <Money v={-d.amount} />
            </div>
          ))}
          {plan.uncovered > 0 && (
            <p className="warn small"><Money v={plan.uncovered} /> can't be covered from your jars ({account}). Your starting money stays untouched, so {s?.jar.name} goes below zero.</p>
          )}
        </div>
      )}

      <label className="field">Note
        <input value={note} placeholder="optional" onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="dialog-actions">
        <button className="btn btn-ghost" onClick={onClose}>BACK</button>
        <button className="btn btn-danger" disabled={amount <= 0 || !selected} onClick={confirm}>SPEND</button>
      </div>
    </Dialog>
  )
}
