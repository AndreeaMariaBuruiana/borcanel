import { useRef } from 'react'
import { exportBackup, initialState, parseBackup, actions } from '../domain/store'
import type { Settings as S, Transaction } from '../domain/types'
import { fmtDate, Money, Panel, ScreenTitle, WEEKDAYS_SHORT } from './common'
import { useApp } from './ctx'

const PRESETS = [
  { label: 'ZILNIC L–V', days: [1, 2, 3, 4, 5] },
  { label: 'SĂPT. (VINERI)', days: [5] },
]

export function Settings() {
  const { state, update, replace, today, sound } = useApp()
  const file = useRef<HTMLInputElement>(null)
  const set = (patch: Partial<S>) => update((s) => ({ ...s, settings: { ...s.settings, ...patch } }))
  const { paydays } = state.settings
  const toggleDay = (d: number) => {
    const next = paydays.includes(d) ? paydays.filter((x) => x !== d) : [...paydays, d].sort()
    if (next.length) set({ paydays: next })
  }

  return (
    <div className="screen">
      <ScreenTitle>OPȚIUNI</ScreenTitle>

      <Panel title="JUCĂTOR">
        <label className="field">Nume<input value={state.settings.playerName} maxLength={14} onChange={(e) => set({ playerName: e.target.value })} /></label>
      </Panel>

      <Panel title="CÂND ÎNCASEZI">
        <p className="muted">Zilele în care intră bani. Calculez cât pune fiecare încasare deoparte în funcție de câte mai vin până la scadență.</p>
        <div className="days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button key={d} className={`day ${paydays.includes(d) ? 'on' : ''}`} onClick={() => { sound('click'); toggleDay(d) }}>{WEEKDAYS_SHORT[d]}</button>
          ))}
        </div>
        <div className="field-row">
          {PRESETS.map((p) => <button key={p.label} className="btn btn-sm" onClick={() => set({ paydays: p.days })}>{p.label}</button>)}
        </div>
      </Panel>

      <Panel title="EURO">
        <label className="field">1 € = ? lei
          <input inputMode="decimal" defaultValue={state.settings.eurRate} onBlur={(e) => { const v = Number(e.target.value.replace(',', '.')); if (v > 0) set({ eurRate: v }) }} />
        </label>
      </Panel>

      <Panel title="SUNET">
        <button className="btn" onClick={() => set({ sound: !state.settings.sound })}>{state.settings.sound ? '🔊 ON' : '🔇 OFF'}</button>
      </Panel>

      <Panel title="SAVE / LOAD">
        <p className="muted">Datele stau doar pe telefonul tău. Fă un backup din când în când (Salvează în Fișiere / iCloud).</p>
        <div className="field-row">
          <button className="btn" onClick={() => exportBackup(state, today)}>💾 SAVE</button>
          <button className="btn" onClick={() => file.current?.click()}>📂 LOAD</button>
        </div>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          try {
            const s = parseBackup(await f.text())
            if (confirm('Înlocuiești datele actuale cu backup-ul?')) replace(s)
          } catch (err) { sound('error'); alert(String(err)) }
          e.target.value = ''
        }} />
      </Panel>

      <Panel title="LOG · ULTIMELE MIȘCĂRI">
        {state.transactions.length === 0 && <p className="muted">Nimic încă.</p>}
        {state.transactions.slice(-30).reverse().map((t) => <LogRow key={t.id} t={t} onDelete={() => {
          if (confirm('Ștergi tranzacția? Soldurile se recalculează.')) update((s) => actions.deleteTx(s, t.id))
        }} />)}
      </Panel>

      <Panel title="DANGER ZONE">
        <button className="btn btn-danger" onClick={() => {
          if (confirm('Ștergi TOATE datele? Fă întâi un SAVE.') && confirm('Sigur? Nu se poate anula.')) replace(initialState(today))
        }}>✖ NEW GAME</button>
      </Panel>
    </div>
  )
}

function LogRow({ t, onDelete }: { t: Transaction; onDelete: () => void }) {
  const { state } = useApp()
  const name = (id: string) => state.jars.find((j) => j.id === id)?.name ?? '?'
  let label: string
  let v: number
  switch (t.type) {
    case 'income': label = `▲ Încasare ${t.account}${t.note ? ` · ${t.note}` : ''}`; v = t.amount; break
    case 'spend': label = `▼ ${name(t.jarId)}${t.note ? ` · ${t.note}` : ''}`; v = -t.amount; break
    case 'transfer': label = `⇄ ${name(t.fromJarId)} ${t.fromAccount} → ${name(t.toJarId)} ${t.toAccount}`; v = t.amount; break
    case 'adjust': label = `± ${name(t.jarId)}`; v = t.amount; break
  }
  return (
    <div className="hist-row">
      <span className="muted">{fmtDate(t.date)}</span>
      <span className="grow">{label}</span>
      <Money v={v} className={t.type === 'income' ? 'good' : ''} />
      <button className="btn btn-sm btn-ghost" onClick={onDelete} aria-label="Șterge">✖</button>
    </div>
  )
}
