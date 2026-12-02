import { useCallback, useEffect, useState } from 'react'
import { todayISO } from './dates'
import { allStatuses, jarBalances, planOverspend } from './engine'
import type { Account, AppState, Bani, ISODate, Jar, Transaction } from './types'

const KEY = 'borcanel:v2' // cheia rămâne; versiunea e în date

/** Paleta „Sweetie 16” – folosită peste tot ca să arate ca un joc. */
export const PALETTE = {
  ink: '#1a1c2c', plum: '#5d275d', red: '#b13e53', orange: '#ef7d57', gold: '#ffcd75', lime: '#a7f070',
  green: '#38b764', teal: '#257179', navy: '#29366f', blue: '#3b5dc9', sky: '#41a6f6', cyan: '#73eff7',
  white: '#f4f4f4', silver: '#94b0c2', slate: '#566c86', dark: '#333c57',
}
export const JAR_COLORS = [PALETTE.gold, PALETTE.lime, PALETTE.cyan, PALETTE.sky, PALETTE.orange, PALETTE.red, PALETTE.green, PALETTE.silver]

export const newId = () => crypto.randomUUID()

/** Setarea de pornire: încasări din ședințe, Utilities ca rezervă, Investing pe săptămână, Spending. */
export function initialState(today: ISODate): AppState {
  const j = (p: Partial<Jar> & Pick<Jar, 'id' | 'name' | 'kind' | 'icon'>): Jar => ({
    color: PALETTE.gold, currency: 'RON', amount: 0, priority: 'essential', createdAt: today, ...p,
  })
  return {
    version: 5,
    settings: {
      playerName: 'PLAYER 1', paydays: [1, 2, 3, 4, 5], eurRate: 5.09, surplusJarId: 'economii', sound: true, cashToSavings: true,
      startCard: 0, startCash: 0,
    },
    jars: [
      j({ id: 'economii', name: 'Savings', icon: 'trophy', kind: 'free', color: PALETTE.gold, priority: 'flexible' }),
      j({ id: newId(), name: 'Utilities', icon: 'bolt', kind: 'buffer', color: PALETTE.orange, amount: 50000 }),
      j({ id: newId(), name: 'Claude', icon: 'robot', kind: 'bill', color: PALETTE.sky, amount: 12000, recurrence: { kind: 'monthly', dayOfMonth: 1 } }),
      investingJar(today),
      j({ id: newId(), name: 'Spending', icon: 'gamepad', kind: 'budget', color: PALETTE.cyan, amount: 30000, priority: 'important', sweepLeftover: true, recurrence: { kind: 'weekly', weekday: 1 } }),
    ],
    sessions: [],
    transactions: [],
  }
}

function investingJar(today: ISODate): Jar {
  return {
    id: newId(), name: 'Investing', icon: 'star', kind: 'invest', color: PALETTE.lime, currency: 'RON', amount: 0,
    priority: 'important', recurrence: { kind: 'weekly', weekday: 1 }, createdAt: today,
  }
}

/** Ghicește o iconiță după nume (pentru datele vechi cu emoji). */
function guessIcon(name: string, kind: string): string {
  const n = name.toLowerCase()
  const rules: [RegExp, string][] = [
    [/econom|saving/, 'trophy'], [/între|intre|chiri|rent|util/, 'house'], [/claude/, 'robot'], [/digi|tv|net|wifi/, 'tv'],
    [/mânc|manc|food|groc/, 'burger'], [/chelt|spend|fun/, 'gamepad'], [/trip|vacan|zbor|travel/, 'plane'],
  ]
  return rules.find(([r]) => r.test(n))?.[1] ?? (kind === 'goal' ? 'star' : 'jar')
}

/** Forma datelor salvate de versiunile 2–4 (cu surse de venit / bani de la părinți). */
type LegacyJar = Omit<Jar, 'icon' | 'kind'> & { kind: string; icon?: string; emoji?: string; funding?: 'paychecks' | 'own' }
type LegacyTx = Transaction & { sourceId?: string; refill?: boolean }
export interface Legacy {
  version: number
  jars: LegacyJar[]
  sources?: { splits: { jarId: string }[]; archived?: boolean }[]
  sessions?: AppState['sessions']
  transactions: LegacyTx[]
  settings: Omit<AppState['settings'], 'cashToSavings' | 'startCard' | 'startCash'> & Partial<AppState['settings']>
}

/**
 * v2–v4 → v5: dispar sursele de venit (părinți, bani de mâncare). Borcanele alimentate de ele
 * se arhivează, iar ce aveau în ele se mută la economii. Utilities devine o rezervă de 500 lei.
 * Se adaugă borcanul Investing, dacă nu există.
 */
export function migrate(s: Legacy, today: ISODate): AppState | null {
  if (s.version === 5) return s as unknown as AppState
  if (s.version < 2 || s.version > 5) return null
  const surplus = s.settings.surplusJarId
  const parentFed = new Set<string>()
  for (const src of s.sources ?? []) for (const sp of src.splits) parentFed.add(sp.jarId)
  for (const j of s.jars) if (j.kind === 'budget' && j.funding === 'own') parentFed.add(j.id)
  const isUtil = (j: LegacyJar) => !j.archived && /util|între|intre/i.test(j.name)

  const transactions: Transaction[] = s.transactions.map(({ sourceId: _s, refill: _r, ...t }) => t as Transaction)
  const balances = jarBalances(transactions)
  const jars: Jar[] = s.jars.map(({ emoji: _e, funding: _f, ...j }) => {
    const jar = { ...j, icon: j.icon ?? guessIcon(j.name, j.kind) } as Jar
    if (isUtil(j)) return { ...jar, kind: 'buffer', amount: 50000, currency: 'RON', recurrence: undefined, priority: 'essential' }
    if (j.kind === 'budget' && j.recurrence?.kind === 'weekly' && j.sweepLeftover === undefined) jar.sweepLeftover = true
    if (parentFed.has(j.id) && !j.archived && j.id !== surplus) {
      const b = balances.get(j.id)
      for (const acc of ['card', 'cash'] as Account[]) {
        if (b && b[acc] !== 0) {
          transactions.push({
            id: newId(), type: 'transfer', date: today, amount: b[acc], note: `${j.name} closed`,
            fromJarId: j.id, fromAccount: acc, toJarId: surplus, toAccount: acc,
          })
        }
      }
      return { ...jar, archived: true }
    }
    return jar
  })
  if (!jars.some((j) => j.kind === 'invest' && !j.archived)) jars.push(investingJar(today))

  return {
    version: 5,
    settings: { ...s.settings, cashToSavings: s.settings.cashToSavings ?? true, startCard: s.settings.startCard ?? 0, startCash: s.settings.startCash ?? 0 },
    jars,
    sessions: s.sessions ?? [],
    transactions,
  }
}

export function loadState(today: ISODate): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const migrated = migrate(JSON.parse(raw) as Legacy, today)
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
  /**
   * Cheltuială dintr-un borcan. Dacă e un buget și depășești ce mai aveai de cheltuit,
   * diferența se ia din celelalte borcane (vezi `planOverspend`).
   */
  spendSmart: (s: AppState, jarId: string, account: Account, amount: Bani, date: ISODate, note?: string): AppState => {
    const plan = planOverspend(jarId, account, amount, allStatuses(s, date))
    const covers: Transaction[] = plan.draws.map((d) => ({
      id: newId(), type: 'transfer', date, amount: d.amount, cover: true, note: 'over budget',
      fromJarId: d.jarId, fromAccount: account, toJarId: jarId, toAccount: account,
    }))
    return { ...s, transactions: [...s.transactions, { id: newId(), type: 'spend', jarId, account, amount, date, note }, ...covers] }
  },
  addSession: (s: AppState, date: ISODate, amount: Bani, note?: string, account: Account = 'card'): AppState => ({
    ...s, sessions: [...s.sessions, { id: newId(), date, amount, note, ...(account === 'cash' ? { account } : {}) }],
  }),
  deleteSession: (s: AppState, id: string): AppState => ({ ...s, sessions: s.sessions.filter((x) => x.id !== id) }),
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
  const s = Array.isArray(raw?.jars) && Array.isArray(raw?.transactions) ? migrate(raw, todayISO()) : null
  if (!s) throw new Error('Invalid backup file')
  return s
}
