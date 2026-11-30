import { useMemo, useState } from 'react'
import { daysBetween } from '../domain/dates'
import { averageNeedPerPaycheck, monthFlow } from '../domain/engine'
import { formatLei, parseAmount } from '../domain/money'
import { sourceStatus } from '../domain/sources'
import { actions, newId } from '../domain/store'
import type { Allocation, IncomeSource, Recurrence } from '../domain/types'
import { fmtDate, Money, Panel, ScreenTitle, Toggle, WEEKDAYS_LONG, WEEKDAYS_SHORT } from './common'
import { useApp } from './ctx'
import { Icon, ICONS, PICKABLE } from './icons'

/** Toate sursele de bani: încasările tale (împărțite automat) + sursele cu împărțire fixă. */
export function Income() {
  const { state, statuses, today, go } = useApp()
  const flow = useMemo(() => monthFlow(state.transactions, today), [state.transactions, today])
  const need = averageNeedPerPaycheck(statuses, state.settings, state.sources)
  const jarName = (id: string) => state.jars.find((j) => j.id === id)?.name ?? '?'
  const sources = state.sources.filter((s) => !s.archived)

  return (
    <div className="screen">
      <ScreenTitle icon="up">INCOME</ScreenTitle>

      <Panel className="flow">
        <div className="flow-row">
          <div className="flow-cell"><Icon name="up" size={24} /><div><div className="label">IN THIS MONTH</div><Money v={flow.income} className="good" /></div></div>
          <div className="flow-cell"><Icon name="down" size={24} /><div><div className="label">OUT THIS MONTH</div><Money v={flow.outcome} className="warn" /></div></div>
        </div>
      </Panel>

      <Panel title="MY PAYCHECKS" icon="coin">
        <p>
          Paid on <b>{state.settings.paydays.map((d) => WEEKDAYS_SHORT[d]).join(' ')}</b>. Each one gets split automatically: bills first, then budgets, then quests, and the rest goes to Savings.
        </p>
        <p className="muted">You need about <Money v={need} className="gold" /> per paycheck to stay on track.</p>
        {state.settings.cashToSavings && <p className="muted small">Cash you earn goes straight to Savings.</p>}
        <button className="btn btn-go" onClick={() => go({ name: 'coin' })}>+ ADD PAYCHECK</button>
      </Panel>

      {sources.map((src) => {
        const st = sourceStatus(src, state.transactions, today)
        const days = st.nextArrival ? daysBetween(today, st.nextArrival) : null
        return (
          <Panel key={src.id} title={src.name.toUpperCase()} icon={src.icon} className={st.pending ? 'pending' : ''}>
            <div className="row-head">
              <span><Money v={src.amount} className="gold" /> <span className="muted">expected</span></span>
              <span className={st.pending ? 'tag red' : 'tag'}>
                {st.pending ? 'WAITING' : days !== null ? `IN ${days} ${days === 1 ? 'DAY' : 'DAYS'}` : ''}
              </span>
            </div>
            <div className="muted small">
              {st.pending ? `Was due ${fmtDate(st.nextArrival!)}` : st.nextArrival ? `Next: ${fmtDate(st.nextArrival)}` : ''}
              {st.lastReceived && <> · last: {formatLei(st.lastReceived.amount)} on {fmtDate(st.lastReceived.date)}</>}
            </div>
            <div className="splits">
              {src.splits.map((sp, i) => (
                <div key={i} className="alloc-row">
                  <Icon name={state.jars.find((j) => j.id === sp.jarId)?.icon ?? 'jar'} size={18} />
                  <span className="grow">{jarName(sp.jarId)}</span>
                  <Money v={sp.amount} />
                </div>
              ))}
            </div>
            <div className="field-row">
              <button className="btn btn-go" onClick={() => go({ name: 'coin', sourceId: src.id })}>+ MONEY IN</button>
              <button className="btn btn-sm" onClick={() => go({ name: 'source', id: src.id })}>✎ EDIT</button>
            </div>
          </Panel>
        )
      })}

      <button className="btn" onClick={() => go({ name: 'source' })}>+ NEW INCOME SOURCE</button>
      <p className="muted small center">Use a source for money that comes in on its own and always goes to the same places, like an allowance or food money.</p>
    </div>
  )
}

type Freq = 'monthly' | 'weekly'

export function SourceEditor({ id }: { id?: string }) {
  const { state, today, update, back, sound } = useApp()
  const existing = state.sources.find((s) => s.id === id)
  const jars = state.jars.filter((j) => !j.archived)
  const [name, setName] = useState(existing?.name ?? '')
  const [icon, setIcon] = useState(existing?.icon ?? 'heart')
  const [amount, setAmount] = useState(existing ? String(existing.amount / 100) : '')
  const r = existing?.recurrence
  const [freq, setFreq] = useState<Freq>(r?.kind === 'weekly' ? 'weekly' : 'monthly')
  const [dom, setDom] = useState(String(r?.kind === 'monthly' ? r.dayOfMonth : 1))
  const [wd, setWd] = useState(String(r?.kind === 'weekly' ? r.weekday : 5))
  const [splits, setSplits] = useState<{ jarId: string; amount: string }[]>(
    existing?.splits.map((s) => ({ jarId: s.jarId, amount: String(s.amount / 100) })) ?? [{ jarId: jars.find((j) => j.kind !== 'free')?.id ?? '', amount: '' }],
  )
  const [restJarId, setRestJarId] = useState(existing?.restJarId ?? '')

  const total = parseAmount(amount)
  const splitSum = splits.reduce((a, s) => a + parseAmount(s.amount), 0)
  const diff = total - splitSum
  const valid = name.trim() && total > 0 && splits.some((s) => s.jarId && parseAmount(s.amount) > 0)

  const save = () => {
    if (!valid) return
    const recurrence: Recurrence = freq === 'weekly' ? { kind: 'weekly', weekday: Number(wd) } : { kind: 'monthly', dayOfMonth: Math.min(31, Math.max(1, Number(dom) || 1)) }
    const cleaned: Allocation[] = splits.filter((s) => s.jarId && parseAmount(s.amount) > 0).map((s) => ({ jarId: s.jarId, amount: parseAmount(s.amount) }))
    const src: IncomeSource = {
      id: existing?.id ?? newId(), createdAt: existing?.createdAt ?? today,
      name: name.trim(), icon, amount: total, recurrence, splits: cleaned, restJarId: restJarId || undefined,
    }
    update((s) => actions.upsertSource(s, src))
    sound('coin')
    back()
  }

  return (
    <div className="screen">
      <ScreenTitle icon={icon}>{existing ? 'EDIT SOURCE' : 'NEW SOURCE'}</ScreenTitle>
      <Panel>
        <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Parents" /></label>
        <label className="field">Expected amount (lei)<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="2500" /></label>
        <Toggle value={freq} onChange={setFreq} options={[{ v: 'monthly', label: 'MONTHLY' }, { v: 'weekly', label: 'WEEKLY' }]} />
        {freq === 'monthly'
          ? <label className="field">Arrives on day (1–31)<input type="number" min={1} max={31} value={dom} onChange={(e) => setDom(e.target.value)} /></label>
          : <label className="field">Arrives every<select value={wd} onChange={(e) => setWd(e.target.value)}>{WEEKDAYS_LONG.map((d, i) => <option key={i} value={i}>{d}</option>)}</select></label>}
      </Panel>

      <Panel title="SPLIT IT INTO">
        <p className="muted small">Fixed amounts, filled in this order. If less money comes in, the first jars get theirs first.</p>
        {splits.map((sp, i) => (
          <div key={i} className="field-row nowrap">
            <select className="grow" value={sp.jarId} onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, jarId: e.target.value } : x)))}>
              {jars.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
            </select>
            <input className="amount-in" inputMode="decimal" value={sp.amount} placeholder="0" onChange={(e) => setSplits(splits.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
            <button className="btn btn-sm btn-danger" onClick={() => setSplits(splits.filter((_, j) => j !== i))} aria-label="remove">✖</button>
          </div>
        ))}
        <button className="btn btn-sm" onClick={() => setSplits([...splits, { jarId: jars[0]?.id ?? '', amount: diff > 0 ? String(diff / 100) : '' }])}>+ ADD JAR</button>
        <p className={diff === 0 ? 'good small' : 'warn small'}>
          {diff === 0 ? '✔ Splits match the amount.' : diff > 0 ? `${formatLei(diff)} not assigned yet.` : `Splits are ${formatLei(-diff)} more than the amount.`}
        </p>
        <label className="field">If more comes in than expected, the extra goes to
          <select value={restJarId} onChange={(e) => setRestJarId(e.target.value)}>
            <option value="">the last jar in the list</option>
            {jars.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
          </select>
        </label>
      </Panel>

      <Panel title="ICON">
        <div className="icon-grid">
          {PICKABLE.map((k) => (
            <button key={k} className={`icon-pick ${k === icon ? 'on' : ''}`} onClick={() => setIcon(k)} aria-label={ICONS[k].label}><Icon name={k} size={28} /></button>
          ))}
        </div>
      </Panel>

      <button className="btn btn-go btn-big" disabled={!valid} onClick={save}>✔ SAVE</button>
      {existing && (
        <button className="btn btn-ghost" onClick={() => {
          if (confirm(`Archive "${existing.name}"? Past money stays in your history.`)) { update((s) => actions.archiveSource(s, existing.id)); back() }
        }}>✖ ARCHIVE SOURCE</button>
      )}
    </div>
  )
}
