import { useMemo, useState } from 'react'
import { planAllocation, planToAllocations } from '../domain/engine'
import { formatMoney, parseAmount, perLeu, toLei } from '../domain/money'
import { newId } from '../domain/store'
import type { Account, Currency } from '../domain/types'
import { Money, Panel, ScreenTitle, Toggle } from './common'
import { useApp } from './ctx'
import { Coin } from './pixel'

export function InsertCoin({ onDone }: { onDone: (amountLei: number) => void }) {
  const { state, statuses, today, update, sound } = useApp()
  const [raw, setRaw] = useState('')
  const [account, setAccount] = useState<Account>('card')
  const [currency, setCurrency] = useState<Currency>('RON')
  const [date, setDate] = useState(today)
  const [note, setNote] = useState('')

  const original = parseAmount(raw)
  const amount = toLei(original, currency, state.settings)
  const plan = useMemo(() => planAllocation(amount, statuses, state.settings), [amount, statuses, state.settings])
  const jar = (id: string) => state.jars.find((j) => j.id === id)
  const lines = [...plan.lines].filter((l) => l.amount > 0).sort((a, b) => b.amount - a.amount)

  const confirm = () => {
    if (amount <= 0) return
    update((s) => ({
      ...s,
      transactions: [...s.transactions, {
        id: newId(), type: 'income', date, account, amount, note: note || undefined,
        allocations: planToAllocations(plan),
        original: currency === 'EUR' ? { currency, amount: original } : undefined,
      }],
    }))
    sound('jackpot')
    onDone(amount)
  }

  return (
    <div className="screen">
      <ScreenTitle>INSERT COIN</ScreenTitle>

      <Panel className="coin-input">
        <div className="coin-row">
          <Coin scale={4} />
          <input className="big-input" inputMode="decimal" autoFocus placeholder="0" value={raw}
            onChange={(e) => setRaw(e.target.value)} aria-label="Sumă încasată" />
          <span className="unit">{currency === 'EUR' ? '€' : 'LEI'}</span>
        </div>
        {currency === 'EUR' && original > 0 && <p className="muted center">= {formatMoney(amount)} (curs {state.settings.eurRate})</p>}
        <div className="toggles">
          <Toggle value={account} onChange={setAccount} options={[{ v: 'card', label: '💳 CARD' }, { v: 'cash', label: '💵 CASH' }]} />
          <Toggle value={currency} onChange={setCurrency} options={[{ v: 'RON', label: 'LEI' }, { v: 'EUR', label: 'EUR' }]} />
        </div>
        <div className="toggles">
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} aria-label="Data" />
          <input placeholder="notă (opțional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </Panel>

      {amount > 0 && (
        <Panel title="UNDE MERGE FIECARE LEU">
          <div className="leu-strip" aria-hidden>
            {lines.map((l) => <span key={l.jarId} style={{ flexGrow: l.amount, background: jar(l.jarId)?.color }} />)}
          </div>
          {lines.map((l) => {
            const j = jar(l.jarId)
            return (
              <div key={l.jarId} className="alloc-row">
                <span className="swatch" style={{ background: j?.color }} />
                <span className="grow">{j?.emoji} {j?.name}</span>
                <span className="per-leu">{perLeu(l.amount, amount)} bani/leu</span>
                <Money v={l.amount} className="gold" />
              </div>
            )
          })}
          {plan.shortfall > 0 && (
            <p className="warn">⚠ Încasare mai mică decât trebuia: lipsesc {formatMoney(plan.shortfall)}. Am acoperit întâi facturile. Restul se recuperează din următoarele încasări.</p>
          )}
          {plan.surplus > 0 && <p className="good">★ BONUS: {formatMoney(plan.surplus)} merg la Economii!</p>}
        </Panel>
      )}

      <button className="btn btn-go btn-big" disabled={amount <= 0} onClick={confirm}>▶ ÎMPARTE ÎN BORCANE</button>
    </div>
  )
}
