import { useState } from 'react'
import { formatMoney, parseAmount } from '../domain/money'
import { actions, JAR_COLORS, newId } from '../domain/store'
import type { Currency, Funding, Jar, JarKind, JarPart, Priority, Recurrence } from '../domain/types'
import { Panel, ScreenTitle, Toggle, WEEKDAYS_LONG } from './common'
import { useApp } from './ctx'
import { Icon, ICONS, JarWithIcon, PICKABLE } from './icons'

type Freq = 'monthly' | 'weekly' | 'yearly'
const str = (b?: number) => (b ? String(b / 100) : '')
const DEFAULT_ICON: Record<JarKind, string> = { bill: 'house', budget: 'burger', goal: 'plane', free: 'trophy' }

export function JarEditor({ id, kind: initialKind }: { id?: string; kind?: 'bill' | 'budget' | 'goal' }) {
  const { state, today, update, back, go, sound } = useApp()
  const existing = state.jars.find((j) => j.id === id)
  const isFree = existing?.kind === 'free'

  const [name, setName] = useState(existing?.name ?? '')
  const [kind, setKind] = useState<JarKind>(existing?.kind ?? initialKind ?? 'bill')
  const [icon, setIcon] = useState(existing?.icon ?? DEFAULT_ICON[initialKind ?? 'bill'])
  const [color, setColor] = useState(existing?.color ?? JAR_COLORS[state.jars.length % JAR_COLORS.length])
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'RON')
  const [amount, setAmount] = useState(str(existing?.amount))
  const [funding, setFunding] = useState<Funding>(existing?.funding ?? 'paychecks')
  const [sweep, setSweep] = useState(existing?.sweepLeftover ?? (initialKind === 'budget'))
  const [parts, setParts] = useState<{ id: string; name: string; amount: string }[]>(
    existing?.parts?.map((p) => ({ id: p.id, name: p.name, amount: str(p.amount) })) ?? [],
  )
  const r = existing?.recurrence
  const [hasDate, setHasDate] = useState<'date' | 'none'>(existing?.kind === 'goal' && !r ? 'none' : 'date')
  const [perPaycheck, setPerPaycheck] = useState(str(existing?.perPaycheck))
  const [freq, setFreq] = useState<Freq>(r && r.kind !== 'once' ? r.kind : kind === 'budget' ? 'weekly' : 'monthly')
  const [dom, setDom] = useState(String(r?.kind === 'monthly' ? r.dayOfMonth : 1))
  const [wd, setWd] = useState(String(r?.kind === 'weekly' ? r.weekday : 1))
  const [date, setDate] = useState(
    r?.kind === 'once' ? r.date : r?.kind === 'yearly' ? `${new Date().getFullYear()}-${String(r.month).padStart(2, '0')}-${String(r.day).padStart(2, '0')}` : '',
  )
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? (kind === 'goal' ? 'flexible' : kind === 'budget' ? 'important' : 'essential'))

  const isGoal = kind === 'goal'
  const useParts = isGoal && parts.length > 0
  const total = useParts ? parts.reduce((a, p) => a + parseAmount(p.amount), 0) : parseAmount(amount)
  const goalDated = isGoal && hasDate === 'date'
  const needsDate = goalDated || (!isGoal && !isFree && freq === 'yearly')
  const valid = name.trim() && (isFree || total > 0) && (!needsDate || date) && (!isGoal || goalDated || parseAmount(perPaycheck) > 0)

  const changeKind = (k: JarKind) => {
    setKind(k)
    setPriority(k === 'goal' ? 'flexible' : k === 'budget' ? 'important' : 'essential')
    if (!existing) setIcon(DEFAULT_ICON[k])
    if (k === 'budget') setFreq('weekly')
  }

  const save = () => {
    if (!valid) return
    let recurrence: Recurrence | undefined
    if (isFree) recurrence = undefined
    else if (isGoal) recurrence = goalDated ? { kind: 'once', date } : undefined
    else if (freq === 'weekly') recurrence = { kind: 'weekly', weekday: Number(wd) }
    else if (freq === 'yearly') recurrence = { kind: 'yearly', month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) }
    else recurrence = { kind: 'monthly', dayOfMonth: Math.min(31, Math.max(1, Number(dom) || 1)) }
    const jarParts: JarPart[] | undefined = useParts
      ? parts.filter((p) => p.name.trim() && parseAmount(p.amount) > 0).map((p) => ({ id: p.id, name: p.name.trim(), amount: parseAmount(p.amount) }))
      : undefined
    const jar: Jar = {
      id: existing?.id ?? newId(), createdAt: existing?.createdAt ?? today, archived: existing?.archived,
      name: name.trim(), icon, color, kind, currency: isGoal ? currency : 'RON',
      amount: total, parts: jarParts, recurrence, priority,
      funding: kind === 'budget' ? funding : undefined,
      perPaycheck: isGoal && !goalDated ? parseAmount(perPaycheck) : undefined,
      sweepLeftover: kind === 'budget' ? sweep : undefined,
    }
    update((s) => {
      let next = actions.upsertJar(s, jar)
      // un buget cu venit propriu are nevoie de o sursă care să-l alimenteze
      if (jar.kind === 'budget' && jar.funding === 'own' && jar.recurrence && !s.sources.some((x) => !x.archived && x.splits.some((sp) => sp.jarId === jar.id))) {
        next = actions.upsertSource(next, {
          id: newId(), name: `${jar.name} money`, icon: jar.icon, amount: jar.amount, recurrence: jar.recurrence,
          createdAt: today, splits: [{ jarId: jar.id, amount: jar.amount }],
        })
      }
      return next
    })
    sound('coin')
    if (existing) back()
    else go({ name: 'jar', id: jar.id })
  }

  const amountLabel = isFree ? 'Target (optional, lei)'
    : kind === 'budget' ? (funding === 'own' ? 'Amount that comes in (lei)' : 'Budget per period (lei)')
      : isGoal ? `Target amount (${currency === 'EUR' ? '€' : 'lei'})` : 'Amount (lei)'

  return (
    <div className="screen">
      <ScreenTitle>{existing ? 'EDIT JAR' : isGoal ? 'NEW QUEST' : 'NEW JAR'}</ScreenTitle>

      <Panel className="editor-preview">
        <JarWithIcon fill={0.6} color={color} icon={icon} scale={6} />
        <div className="colors">
          {JAR_COLORS.map((c) => (
            <button key={c} className={`color ${c === color ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`color ${c}`} />
          ))}
        </div>
      </Panel>

      <Panel title="ICON">
        <div className="icon-grid">
          {PICKABLE.map((k) => (
            <button key={k} className={`icon-pick ${k === icon ? 'on' : ''}`} onClick={() => { sound('click'); setIcon(k) }} aria-label={ICONS[k].label} title={ICONS[k].label}>
              <Icon name={k} size={28} />
            </button>
          ))}
        </div>
      </Panel>

      <Panel>
        {!existing && (
          <Toggle value={kind} onChange={changeKind}
            options={[{ v: 'bill', label: 'BILL' }, { v: 'budget', label: 'BUDGET' }, { v: 'goal', label: 'QUEST' }]} />
        )}
        <p className="muted">
          {kind === 'bill' && 'Saved up before the due date, then you pay it in one go (Claude, Digi, utilities). Amount changes every month? Use a slightly high estimate: whatever is left after paying counts toward next month.'}
          {kind === 'budget' && 'A set amount you spend from over a period. The bar starts full and drains as you spend.'}
          {isGoal && 'A trip or something you want. Set a target amount, and a target date if you have one.'}
          {isFree && 'Everything left over after your jars get their share goes here.'}
        </p>

        <label className="field">Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder={isGoal ? 'Vienna trip' : 'Claude'} /></label>

        {kind === 'budget' && (
          <div className="field">Where does the money come from?
            <Toggle value={funding} onChange={setFunding} options={[{ v: 'paychecks', label: 'MY PAYCHECKS' }, { v: 'own', label: 'OWN INCOME' }]} />
            <span className="muted small">
              {funding === 'own'
                ? 'e.g. food money you get once a month on a set day. Tap "money in" when it arrives, then watch it drain.'
                : 'Set aside bit by bit from every paycheck. You see how much is left to spend this period.'}
            </span>
          </div>
        )}

        {kind === 'budget' && (
          <div className="field">At the end of each period, what's left…
            <Toggle value={sweep ? 'yes' : 'no'} onChange={(v) => setSweep(v === 'yes')} options={[{ v: 'yes', label: '→ SAVINGS' }, { v: 'no', label: 'STAYS HERE' }]} />
          </div>
        )}

        {isGoal && <Toggle value={currency} onChange={setCurrency} options={[{ v: 'RON', label: 'LEI' }, { v: 'EUR', label: 'EUR €' }]} />}

        {!useParts && (
          <label className="field">{amountLabel}
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </label>
        )}

        {isGoal && (
          <div className="parts-editor">
            <div className="label">BREAKDOWN {useParts && <>· TOTAL {formatMoney(total, currency)}</>}</div>
            {parts.map((p, i) => (
              <div key={p.id} className="field-row">
                <input className="grow" value={p.name} placeholder="Hotel" onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input className="amount-in" inputMode="decimal" value={p.amount} placeholder="0" onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                <button className="btn btn-sm btn-danger" onClick={() => setParts(parts.filter((_, j) => j !== i))} aria-label="remove">✖</button>
              </div>
            ))}
            <button className="btn btn-sm" onClick={() => setParts([...parts, { id: newId(), name: parts.length === 0 ? 'Hotel' : '', amount: parts.length === 0 ? amount : '' }])}>+ ADD PART</button>
          </div>
        )}

        {isGoal && (
          <>
            <Toggle value={hasDate} onChange={setHasDate} options={[{ v: 'date', label: 'BY A DATE' }, { v: 'none', label: 'NO DEADLINE' }]} />
            {goalDated
              ? <label className="field">Target date<input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} /></label>
              : <label className="field">Put aside from every paycheck (lei)
                  <input inputMode="decimal" value={perPaycheck} onChange={(e) => setPerPaycheck(e.target.value)} placeholder="e.g. 20" />
                </label>}
          </>
        )}

        {!isGoal && !isFree && (
          <>
            <Toggle value={freq} onChange={setFreq} options={[{ v: 'weekly', label: 'WEEKLY' }, { v: 'monthly', label: 'MONTHLY' }, { v: 'yearly', label: 'YEARLY' }]} />
            {freq === 'monthly' && (
              <label className="field">
                {kind === 'bill' ? 'Due on day' : funding === 'own' ? 'Money comes in on day' : 'Period starts on day'} (1–31)
                <input type="number" min={1} max={31} value={dom} onChange={(e) => setDom(e.target.value)} />
              </label>
            )}
            {freq === 'weekly' && (
              <label className="field">{kind === 'bill' ? 'Due every' : funding === 'own' ? 'Money comes in every' : 'Week starts on'}
                <select value={wd} onChange={(e) => setWd(e.target.value)}>
                  {WEEKDAYS_LONG.map((d, i) => <option key={i} value={i}>{d}</option>)}
                </select>
              </label>
            )}
            {freq === 'yearly' && <label className="field">Date<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>}
          </>
        )}

        {!isFree && !(kind === 'budget' && funding === 'own') && (
          <div className="field">Priority (matters on short paychecks)
            <Toggle value={priority} onChange={setPriority} options={[{ v: 'essential', label: 'MUST PAY' }, { v: 'important', label: 'IMPORTANT' }, { v: 'flexible', label: 'FLEXIBLE' }]} />
          </div>
        )}
      </Panel>

      <button className="btn btn-go btn-big" disabled={!valid} onClick={save}>✔ SAVE</button>
    </div>
  )
}
