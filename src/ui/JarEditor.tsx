import { useState } from 'react'
import { formatMoney, parseAmount } from '../domain/money'
import { actions, JAR_COLORS, newId } from '../domain/store'
import type { Currency, Jar, JarKind, JarPart, Priority, Recurrence } from '../domain/types'
import { Panel, ScreenTitle, Toggle, WEEKDAYS_LONG } from './common'
import { useApp } from './ctx'
import { JarSprite } from './pixel'

type Freq = 'monthly' | 'weekly' | 'yearly'
const str = (b: number) => (b ? String(b / 100) : '')

export function JarEditor({ id, kind: initialKind }: { id?: string; kind?: 'bill' | 'budget' | 'goal' }) {
  const { state, today, update, back, go, sound } = useApp()
  const existing = state.jars.find((j) => j.id === id)

  const [name, setName] = useState(existing?.name ?? '')
  const [emoji, setEmoji] = useState(existing?.emoji ?? '')
  const [color, setColor] = useState(existing?.color ?? JAR_COLORS[state.jars.length % JAR_COLORS.length])
  const [kind, setKind] = useState<Exclude<JarKind, 'free'>>((existing?.kind as Exclude<JarKind, 'free'>) ?? initialKind ?? 'bill')
  const [currency, setCurrency] = useState<Currency>(existing?.currency ?? 'RON')
  const [amount, setAmount] = useState(str(existing?.amount ?? 0))
  const [parts, setParts] = useState<{ id: string; name: string; amount: string }[]>(
    existing?.parts?.map((p) => ({ id: p.id, name: p.name, amount: str(p.amount) })) ?? [],
  )
  const r = existing?.recurrence
  const [freq, setFreq] = useState<Freq>(r && r.kind !== 'once' ? r.kind : kind === 'budget' ? 'weekly' : 'monthly')
  const [dom, setDom] = useState(String(r?.kind === 'monthly' ? r.dayOfMonth : 1))
  const [wd, setWd] = useState(String(r?.kind === 'weekly' ? r.weekday : 1))
  const [date, setDate] = useState(
    r?.kind === 'once' ? r.date : r?.kind === 'yearly' ? `${new Date().getFullYear()}-${String(r.month).padStart(2, '0')}-${String(r.day).padStart(2, '0')}` : '',
  )
  const [priority, setPriority] = useState<Priority>(existing?.priority ?? (kind === 'goal' ? 'flexible' : 'essential'))

  const useParts = kind === 'goal' && parts.length > 0
  const total = useParts ? parts.reduce((a, p) => a + parseAmount(p.amount), 0) : parseAmount(amount)
  const needsDate = kind === 'goal' || freq === 'yearly'
  const valid = name.trim() && total > 0 && (!needsDate || date)

  const save = () => {
    if (!valid) return
    let recurrence: Recurrence
    if (kind === 'goal') recurrence = { kind: 'once', date }
    else if (freq === 'weekly') recurrence = { kind: 'weekly', weekday: Number(wd) }
    else if (freq === 'yearly') recurrence = { kind: 'yearly', month: Number(date.slice(5, 7)), day: Number(date.slice(8, 10)) }
    else recurrence = { kind: 'monthly', dayOfMonth: Math.min(31, Math.max(1, Number(dom) || 1)) }
    const jarParts: JarPart[] | undefined = useParts
      ? parts.filter((p) => p.name.trim() && parseAmount(p.amount) > 0).map((p) => ({ id: p.id, name: p.name.trim(), amount: parseAmount(p.amount) }))
      : undefined
    const jar: Jar = {
      id: existing?.id ?? newId(), createdAt: existing?.createdAt ?? today,
      name: name.trim(), emoji, color, kind, currency: kind === 'goal' ? currency : 'RON',
      amount: total, parts: jarParts, recurrence, priority,
    }
    update((s) => actions.upsertJar(s, jar))
    sound('coin')
    if (existing) back()
    else go({ name: 'jar', id: jar.id })
  }

  return (
    <div className="screen">
      <ScreenTitle>{existing ? 'EDITEAZĂ' : kind === 'goal' ? 'QUEST NOU' : 'BORCAN NOU'}</ScreenTitle>

      <Panel className="editor-preview">
        <JarSprite fill={0.6} color={color} scale={6} />
        <div className="colors">
          {JAR_COLORS.map((c) => (
            <button key={c} className={`color ${c === color ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={`culoare ${c}`} />
          ))}
        </div>
      </Panel>

      <Panel>
        {!existing && (
          <Toggle value={kind} onChange={(k) => { setKind(k); setPriority(k === 'goal' ? 'flexible' : k === 'budget' ? 'important' : 'essential'); if (k === 'budget') setFreq('weekly') }}
            options={[{ v: 'bill', label: 'FACTURĂ' }, { v: 'budget', label: 'BUGET' }, { v: 'goal', label: 'QUEST' }]} />
        )}
        <p className="muted">
          {kind === 'bill' && 'Strâng suma până la scadență, apoi o plătești (Claude, Digi, întreținere).'}
          {kind === 'budget' && 'Sumă fixă de cheltuit pe perioadă (mâncare, cheltuieli). Ce rămâne se reportează.'}
          {kind === 'goal' && 'Un trip sau o achiziție: strângi suma până la o dată. Poți să o defalci pe părți.'}
        </p>
        <div className="field-row">
          <label className="field emoji-field">Icon<input value={emoji} maxLength={4} onChange={(e) => setEmoji(e.target.value)} placeholder="🫙" /></label>
          <label className="field grow">Nume<input value={name} onChange={(e) => setName(e.target.value)} placeholder={kind === 'goal' ? 'Trip Viena' : 'Claude'} /></label>
        </div>

        {kind === 'goal' && (
          <Toggle value={currency} onChange={setCurrency} options={[{ v: 'RON', label: 'LEI' }, { v: 'EUR', label: 'EUR €' }]} />
        )}

        {!useParts && (
          <label className="field">
            {kind === 'budget' ? 'Sumă fixă pe perioadă' : kind === 'goal' ? 'Suma totală' : 'Sumă'} ({currency === 'EUR' && kind === 'goal' ? '€' : 'lei'})
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
          </label>
        )}

        {kind === 'goal' && (
          <div className="parts-editor">
            <div className="label">DEFALCARE {useParts && <>· TOTAL {formatMoney(total, currency)}</>}</div>
            {parts.map((p, i) => (
              <div key={p.id} className="field-row">
                <input className="grow" value={p.name} placeholder="Cazare" onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input className="amount-in" inputMode="decimal" value={p.amount} placeholder="0" onChange={(e) => setParts(parts.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                <button className="btn btn-sm btn-danger" onClick={() => setParts(parts.filter((_, j) => j !== i))} aria-label="șterge">✖</button>
              </div>
            ))}
            <button className="btn btn-sm" onClick={() => setParts([...parts, { id: newId(), name: parts.length === 0 ? 'Cazare' : '', amount: parts.length === 0 ? amount : '' }])}>+ PARTE</button>
          </div>
        )}

        {kind === 'goal' ? (
          <label className="field">Până pe<input type="date" value={date} min={today} onChange={(e) => setDate(e.target.value)} /></label>
        ) : (
          <>
            <Toggle value={freq} onChange={setFreq} options={[{ v: 'weekly', label: 'SĂPT.' }, { v: 'monthly', label: 'LUNAR' }, { v: 'yearly', label: 'ANUAL' }]} />
            {freq === 'monthly' && (
              <label className="field">{kind === 'budget' ? 'Perioada începe pe' : 'Scadența pe'} (ziua lunii)
                <input type="number" min={1} max={31} value={dom} onChange={(e) => setDom(e.target.value)} />
              </label>
            )}
            {freq === 'weekly' && (
              <label className="field">{kind === 'budget' ? 'Săptămâna începe' : 'Scadența'}
                <select value={wd} onChange={(e) => setWd(e.target.value)}>
                  {WEEKDAYS_LONG.map((d, i) => <option key={i} value={i}>{d}</option>)}
                </select>
              </label>
            )}
            {freq === 'yearly' && <label className="field">Data<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>}
          </>
        )}

        <div className="field">Prioritate (contează în săptămânile slabe)
          <Toggle value={priority} onChange={setPriority} options={[{ v: 'essential', label: 'ESENȚIAL' }, { v: 'important', label: 'IMPORTANT' }, { v: 'flexible', label: 'FLEXIBIL' }]} />
        </div>
      </Panel>

      <button className="btn btn-go btn-big" disabled={!valid} onClick={save}>✔ SALVEAZĂ</button>
    </div>
  )
}
