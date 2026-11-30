import { useCallback, useEffect, useState } from 'react'
import { splitSourceIncome } from './sources'
import type { Account, AppState, Bani, IncomeSource, ISODate, Jar, Transaction } from './types'

const KEY = 'borcanel:v2' // cheia rămâne; versiunea e în date

/** Paleta „Sweetie 16” – folosită peste tot ca să arate ca un joc. */
export const PALETTE = {
  ink: '#1a1c2c', plum: '#5d275d', red: '#b13e53', orange: '#ef7d57', gold: '#ffcd75', lime: '#a7f070',
  green: '#38b764', teal: '#257179', navy: '#29366f', blue: '#3b5dc9', sky: '#41a6f6', cyan: '#73eff7',
  white: '#f4f4f4', silver: '#94b0c2', slate: '#566c86', dark: '#333c57',
}
export const JAR_COLORS = [PALETTE.gold, PALETTE.lime, PALETTE.cyan, PALETTE.sky, PALETTE.orange, PALETTE.red, PALETTE.green, PALETTE.silver]

export const newId = () => crypto.randomUUID()

/** Setarea de pornire, după situația reală: încasări L–V, bani de la părinți, bani de mâncare, buget săptămânal. */
export function initialState(today: ISODate): AppState {
  const j = (p: Partial<Jar> & Pick<Jar, 'id' | 'name' | 'kind' | 'icon'>): Jar => ({
    color: PALETTE.gold, currency: 'RON', amount: 0, priority: 'essential', createdAt: today, ...p,
  })
  const id = { rent: newId(), ins: newId(), util: newId(), food: newId() }
  return {
    version: 4,
    settings: { playerName: 'PLAYER 1', paydays: [1, 2, 3, 4, 5], eurRate: 5.09, surplusJarId: 'economii', sound: true, cashToSavings: true },
    jars: [
      j({ id: 'economii', name: 'Savings', icon: 'trophy', kind: 'free', color: PALETTE.gold, priority: 'flexible' }),
      j({ id: id.rent, name: 'Rent', icon: 'house', kind: 'bill', color: PALETTE.orange, amount: 187000, recurrence: { kind: 'monthly', dayOfMonth: 5 } }),
      j({ id: id.ins, name: 'Insurance', icon: 'heart', kind: 'bill', color: PALETTE.red, amount: 28500, recurrence: { kind: 'monthly', dayOfMonth: 10 } }),
      j({ id: id.util, name: 'Utilities', icon: 'bolt', kind: 'bill', color: PALETTE.orange, amount: 50000, recurrence: { kind: 'monthly', dayOfMonth: 25 } }),
      j({ id: newId(), name: 'Claude', icon: 'robot', kind: 'bill', color: PALETTE.sky, amount: 12000, recurrence: { kind: 'monthly', dayOfMonth: 1 } }),
      j({ id: newId(), name: 'Digi', icon: 'tv', kind: 'bill', color: PALETTE.sky, recurrence: { kind: 'monthly', dayOfMonth: 15 } }),
      j({ id: id.food, name: 'Food', icon: 'burger', kind: 'budget', funding: 'own', color: PALETTE.lime, amount: 77500, priority: 'important', recurrence: { kind: 'monthly', dayOfMonth: 1 } }),
      j({ id: newId(), name: 'Spending', icon: 'gamepad', kind: 'budget', color: PALETTE.cyan, amount: 30000, priority: 'important', sweepLeftover: true, recurrence: { kind: 'weekly', weekday: 1 } }),
    ],
    sources: [
      {
        id: newId(), name: 'Parents', icon: 'heart', amount: 250000, recurrence: { kind: 'monthly', dayOfMonth: 1 }, createdAt: today,
        splits: [{ jarId: id.rent, amount: 187000 }, { jarId: id.ins, amount: 28500 }, { jarId: id.util, amount: 34500 }],
      },
      { id: newId(), name: 'Food money', icon: 'burger', amount: 77500, recurrence: { kind: 'monthly', dayOfMonth: 1 }, createdAt: today, splits: [{ jarId: id.food, amount: 77500 }] },
    ],
    transactions: [],
  }
}

/** Ghicește o iconiță după nume (pentru datele vechi cu emoji). */
function guessIcon(name: string, kind: Jar['kind']): string {
  const n = name.toLowerCase()
  const rules: [RegExp, string][] = [
    [/econom|saving/, 'trophy'], [/între|intre|chiri|rent|util/, 'house'], [/claude/, 'robot'], [/digi|tv|net|wifi/, 'tv'],
    [/mânc|manc|food|groc/, 'burger'], [/chelt|spend|fun/, 'gamepad'], [/trip|vacan|zbor|travel/, 'plane'],
  ]
  return rules.find(([r]) => r.test(n))?.[1] ?? (kind === 'goal' ? 'star' : 'jar')
}

type LegacyJar = Jar & { emoji?: string }
type Legacy = Omit<AppState, 'version' | 'jars' | 'sources' | 'settings'> & {
  version: number; jars: LegacyJar[]; sources?: AppState['sources']; settings: Omit<AppState['settings'], 'cashToSavings'> & { cashToSavings?: boolean }
}

function migrate(s: Legacy): AppState | null {
  if (s.version === 4) return s as AppState
  if (s.version === 2) {
    s = { ...s, version: 3, jars: s.jars.map(({ emoji: _e, ...j }) => ({ ...j, icon: j.icon ?? guessIcon(j.name, j.kind) })) }
  }
  if (s.version === 3) {
    // bugetele cu venit propriu devin surse de venit; reîncărcările vechi sunt legate de sursa nouă
    const sources: AppState['sources'] = []
    const sourceFor = new Map<string, string>()
    for (const jar of s.jars) {
      if (jar.kind === 'budget' && jar.funding === 'own' && jar.recurrence && !jar.archived) {
        const id = newId()
        sourceFor.set(jar.id, id)
        sources.push({
          id, name: `${jar.name} money`, icon: jar.icon, amount: jar.amount, recurrence: jar.recurrence,
          createdAt: jar.createdAt, splits: [{ jarId: jar.id, amount: jar.amount }],
        })
      }
    }
    return {
      ...s, version: 4, sources,
      settings: { ...s.settings, cashToSavings: s.settings.cashToSavings ?? true },
      // bugetul săptămânal din încasări: restul de la final de săptămână merge la economii
      jars: s.jars.map((j) => (j.kind === 'budget' && j.funding !== 'own' && j.recurrence?.kind === 'weekly' && j.sweepLeftover === undefined ? { ...j, sweepLeftover: true } : j)),
      transactions: s.transactions.map((t) => {
        if (t.type !== 'income' || !t.refill) return t
        const src = sourceFor.get(t.allocations[0]?.jarId)
        return src ? { ...t, sourceId: src } : t
      }),
    }
  }
  return null
}

export function loadState(today: ISODate): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const migrated = migrate(JSON.parse(raw) as Legacy)
      if (migrated) return migrated
    }
  } catch {
    /* stocare indisponibilă – pornim de la zero */
  }
  return initialState(today)
}

export function useAppState(today: ISODate) {
  const [state, setState] = useState<AppState>(() => loadState(today))
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      /* exportul rămâne backup-ul sigur */
    }
  }, [state])
  const update = useCallback((fn: (s: AppState) => AppState) => setState(fn), [])
  return [state, update, setState] as const
}

// ---------- Acțiuni (funcții pure) ----------

const withTx = (s: AppState, t: Transaction): AppState => ({ ...s, transactions: [...s.transactions, t] })

export const actions = {
  spend: (s: AppState, jarId: string, account: Account, amount: Bani, date: ISODate, note?: string, billDue?: ISODate) =>
    withTx(s, { id: newId(), type: 'spend', jarId, account, amount, date, note, billDue }),
  transfer: (s: AppState, from: { jarId: string; account: Account }, to: { jarId: string; account: Account }, amount: Bani, date: ISODate) =>
    withTx(s, { id: newId(), type: 'transfer', date, amount, fromJarId: from.jarId, fromAccount: from.account, toJarId: to.jarId, toAccount: to.account }),
  adjust: (s: AppState, jarId: string, account: Account, amount: Bani, date: ISODate, note?: string) =>
    withTx(s, { id: newId(), type: 'adjust', jarId, account, amount, date, note }),
  upsertJar: (s: AppState, jar: Jar): AppState => ({
    ...s,
    jars: s.jars.some((j) => j.id === jar.id) ? s.jars.map((j) => (j.id === jar.id ? jar : j)) : [...s.jars, jar],
  }),
  archiveJar: (s: AppState, id: string): AppState => ({ ...s, jars: s.jars.map((j) => (j.id === id ? { ...j, archived: true } : j)) }),
  deleteTx: (s: AppState, id: string): AppState => ({ ...s, transactions: s.transactions.filter((t) => t.id !== id) }),
  /** bani dintr-o sursă fixă (părinți, bani de mâncare), împărțiți după regula ei */
  sourceIncome: (s: AppState, src: IncomeSource, account: Account, amount: Bani, date: ISODate, note?: string) =>
    withTx(s, { id: newId(), type: 'income', sourceId: src.id, account, amount, date, note, allocations: splitSourceIncome(src, amount) }),
  upsertSource: (s: AppState, src: IncomeSource): AppState => ({
    ...s,
    sources: s.sources.some((x) => x.id === src.id) ? s.sources.map((x) => (x.id === src.id ? src : x)) : [...s.sources, src],
  }),
  archiveSource: (s: AppState, id: string): AppState => ({ ...s, sources: s.sources.map((x) => (x.id === id ? { ...x, archived: true } : x)) }),
}

// ---------- Backup ----------

export async function exportBackup(s: AppState, today: ISODate) {
  const name = `borcanel-${today}.json`
  const blob = new Blob([JSON.stringify(s, null, 2)], { type: 'application/json' })
  const file = new File([blob], name, { type: 'application/json' })
  // pe iPhone: deschide meniul de Share (Salvează în Fișiere / iCloud)
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return
    } catch {
      /* anulat – cădem pe download */
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
}

export function parseBackup(text: string): AppState {
  const raw = JSON.parse(text) as Legacy
  const s = Array.isArray(raw?.jars) && Array.isArray(raw?.transactions) ? migrate(raw) : null
  if (!s) throw new Error('Invalid backup file')
  return s
}
