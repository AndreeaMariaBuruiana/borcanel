import { cycleDays, dayNum, daysBetween, nextOccurrence, prevOccurrence, addDays } from './dates'
import type { Allocation, AppState, Bani, ISODate, Jar, Priority, Settings, Transaction } from './types'

// ---------- Solduri ----------

export function jarBalances(txs: Transaction[]): Map<string, Bani> {
  const b = new Map<string, Bani>()
  const add = (id: string, v: Bani) => b.set(id, (b.get(id) ?? 0) + v)
  for (const t of txs) {
    switch (t.type) {
      case 'income':
        t.allocations.forEach((a) => add(a.jarId, a.amount))
        break
      case 'spend':
        add(t.jarId, -t.amount)
        break
      case 'transfer':
        add(t.fromJarId, -t.amount)
        add(t.toJarId, t.amount)
        break
      case 'adjust':
        add(t.jarId, t.amount)
        break
    }
  }
  return b
}

// ---------- Starea unui borcan ----------

export interface JarStatus {
  jar: Jar
  balance: Bani
  /** termenul până la care trebuie strânși banii (null = fără termen) */
  dueDate: ISODate | null
  /** cât mai trebuie strâns pentru termenul curent */
  remaining: Bani
  /** câte încasări mai vin până la termen (inclusiv cea de azi) */
  paychecksLeft: number
  /** cât ar trebui să primească din încasarea de azi */
  ideal: Bani
  overdue: boolean
  done: boolean
}

/** Câte venituri mai prind până la `due` (strict înainte de scadență), minim 1 = cel de azi. */
export function paychecksUntil(today: ISODate, due: ISODate, interval: number): number {
  const days = daysBetween(today, due)
  return Math.max(1, Math.ceil(days / interval))
}

function lastPaidDue(jarId: string, txs: Transaction[]): ISODate | null {
  let best: ISODate | null = null
  for (const t of txs) {
    if (t.type === 'spend' && t.jarId === jarId && t.billDue && (!best || dayNum(t.billDue) > dayNum(best))) best = t.billDue
  }
  return best
}

function fundedSince(jarId: string, since: ISODate, txs: Transaction[]): Bani {
  let sum = 0
  for (const t of txs) {
    if (t.type === 'income' && dayNum(t.date) >= dayNum(since)) {
      for (const a of t.allocations) if (a.jarId === jarId) sum += a.amount
    }
  }
  return sum
}

export function jarStatus(jar: Jar, state: AppState, today: ISODate, balances = jarBalances(state.transactions)): JarStatus {
  const balance = balances.get(jar.id) ?? 0
  const interval = state.settings.payIntervalDays
  const base: JarStatus = { jar, balance, dueDate: null, remaining: 0, paychecksLeft: 0, ideal: 0, overdue: false, done: false }
  if (jar.archived || jar.kind === 'free' || !jar.recurrence) return base

  const finish = (dueDate: ISODate, remaining: Bani): JarStatus => {
    remaining = Math.max(0, remaining)
    const overdue = dayNum(dueDate) < dayNum(today)
    const paychecksLeft = overdue ? 1 : paychecksUntil(today, dueDate, interval)
    return { ...base, dueDate, remaining, paychecksLeft, overdue, ideal: Math.ceil(remaining / paychecksLeft) }
  }

  switch (jar.kind) {
    case 'bill': {
      // Următoarea scadență neachitată. Dacă e în trecut => restanță, cere tot acum.
      const paid = lastPaidDue(jar.id, state.transactions)
      const from = paid ? addDays(paid, 1) : jar.createdAt
      const due = nextOccurrence(jar.recurrence, from)
      if (!due) return { ...base, done: true }
      return finish(due, jar.amount - balance)
    }
    case 'goal': {
      const due = nextOccurrence(jar.recurrence, today)
      if (!due) return { ...base, done: true } // data a trecut
      return finish(due, jar.amount - balance)
    }
    case 'budget': {
      // Perioada curentă: [ultima apariție <= azi, următoarea apariție > azi)
      const start = prevOccurrence(jar.recurrence, today) ?? jar.createdAt
      const end = nextOccurrence(jar.recurrence, addDays(today, 1))
      if (!end) return { ...base, done: true }
      const since = dayNum(jar.createdAt) > dayNum(start) ? jar.createdAt : start
      return finish(end, jar.amount - fundedSince(jar.id, since, state.transactions))
    }
  }
}

export function allStatuses(state: AppState, today: ISODate): JarStatus[] {
  const balances = jarBalances(state.transactions)
  return state.jars.filter((j) => !j.archived).map((j) => jarStatus(j, state, today, balances))
}

// ---------- Împărțirea unei încasări ----------

export interface AllocationLine {
  jarId: string
  ideal: Bani
  amount: Bani
}

export interface AllocationPlan {
  income: Bani
  lines: AllocationLine[]
  /** cât a rămas după ce toate borcanele și-au primit partea (merge în borcanul de surplus) */
  surplus: Bani
  /** cât a lipsit ca să primească toate borcanele partea ideală */
  shortfall: Bani
}

const PRIORITY_ORDER: Priority[] = ['essential', 'important', 'flexible']

/** Împarte `total` proporțional cu `weights`, în întregi, fără să piardă vreun ban (metoda resturilor maxime). */
export function splitProportional(total: Bani, weights: Bani[]): Bani[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (sum === 0 || total <= 0) return weights.map(() => 0)
  const raw = weights.map((w) => (total * w) / sum)
  const out = raw.map(Math.floor)
  let left = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i] as const).sort((a, b) => b[0] - a[0])
  for (const [, i] of order) {
    if (left <= 0) break
    out[i]++
    left--
  }
  return out
}

/**
 * Regula de bază:
 *  1. Fiecare borcan cere „ideal” = cât mai lipsește / câte încasări mai vin până la termen.
 *  2. Dacă venitul ajunge pentru toate cererile, fiecare primește idealul, iar restul e surplus.
 *  3. Dacă nu ajunge (săptămână slabă), se acoperă pe rând nivelurile de prioritate
 *     (esențiale → importante → flexibile); în nivelul unde banii se termină, se împart proporțional.
 *  Săptămânile slabe se recuperează automat: borcanele rămase în urmă cer mai mult data viitoare.
 */
export function planAllocation(income: Bani, statuses: JarStatus[], settings: Settings): AllocationPlan {
  const wanting = statuses.filter((s) => s.ideal > 0)
  const amounts = new Map<string, Bani>()
  let left = income

  for (const p of PRIORITY_ORDER) {
    const tier = wanting.filter((s) => s.jar.priority === p)
    const need = tier.reduce((a, s) => a + s.ideal, 0)
    if (need <= left) {
      tier.forEach((s) => amounts.set(s.jar.id, s.ideal))
      left -= need
    } else {
      const split = splitProportional(left, tier.map((s) => s.ideal))
      tier.forEach((s, i) => amounts.set(s.jar.id, split[i]))
      left = 0
    }
  }

  const lines: AllocationLine[] = wanting.map((s) => ({ jarId: s.jar.id, ideal: s.ideal, amount: amounts.get(s.jar.id) ?? 0 }))
  const totalIdeal = wanting.reduce((a, s) => a + s.ideal, 0)
  const surplus = left
  if (surplus > 0) {
    const existing = lines.find((l) => l.jarId === settings.surplusJarId)
    if (existing) existing.amount += surplus
    else lines.push({ jarId: settings.surplusJarId, ideal: 0, amount: surplus })
  }
  return { income, lines, surplus, shortfall: Math.max(0, totalIdeal - income) }
}

export function planToAllocations(plan: AllocationPlan): Allocation[] {
  return plan.lines.filter((l) => l.amount > 0).map((l) => ({ jarId: l.jarId, amount: l.amount }))
}

// ---------- Privire de ansamblu ----------

/**
 * Cât îți trebuie, în medie, pe încasare ca să acoperi tot ce ai pus (recurente la regim normal + obiective).
 * Ex.: Claude 120 lei/lună cu venit săptămânal ≈ 27,6 lei/săptămână.
 */
export function averageNeedPerPaycheck(statuses: JarStatus[], settings: Settings): Bani {
  let total = 0
  for (const s of statuses) {
    const r = s.jar.recurrence
    if (!r || s.done) continue
    if (s.jar.kind === 'goal') total += s.ideal
    else {
      const len = cycleDays(r)
      total += len ? (s.jar.amount * settings.payIntervalDays) / len : s.ideal
    }
  }
  return Math.round(total)
}
