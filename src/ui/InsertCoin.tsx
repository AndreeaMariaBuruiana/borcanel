import { useMemo, useState } from 'react'
import { daysBetween } from '../domain/dates'
import { planForIncome, planToAllocations, type AllocationPlan } from '../domain/engine'
import { formatMoney, parseAmount, perLeu, toLei } from '../domain/money'
import { newId } from '../domain/store'
import type { Account, Bani, Currency, ISODate, Priority } from '../domain/types'
import { ACCOUNT_OPTIONS, Money, Panel, ScreenTitle, Toggle } from './common'
import { useApp } from './ctx'
import { Icon } from './icons'

const TIERS: { p: Priority; title: string; icon: string }[] = [
  { p: 'essential', title: 'BILLS FIRST', icon: 'sword' },
  { p: 'important', title: 'BUDGETS', icon: 'coin' },
  { p: 'flexible', title: 'QUESTS & GOALS', icon: 'flag' },
]

/** Încasare nouă, împărțită automat. Din calendar vine cu suma și data ședinței completate. */
export function InsertCoin({ amount: initialAmount, date: initialDate, note: initialNote, account: initialAccount, onDone }: {
  amount?: Bani; date?: ISODate; note?: string; account?: Account; onDone: (amountLei: number) => void
}) {
  const { state, statuses, today, update, sound } = useApp()
  const [raw, setRaw] = useState(initialAmount ? String(initialAmount / 100) : '')
  const [account, setAccount] = useState<Account>(initialAccount ?? 'card')
  const [currency, setCurrency] = useState<Currency>('RON')
  const [date, setDate] = useState(initialDate ?? today)
  const [note, setNote] = useState(initialNote ?? '')

  const original = parseAmount(raw)
  const amount = toLei(original, currency, state.settings)
  const plan = useMemo<AllocationPlan>(() => planForIncome(amount, account, statuses, state.settings), [amount, account, statuses, state.settings])
  const status = (id: string) => statuses.find((s) => s.jar.id === id)
  const surplusJar = state.jars.find((j) => j.id === state.settings.surplusJarId)
  const cashMode = account === 'cash' && state.settings.cashToSavings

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

  const nonSurplus = plan.lines.filter((l) => l.ideal > 0 && l.jarId !== state.settings.surplusJarId)

  return (
    <div className="screen">
      <ScreenTitle icon="coin">INSERT COIN</ScreenTitle>

      <Panel className="coin-input">
        <div className="coin-row">
          <Icon name="coin" size={36} />
          <input className="big-input" inputMode="decimal" autoFocus placeholder="0" value={raw}
            onChange={(e) => setRaw(e.target.value)} aria-label="Amount received" />
          <span className="unit">{currency === 'EUR' ? '€' : 'LEI'}</span>
        </div>
        {currency === 'EUR' && original > 0 && <p className="muted center">= {formatMoney(amount)} (rate {state.settings.eurRate})</p>}
        <div className="toggles">
          <Toggle value={account} onChange={setAccount} options={ACCOUNT_OPTIONS} />
          <Toggle value={currency} onChange={setCurrency} options={[{ v: 'RON', label: 'LEI' }, { v: 'EUR', label: 'EUR' }]} />
        </div>
        <div className="toggles">
          <input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value || today)} aria-label="Date" />
          <input placeholder="note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
      </Panel>

      {amount > 0 && (
        <Panel title="WHERE EVERY LEU GOES">
          <div className="leu-strip" aria-hidden>
            {plan.lines.filter((l) => l.amount > 0).map((l) => <span key={l.jarId} style={{ flexGrow: l.amount, background: status(l.jarId)?.jar.color ?? surplusJar?.color }} />)}
          </div>

          {cashMode && <p className="good">Cash goes straight to {surplusJar?.name}. Bills are paid from your card money.</p>}

          {TIERS.map((tier) => {
            const lines = nonSurplus.filter((l) => status(l.jarId)?.jar.priority === tier.p)
            if (lines.length === 0) return null
            return (
              <div key={tier.p} className="tier">
                <div className="tier-title"><Icon name={tier.icon} size={14} /> {tier.title}</div>
                {lines.map((l) => {
                  const s = status(l.jarId)!
                  const short = l.amount < l.ideal
                  return (
                    <div key={l.jarId} className={`alloc-row ${l.amount === 0 ? 'skipped' : ''}`}>
                      <Icon name={s.jar.icon} size={22} />
                      <span className="grow">
                        {s.jar.name}
                        <span className="muted small"> · {s.dueDate ? `${daysBetween(today, s.dueDate)}d left` : 'no deadline'}</span>
                      </span>
                      <span className="per-leu">{perLeu(l.amount, amount)}b/leu</span>
                      <span className="alloc-amt">
                        <Money v={l.amount} className={short ? 'warn' : 'gold'} />
                        {short && <span className="muted small">of <Money v={l.ideal} /></span>}
                      </span>
                    </div>
                  )
                })}
              </div>
            )
          })}

          {plan.surplus > 0 && surplusJar && (
            <div className="alloc-row bonus">
              <Icon name={surplusJar.icon} size={22} />
              <span className="grow">{cashMode ? '' : 'BONUS: '}{surplusJar.name}</span>
              <span className="per-leu">{perLeu(plan.surplus, amount)}b/leu</span>
              <Money v={plan.surplus} className="good" />
            </div>
          )}
          {plan.shortfall > 0 && (
            <p className="warn">Short paycheck: {formatMoney(plan.shortfall)} missing. Bills got paid first; the jars that got less will catch up on your next paychecks.</p>
          )}
        </Panel>
      )}

      <button className="btn btn-go btn-big" disabled={amount <= 0} onClick={confirm}>SPLIT INTO JARS</button>
    </div>
  )
}
