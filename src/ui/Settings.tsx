import { useRef } from 'react'
import { actions, exportBackup, initialState, parseBackup } from '../domain/store'
import type { Settings as S, Transaction } from '../domain/types'
import { parseAmount } from '../domain/money'
import { fmtDate, Money, Panel, ScreenTitle, WEEKDAYS_SHORT } from './common'
import { useApp } from './ctx'
import { Icon } from './icons'

const PRESETS = [
  { label: 'DAILY MON–FRI', days: [1, 2, 3, 4, 5] },
  { label: 'WEEKLY (FRI)', days: [5] },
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
      <ScreenTitle icon="gear">OPTIONS</ScreenTitle>

      <Panel title="PLAYER">
        <label className="field">Name<input value={state.settings.playerName} maxLength={14} onChange={(e) => set({ playerName: e.target.value })} /></label>
      </Panel>

      <Panel title="STARTING MONEY">
        <p className="muted">Money you already have that is NOT split into jars. It is never used to cover overspending (it's your emergency cushion), but it counts toward your Savings target.</p>
        <div className="field-row">
          <label className="field grow">On card (lei)
            <input inputMode="decimal" defaultValue={state.settings.startCard ? state.settings.startCard / 100 : ''} placeholder="0"
              onBlur={(e) => set({ startCard: parseAmount(e.target.value) })} />
          </label>
          <label className="field grow">In cash (lei)
            <input inputMode="decimal" defaultValue={state.settings.startCash ? state.settings.startCash / 100 : ''} placeholder="0"
              onBlur={(e) => set({ startCash: parseAmount(e.target.value) })} />
          </label>
        </div>
      </Panel>

      <Panel title="PAYDAYS">
        <p className="muted">The days money usually comes in. Sessions you plan in the calendar take over for the days they cover. Each paycheck puts aside a share based on how many more paychecks arrive before each deadline.</p>
        <div className="days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button key={d} className={`day ${paydays.includes(d) ? 'on' : ''}`} onClick={() => { sound('click'); toggleDay(d) }}>{WEEKDAYS_SHORT[d]}</button>
          ))}
        </div>
        <div className="field-row">
          {PRESETS.map((p) => <button key={p.label} className="btn btn-sm" onClick={() => set({ paydays: p.days })}>{p.label}</button>)}
        </div>
      </Panel>

      <Panel title="CASH">
        <p className="muted">When on, cash you earn skips the split and goes straight to Savings. Bills are paid from your card.</p>
        <button className="btn" onClick={() => set({ cashToSavings: !state.settings.cashToSavings })}>
          {state.settings.cashToSavings ? 'ON: CASH GOES TO SAVINGS' : 'OFF: CASH IS SPLIT LIKE CARD'}
        </button>
      </Panel>

      <Panel title="EURO">
        <label className="field">1 € = ? lei
          <input inputMode="decimal" defaultValue={state.settings.eurRate} onBlur={(e) => { const v = Number(e.target.value.replace(',', '.')); if (v > 0) set({ eurRate: v }) }} />
        </label>
      </Panel>

      <Panel title="SOUND">
        <button className="btn" onClick={() => set({ sound: !state.settings.sound })}>{state.settings.sound ? 'SOUND ON' : 'SOUND OFF'}</button>
      </Panel>

      <Panel title="SAVE / LOAD">
        <p className="muted">Your data lives only on this phone. Save a backup now and then (to Files / iCloud).</p>
        <div className="field-row">
          <button className="btn" onClick={() => exportBackup(state, today)}>SAVE GAME</button>
          <button className="btn" onClick={() => file.current?.click()}>LOAD GAME</button>
        </div>
        <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
          const f = e.target.files?.[0]
          if (!f) return
          try {
            const s = parseBackup(await f.text())
            if (confirm('Replace your current data with this backup?')) replace(s)
          } catch (err) { sound('error'); alert(String(err)) }
          e.target.value = ''
        }} />
      </Panel>

      <Panel title="LOG · LATEST MOVES">
        {state.transactions.length === 0 && <p className="muted">Nothing yet.</p>}
        {state.transactions.slice(-30).reverse().map((t) => <LogRow key={t.id} t={t} onDelete={() => {
          if (confirm('Delete this entry? Balances will be recalculated.')) update((s) => actions.deleteTx(s, t.id))
        }} />)}
      </Panel>

      <Panel title="DANGER ZONE">
        <button className="btn btn-danger" onClick={() => {
          if (confirm('Delete ALL your data? Save a backup first.') && confirm('Are you sure? This can\'t be undone.')) replace(initialState(today))
        }}>NEW GAME</button>
      </Panel>
    </div>
  )
}

function LogRow({ t, onDelete }: { t: Transaction; onDelete: () => void }) {
  const { state } = useApp()
  const name = (id: string) => state.jars.find((j) => j.id === id)?.name ?? '?'
  let label: string
  let v: number
  let icon = 'coin'
  switch (t.type) {
    case 'income':
      label = `Paycheck · ${t.account}`
      if (t.note) label += ` · ${t.note}`
      v = t.amount; icon = 'up'; break
    case 'spend': label = `${name(t.jarId)}${t.note ? ` · ${t.note}` : ''}`; v = -t.amount; icon = 'down'; break
    case 'transfer':
      label = t.sweepFor ? `${name(t.fromJarId)} leftover to ${name(t.toJarId)}`
        : t.cover ? `${name(t.fromJarId)} covered ${name(t.toJarId)} overspend`
          : t.fromJarId === t.toJarId ? `${name(t.fromJarId)} ${t.fromAccount} to ${t.toAccount}`
            : `${name(t.fromJarId)} to ${name(t.toJarId)} (${t.fromAccount})`
      v = t.amount; break
    case 'adjust': label = `Adjust ${name(t.jarId)}`; v = t.amount; break
  }
  return (
    <div className="hist-row">
      <Icon name={icon} size={16} />
      <span className="muted">{fmtDate(t.date)}</span>
      <span className="grow">{label}</span>
      <Money v={v} className={t.type === 'income' ? 'good' : ''} />
      <button className="btn btn-sm btn-ghost" onClick={onDelete} aria-label="Delete">DEL</button>
    </div>
  )
}
