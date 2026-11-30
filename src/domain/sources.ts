import { addDays, dayNum, nextOccurrence, prevOccurrence } from './dates'
import { jarBalances } from './engine'
import type { Account, Allocation, AppState, Bani, IncomeSource, ISODate, Transaction } from './types'

// ---------- Surse de venit cu împărțire fixă ----------

export interface SourceStatus {
  source: IncomeSource
  /** banii din perioada curentă n-au intrat încă */
  pending: boolean
  /** când sunt așteptați următorii bani (dacă e pending: ziua în care trebuiau să vină) */
  nextArrival: ISODate | null
  lastReceived: { date: ISODate; amount: Bani } | null
}

function receivedSince(sourceId: string, since: ISODate, txs: Transaction[]) {
  return txs.filter((t) => t.type === 'income' && t.sourceId === sourceId && dayNum(t.date) >= dayNum(since))
}

export function sourceStatus(src: IncomeSource, txs: Transaction[], today: ISODate): SourceStatus {
  const all = txs.filter((t) => t.type === 'income' && t.sourceId === src.id)
  const last = all.reduce<Transaction | null>((a, t) => (!a || dayNum(t.date) >= dayNum(a.date) ? t : a), null)
  const lastReceived = last ? { date: last.date, amount: last.amount } : null
  const prev = prevOccurrence(src.recurrence, today)
  const next = nextOccurrence(src.recurrence, addDays(today, 1))
  // dacă sursa a fost creată după ultima apariție, presupunem că banii aceia erau deja gestionați
  const periodCounts = prev !== null && dayNum(prev) >= dayNum(src.createdAt)
  const pending = periodCounts && receivedSince(src.id, addDays(prev!, -3), txs).length === 0
  return { source: src, pending, nextArrival: pending ? prev : next, lastReceived }
}

/** Împarte o sumă primită dintr-o sursă: sumele fixe pe rând, restul la `restJarId` (sau ultimul borcan). */
export function splitSourceIncome(src: IncomeSource, amount: Bani): Allocation[] {
  const out = new Map<string, Bani>()
  let left = amount
  for (const s of src.splits) {
    const take = Math.min(s.amount, left)
    if (take > 0) out.set(s.jarId, (out.get(s.jarId) ?? 0) + take)
    left -= take
  }
  const restJar = src.restJarId ?? src.splits[src.splits.length - 1]?.jarId
  if (left > 0 && restJar) out.set(restJar, (out.get(restJar) ?? 0) + left)
  return [...out.entries()].map(([jarId, a]) => ({ jarId, amount: a }))
}

/**
 * Cât mai vine dintr-o sursă într-un borcan până la `due` (inclusiv), din banii care n-au intrat încă.
 * Ex.: întreținerea e 550, părinții mai trimit 345 înainte de scadență → din încasări se cer doar 205.
 */
export function expectedFromSources(jarId: string, due: ISODate, state: Pick<AppState, 'sources' | 'transactions'>, today: ISODate): Bani {
  let sum = 0
  for (const src of state.sources ?? []) {
    if (src.archived) continue
    const share = src.splits.filter((s) => s.jarId === jarId).reduce((a, s) => a + s.amount, 0)
    if (share === 0) continue
    const st = sourceStatus(src, state.transactions, today)
    if (st.nextArrival && dayNum(st.nextArrival) <= dayNum(due)) sum += share
  }
  return sum
}

// ---------- Restul bugetului → economii ----------

/**
 * Pentru bugetele cu „sweepLeftover”: la începutul unei perioade noi, ce a rămas în borcan
 * din perioadele trecute se mută la economii (câte o mutare pe card și pe cash).
 */
export function pendingSweeps(state: AppState, today: ISODate, newId: () => string): Transaction[] {
  const out: Transaction[] = []
  for (const jar of state.jars) {
    if (jar.archived || jar.kind !== 'budget' || !jar.sweepLeftover || !jar.recurrence) continue
    if (jar.id === state.settings.surplusJarId) continue
    const start = prevOccurrence(jar.recurrence, today)
    if (!start || dayNum(start) <= dayNum(jar.createdAt)) continue
    const already = state.transactions.some((t) => t.type === 'transfer' && t.fromJarId === jar.id && t.sweepFor === start)
    if (already) continue
    const before = jarBalances(state.transactions.filter((t) => dayNum(t.date) < dayNum(start))).get(jar.id)
    if (!before) continue
    for (const acc of ['card', 'cash'] as Account[]) {
      if (before[acc] > 0) {
        out.push({
          id: newId(), type: 'transfer', date: addDays(start, -1), amount: before[acc], sweepFor: start,
          fromJarId: jar.id, fromAccount: acc, toJarId: state.settings.surplusJarId, toAccount: acc,
          note: `${jar.name} leftover`,
        })
      }
    }
  }
  return out
}
