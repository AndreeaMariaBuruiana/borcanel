// UI TEMPORAR – doar ca să testăm logica. Designul real vine după ce discutăm.
import { useMemo, useState } from 'react'
import { allStatuses, averageNeedPerPaycheck, planAllocation, planToAllocations } from './domain/engine'
import { formatLei, lei, perLeu } from './domain/money'
import { exportJSON, importJSON, newId, useAppState } from './domain/store'
import { todayISO } from './domain/dates'
import type { Jar, JarKind, Priority, Recurrence } from './domain/types'
import './App.css'

export default function App() {
  const today = todayISO()
  const [state, update, replace] = useAppState(today)
  const statuses = useMemo(() => allStatuses(state, today), [state, today])
  const [income, setIncome] = useState('')
  const incomeBani = lei(Number(income.replace(',', '.')) || 0)
  const plan = useMemo(() => planAllocation(incomeBani, statuses, state.settings), [incomeBani, statuses, state.settings])
  const jarById = (id: string) => state.jars.find((j) => j.id === id)

  const confirmIncome = () => {
    if (incomeBani <= 0) return
    update((s) => ({ ...s, transactions: [...s.transactions, { id: newId(), type: 'income', date: today, amount: incomeBani, allocations: planToAllocations(plan) }] }))
    setIncome('')
  }

  const pay = (jarId: string, amount: number, billDue?: string) =>
    update((s) => ({ ...s, transactions: [...s.transactions, { id: newId(), type: 'spend', date: today, jarId, amount, billDue }] }))

  return (
    <main>
      <h1>🫙 Borcănel</h1>
      <p className="muted">Ca să acoperi tot, ai nevoie în medie de <b>{formatLei(averageNeedPerPaycheck(statuses, state.settings))}</b> / încasare.</p>

      <section>
        <h2>A intrat un venit</h2>
        <input inputMode="decimal" placeholder="Sumă (lei)" value={income} onChange={(e) => setIncome(e.target.value)} />
        {incomeBani > 0 && (
          <>
            <ul>
              {plan.lines.map((l) => (
                <li key={l.jarId}>
                  {jarById(l.jarId)?.emoji} {jarById(l.jarId)?.name}: <b>{formatLei(l.amount)}</b>
                  <span className="muted"> · {perLeu(l.amount, incomeBani)} bani din fiecare leu</span>
                  {l.amount < l.ideal && <span className="warn"> (ideal {formatLei(l.ideal)})</span>}
                </li>
              ))}
            </ul>
            {plan.shortfall > 0 && <p className="warn">Săptămână mai slabă: lipsesc {formatLei(plan.shortfall)}. Se recuperează din următoarele încasări.</p>}
            <button onClick={confirmIncome}>Împarte în borcane</button>
          </>
        )}
      </section>

      <section>
        <h2>Borcane</h2>
        {statuses.map((s) => (
          <div key={s.jar.id} className="jar">
            <div>
              {s.jar.emoji} <b>{s.jar.name}</b> — {formatLei(s.balance)}
              {s.jar.kind !== 'free' && <span className="muted"> / {formatLei(s.jar.amount)}</span>}
            </div>
            {s.dueDate && (
              <div className="muted">
                {s.overdue ? '⚠️ restant' : `până pe ${s.dueDate}`} · mai trebuie {formatLei(s.remaining)} · {formatLei(s.ideal)}/încasare ({s.paychecksLeft} încasări)
              </div>
            )}
            {s.jar.kind === 'bill' && s.dueDate && <button onClick={() => pay(s.jar.id, s.jar.amount, s.dueDate!)}>Am plătit</button>}
            {(s.jar.kind === 'budget' || s.jar.kind === 'free' || s.jar.kind === 'goal') && (
              <button onClick={() => { const v = prompt('Cât ai cheltuit (lei)?'); if (v) pay(s.jar.id, lei(Number(v.replace(',', '.')))) }}>Cheltuială</button>
            )}
            {s.jar.kind !== 'free' && (
              <button className="ghost" onClick={() => confirm(`Ștergi „${s.jar.name}”?`) && update((st) => ({ ...st, jars: st.jars.map((j) => (j.id === s.jar.id ? { ...j, archived: true } : j)) }))}>Arhivează</button>
            )}
          </div>
        ))}
      </section>

      <AddJar today={today} onAdd={(j) => update((s) => ({ ...s, jars: [...s.jars, j] }))} />

      <section>
        <h2>Backup</h2>
        <button onClick={() => navigator.clipboard.writeText(exportJSON(state)).then(() => alert('Copiat în clipboard'))}>Exportă (copiază)</button>
        <button onClick={() => { const t = prompt('Lipește backup-ul'); if (t) try { replace(importJSON(t)) } catch (e) { alert(String(e)) } }}>Importă</button>
      </section>
    </main>
  )
}

function AddJar({ today, onAdd }: { today: string; onAdd: (j: Jar) => void }) {
  const [name, setName] = useState('')
  const [emoji, setEmoji] = useState('🫙')
  const [kind, setKind] = useState<JarKind>('bill')
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState('1')
  const [freq, setFreq] = useState<'monthly' | 'weekly' | 'yearly'>('monthly')
  const [date, setDate] = useState('')
  const [priority, setPriority] = useState<Priority>('essential')

  const submit = () => {
    const amt = lei(Number(amount.replace(',', '.')))
    if (!name || !amt) return
    let recurrence: Recurrence
    if (kind === 'goal') {
      if (!date) return
      recurrence = { kind: 'once', date }
    } else if (freq === 'weekly') recurrence = { kind: 'weekly', weekday: Number(day) % 7 }
    else if (freq === 'yearly') {
      if (!date) return
      recurrence = { kind: 'yearly', month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) }
    } else recurrence = { kind: 'monthly', dayOfMonth: Number(day) }
    onAdd({ id: newId(), name, emoji, kind, amount: amt, recurrence, priority, createdAt: today })
    setName('')
    setAmount('')
  }

  return (
    <section>
      <h2>Borcan nou</h2>
      <input style={{ width: '3em' }} value={emoji} onChange={(e) => setEmoji(e.target.value)} />
      <input placeholder="Nume (ex. Claude)" value={name} onChange={(e) => setName(e.target.value)} />
      <select value={kind} onChange={(e) => { const k = e.target.value as JarKind; setKind(k); setPriority(k === 'goal' ? 'flexible' : 'essential') }}>
        <option value="bill">Factură / abonament</option>
        <option value="budget">Buget de cheltuit</option>
        <option value="goal">Obiectiv / trip</option>
      </select>
      <input inputMode="decimal" placeholder="Sumă (lei)" value={amount} onChange={(e) => setAmount(e.target.value)} />
      {kind === 'goal' ? (
        <label>până pe <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
      ) : (
        <>
          <select value={freq} onChange={(e) => setFreq(e.target.value as typeof freq)}>
            <option value="monthly">lunar</option>
            <option value="weekly">săptămânal</option>
            <option value="yearly">anual</option>
          </select>
          {freq === 'monthly' && <label>în ziua <input type="number" min={1} max={31} value={day} onChange={(e) => setDay(e.target.value)} /></label>}
          {freq === 'weekly' && (
            <select value={day} onChange={(e) => setDay(e.target.value)}>
              {['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'].map((d, i) => <option key={i} value={i}>{d}</option>)}
            </select>
          )}
          {freq === 'yearly' && <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />}
        </>
      )}
      <select value={priority} onChange={(e) => setPriority(e.target.value as Priority)}>
        <option value="essential">Esențial</option>
        <option value="important">Important</option>
        <option value="flexible">Flexibil</option>
      </select>
      <button onClick={submit}>Adaugă</button>
    </section>
  )
}
