import { useCallback, useEffect, useState } from 'react'
import type { Account, AppState, Bani, ISODate, Jar, Transaction } from './types'

const KEY = 'borcanel:v2'

/** Paleta „Sweetie 16” – folosită peste tot ca să arate ca un joc. */
export const PALETTE = {
  ink: '#1a1c2c', plum: '#5d275d', red: '#b13e53', orange: '#ef7d57', gold: '#ffcd75', lime: '#a7f070',
  green: '#38b764', teal: '#257179', navy: '#29366f', blue: '#3b5dc9', sky: '#41a6f6', cyan: '#73eff7',
  white: '#f4f4f4', silver: '#94b0c2', slate: '#566c86', dark: '#333c57',
}
export const JAR_COLORS = [PALETTE.gold, PALETTE.lime, PALETTE.cyan, PALETTE.sky, PALETTE.orange, PALETTE.red, PALETTE.green, PALETTE.silver]

export const newId = () => crypto.randomUUID()

export function initialState(today: ISODate): AppState {
  const j = (p: Partial<Jar> & Pick<Jar, 'id' | 'name' | 'kind'>): Jar => ({
    emoji: '', color: PALETTE.gold, currency: 'RON', amount: 0, priority: 'essential', createdAt: today, ...p,
  })
  return {
    version: 2,
    settings: { playerName: 'PLAYER 1', paydays: [1, 2, 3, 4, 5], eurRate: 5.09, surplusJarId: 'economii', sound: true },
    jars: [
      j({ id: 'economii', name: 'Economii', emoji: '🏆', kind: 'free', color: PALETTE.gold, priority: 'flexible' }),
      j({ id: newId(), name: 'Întreținere', emoji: '🏠', kind: 'bill', color: PALETTE.orange, recurrence: { kind: 'monthly', dayOfMonth: 25 } }),
      j({ id: newId(), name: 'Claude', emoji: '🤖', kind: 'bill', color: PALETTE.orange, amount: 12000, recurrence: { kind: 'monthly', dayOfMonth: 1 } }),
      j({ id: newId(), name: 'Digi', emoji: '📡', kind: 'bill', color: PALETTE.sky, recurrence: { kind: 'monthly', dayOfMonth: 15 } }),
      j({ id: newId(), name: 'Mâncare', emoji: '🍜', kind: 'budget', color: PALETTE.lime, recurrence: { kind: 'weekly', weekday: 1 } }),
      j({ id: newId(), name: 'Cheltuieli', emoji: '🎮', kind: 'budget', color: PALETTE.cyan, priority: 'important', recurrence: { kind: 'weekly', weekday: 1 } }),
    ],
    transactions: [],
  }
}

export function loadState(today: ISODate): AppState {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as AppState
      if (parsed.version === 2) return parsed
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
  const s = JSON.parse(text) as AppState
  if (s.version !== 2 || !Array.isArray(s.jars) || !Array.isArray(s.transactions)) throw new Error('Fișier de backup invalid')
  return s
}
