import { useCallback, useEffect, useMemo, useState } from 'react'
import { todayISO } from './domain/dates'
import { allStatuses, pendingSweeps, startTotal } from './domain/engine'
import { formatLei } from './domain/money'
import { newId, useAppState } from './domain/store'
import { AppCtx, type Ctx, type Route } from './ui/ctx'
import { Home } from './ui/Home'
import { InsertCoin } from './ui/InsertCoin'
import { Inventory } from './ui/Inventory'
import { JarDetail } from './ui/JarDetail'
import { JarEditor } from './ui/JarEditor'
import { Plan } from './ui/Plan'
import { Icon } from './ui/icons'
import { Quests } from './ui/Quests'
import { Settings } from './ui/Settings'
import { play } from './ui/sound'
import './App.css'

/** 1 nivel = 500 lei în Savings. */
const LEVEL_SIZE = 50000

export default function App() {
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    // dacă aplicația rămâne deschisă peste noapte
    const id = setInterval(() => setToday(todayISO()), 60_000)
    return () => clearInterval(id)
  }, [])

  const [state, update, replace] = useAppState(today)
  const statuses = useMemo(() => allStatuses(state, today), [state, today])
  // ?r=coin deschide direct un ecran (util pentru un Shortcut pe iPhone)
  const [stack, setStack] = useState<Route[]>(() => {
    const r = new URLSearchParams(location.search).get('r')
    return r && ['card', 'cash', 'quests', 'coin', 'plan', 'settings'].includes(r) ? [{ name: 'home' }, { name: r } as Route] : [{ name: 'home' }]
  })
  const route = stack[stack.length - 1]
  const [rain, setRain] = useState<number | null>(null)
  const [celebrate, setCelebrate] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  // La începutul unei săptămâni/luni noi: restul din bugetele marcate merge la borcanele cu prioritate, apoi la economii.
  useEffect(() => {
    const sweeps = pendingSweeps(state, today, newId)
    if (sweeps.length === 0) return
    update((s) => ({ ...s, transactions: [...s.transactions, ...pendingSweeps(s, today, newId)] }))
    const total = sweeps.reduce((a, t) => a + t.amount, 0)
    const names = [...new Set(sweeps.map((t) => (t.type === 'transfer' ? state.jars.find((j) => j.id === t.toJarId)?.name : '') ?? ''))].filter(Boolean)
    setToast(`BONUS STAGE! ${formatLei(total)} left over, sent to ${names.join(', ')}`)
    play(state.settings.sound, 'jackpot')
  }, [state, today, update])
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => setToast(null), 4500)
    return () => clearTimeout(id)
  }, [toast])

  const go = useCallback((r: Route) => {
    setStack((s) => (['home', 'card', 'cash', 'quests', 'plan', 'settings'].includes(r.name) ? [{ name: 'home' }, r] : [...s, r]))
    window.scrollTo(0, 0)
  }, [])
  const back = useCallback(() => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), [])
  const sound = useCallback((n: Parameters<Ctx['sound']>[0]) => play(state.settings.sound, n), [state.settings.sound])

  const ctx: Ctx = { state, update, replace, today, statuses, go, back, sound }

  const savings = (statuses.find((s) => s.jar.id === state.settings.surplusJarId)?.balance.total ?? 0) + startTotal(state.settings)
  const level = Math.max(1, Math.floor(savings / LEVEL_SIZE) + 1)
  const xp = Math.max(0, (savings % LEVEL_SIZE) / LEVEL_SIZE)

  const finishIncome = (amount: number) => {
    setRain(amount)
    setCelebrate(true)
    setStack([{ name: 'home' }])
    window.scrollTo(0, 0)
    setTimeout(() => setRain(null), 1800)
    setTimeout(() => setCelebrate(false), 4000)
  }

  return (
    <AppCtx.Provider value={ctx}>
      <div className="crt">
        <header className="hud">
          <button className="hud-player" onClick={() => go({ name: 'settings' })}>
            <span className="hud-name">{state.settings.playerName}</span>
            <span className="hud-lvl">LVL {level}</span>
          </button>
          <div className="hud-xp" title={`${Math.round(xp * 100)}% to level ${level + 1}`}>
            <span style={{ width: `${xp * 100}%` }} />
          </div>
          <div className="hud-coins"><Icon name="coin" size={18} /> {formatLei(savings)}</div>
        </header>

        <main>
          {route.name === 'home' && <Home celebrate={celebrate} />}
          {route.name === 'card' && <Inventory account="card" />}
          {route.name === 'cash' && <Inventory account="cash" />}
          {route.name === 'quests' && <Quests />}
          {route.name === 'jar' && <JarDetail key={route.id} id={route.id} />}
          {route.name === 'edit' && <JarEditor key={route.id ?? 'new'} id={route.id} kind={route.kind} />}
          {route.name === 'coin' && <InsertCoin key={`${route.date ?? ''}${route.amount ?? ''}${route.account ?? ''}`} amount={route.amount} date={route.date} note={route.note} account={route.account} onDone={finishIncome} />}
          {route.name === 'plan' && <Plan />}
          {route.name === 'settings' && <Settings />}
        </main>

        <nav className="dock">
          {([
            ['home', 'house', 'HOME'],
            ['card', 'card', 'CARD'],
            ['coin', 'coin', 'COIN'],
            ['plan', 'calendar', 'PLAN'],
            ['settings', 'gear', 'OPTIONS'],
          ] as const).map(([name, icon, label]) => (
            <button key={name} className={`${route.name === name ? 'on' : ''} ${name === 'coin' ? 'dock-coin' : ''}`}
              onClick={() => { sound(name === 'coin' ? 'coin' : 'click'); go({ name } as Route) }}>
              <span className="dock-icon"><Icon name={icon} size={name === 'coin' ? 30 : 26} /></span>
              <span className="dock-label">{label}</span>
            </button>
          ))}
        </nav>

        {toast && <div className="toast" role="status" onClick={() => setToast(null)}>{toast}</div>}

        {rain !== null && (
          <div className="coin-rain" aria-live="polite">
            {Array.from({ length: 24 }, (_, i) => (
              <span key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 8) * 0.09}s` }}><Icon name="coin" size={28} /></span>
            ))}
            <div className="rain-amount">+{formatLei(rain)}</div>
          </div>
        )}
      </div>
    </AppCtx.Provider>
  )
}
