import { addDays, countPaydays, cycleDays, dayNum, nextOccurrence, prevOccurrence } from './dates'
import { jarTargetLei } from './money'
import { expectedFromSources } from './sources'
import type { Account, Allocation, AppState, Bani, IncomeSource, ISODate, Jar, Priority, Settings, Transaction } from './types'

// ---------- Solduri (în lei, pe card / cash) ----------

export interface Balance {
  card: Bani
  cash: Bani
  total: Bani
}

export const emptyBalance = (): Balance => ({ card: 0, cash: 0, total: 0 })

export function jarBalances(txs: Transaction[]): Map<string, Balance> {
  const b = new Map<string, Balance>()
  const add = (id: string, acc: Account, v: Bani) => {
    const cur = b.get(id) ?? emptyBalance()
    cur[acc] += v
    cur.total += v
    b.set(id, cur)
  }
  for (const t of txs) {
    switch (t.type) {
      case 'income':
        t.allocations.forEach((a) => add(a.jarId, t.account, a.amount))
        break
      case 'spend':
        add(t.jarId, t.account, -t.amount)
        break
      case 'transfer':
        add(t.fromJarId, t.fromAccount, -t.amount)
        add(t.toJarId, t.toAccount, t.amount)
        break
      case 'adjust':
        add(t.jarId, t.account, t.amount)
        break
    }
  }
  return b
}

export function accountTotals(balances: Map<string, Balance>): Balance {
  const t = emptyBalance()
  for (const b of balances.values()) {
    t.card += b.card
    t.cash += b.cash
    t.total += b.total
  }
  return t
}

// ---------- Starea unui borcan ----------

export interface JarStatus {
  jar: Jar
  balance: Balance
  /** ținta curentă, în lei (0 = fără țintă) */
  target: Bani
  /** termenul până la care trebuie strânși banii / următorul refill (null = fără termen) */
  dueDate: ISODate | null
  /** cât mai trebuie strâns pentru termenul curent (lei) */
  remaining: Bani
  /** câte încasări mai vin până la termen (inclusiv cea de azi) */
  paychecksLeft: number
  /** cât ar trebui să primească din încasarea de azi */
  ideal: Bani
  /** 0..1 – la facturi/goal-uri cât e de plin; la bugete cât a MAI RĂMAS de cheltuit (bara scade) */
  progress: number
  overdue: boolean
  done: boolean
  /** cât mai vine din surse fixe până la termen (deja scăzut din `remaining`) */
  expected?: Bani
  /** doar la bugete: */
  budget?: {
    periodStart: ISODate
    /** cât ai cheltuit în perioada curentă */
    spent: Bani
    /** cât mai poți cheltui până la perioada / refill-ul următor */
    left: Bani
    /** buget cu venit propriu, încă nealimentat în perioada asta */
    refillPending: boolean
  }
}

/** Încasarea de azi + zilele de încasare dintre mâine și ziua dinaintea scadenței. */
export function paychecksUntil(today: ISODate, due: ISODate, paydays: number[]): number {
  if (dayNum(due) <= dayNum(today)) return 1
  return 1 + countPaydays(addDays(today, 1), due, paydays)
}

function lastPaidDue(jarId: string, txs: Transaction[]): ISODate | null {
  let best: ISODate | null = null
  for (const t of txs) {
    if (t.type === 'spend' && t.jarId === jarId && t.billDue && (!best || dayNum(t.billDue) > dayNum(best))) best = t.billDue
  }
  return best
}

/** Bani intrați în borcan de la `since` încoace (încasări, mutări din alte borcane, corecții pozitive). */
function fundedSince(jarId: string, since: ISODate, txs: Transaction[]): Bani {
  let sum = 0
  for (const t of txs) {
    if (dayNum(t.date) < dayNum(since)) continue
    if (t.type === 'income') for (const a of t.allocations) if (a.jarId === jarId) sum += a.amount
    if (t.type === 'transfer' && t.toJarId === jarId && t.fromJarId !== jarId) sum += t.amount
    if (t.type === 'adjust' && t.jarId === jarId && t.amount > 0) sum += t.amount
  }
  return sum
}

function spentSince(jarId: string, since: ISODate, txs: Transaction[]): Bani {
  let sum = 0
  for (const t of txs) {
    if (dayNum(t.date) < dayNum(since)) continue
    if (t.type === 'spend' && t.jarId === jarId) sum += t.amount
  }
  return sum
}

export function jarStatus(jar: Jar, state: AppState, today: ISODate, balances = jarBalances(state.transactions)): JarStatus {
  const balance = balances.get(jar.id) ?? emptyBalance()
  const target = jarTargetLei(jar, state.settings)
  const base: JarStatus = {
    jar, balance, target, dueDate: null, remaining: 0, paychecksLeft: 0, ideal: 0,
    progress: target > 0 ? clamp01(balance.total / target) : 0, overdue: false, done: false,
  }
  if (jar.archived || jar.kind === 'free') return base

  const finish = (dueDate: ISODate, remaining: Bani, progress = base.progress): JarStatus => {
    remaining = Math.max(0, remaining)
    const overdue = dayNum(dueDate) < dayNum(today)
    const paychecksLeft = overdue ? 1 : paychecksUntil(today, dueDate, state.settings.paydays)
    return { ...base, dueDate, remaining, paychecksLeft, overdue, progress, ideal: Math.ceil(remaining / paychecksLeft) }
  }

  if (jar.kind === 'goal') {
    const remaining = Math.max(0, target - balance.total)
    if (!jar.recurrence) {
      // fără dată țintă: o sumă fixă din fiecare încasare, până se atinge ținta
      return { ...base, remaining, done: target > 0 && remaining === 0, ideal: Math.min(jar.perPaycheck ?? 0, remaining) }
    }
    const due = nextOccurrence(jar.recurrence, today)
    if (!due) return { ...base, done: true }
    return finish(due, remaining)
  }

  if (!jar.recurrence) return base

  if (jar.kind === 'bill') {
    // Următoarea scadență neachitată. Dacă e în trecut => restanță, cere tot acum.
    const paid = lastPaidDue(jar.id, state.transactions)
    const due = nextOccurrence(jar.recurrence, paid ? addDays(paid, 1) : jar.createdAt)
    if (!due) return { ...base, done: true, progress: 1 }
    // banii care mai vin din surse fixe (ex. părinții) până la scadență nu se mai cer din încasări
    const expected = expectedFromSources(jar.id, due, state, today)
    return { ...finish(due, target - balance.total - expected), expected }
  }

  // budget – perioada curentă: [ultima apariție <= azi, următoarea apariție > azi)
  const start = prevOccurrence(jar.recurrence, today) ?? jar.createdAt
  const end = nextOccurrence(jar.recurrence, addDays(today, 1))
  if (!end) return { ...base, done: true }
  const since = dayNum(jar.createdAt) > dayNum(start) ? jar.createdAt : start
  const spent = spentSince(jar.id, since, state.transactions)
  const funded = fundedSince(jar.id, since, state.transactions)

  if (jar.funding === 'own') {
    // venit propriu: borcanul se umple la refill și se golește pe măsură ce cheltui
    const left = balance.total
    return {
      ...base, dueDate: end, progress: target > 0 ? clamp01(left / target) : 0,
      budget: { periodStart: since, spent, left, refillPending: funded === 0 },
    }
  }

  // alimentat din încasări: cerem suma fixă eșalonat, iar bara arată cât mai ai de cheltuit
  const left = target - spent
  return {
    ...finish(end, target - funded, target > 0 ? clamp01(left / target) : 0),
    budget: { periodStart: since, spent, left, refillPending: false },
  }
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x))

export function allStatuses(state: AppState, today: ISODate): JarStatus[] {
  const balances = jarBalances(state.transactions)
  return state.jars.filter((j) => !j.archived).map((j) => jarStatus(j, state, today, balances))
}

/** Cum se împarte soldul unui quest pe părțile lui (proporțional cu ținta fiecărei părți). */
export function partsProgress(jar: Jar, balanceLei: Bani, s: Pick<Settings, 'eurRate'>) {
  const parts = jar.parts ?? []
  const total = parts.reduce((a, p) => a + p.amount, 0)
  const targetLei = jarTargetLei(jar, s)
  return parts.map((p) => {
    const share = total > 0 ? p.amount / total : 0
    const have = Math.round(Math.max(0, balanceLei) * share)
    const need = Math.round(targetLei * share)
    return { part: p, haveLei: Math.min(have, need), needLei: need, progress: need > 0 ? clamp01(have / need) : 0 }
  })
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
  /** ce a rămas după ce toate borcanele și-au primit partea – merge la Economii */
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
 *  1. Fiecare borcan cere „ideal” = cât mai lipsește / câte încasări mai vin până la termen.
 *  2. Dacă venitul ajunge, fiecare primește idealul, iar restul (surplusul) merge la Economii.
 *  3. Dacă nu ajunge, se acoperă pe rând: esențiale → importante → flexibile;
 *     în nivelul unde banii se termină, se împart proporțional.
 *  Ce n-a primit un borcan azi, cere în plus la următoarele încasări.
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

/** Încasările cash merg integral la economii (dacă setarea e activă); restul se împart normal. */
export function planForIncome(income: Bani, account: Account, statuses: JarStatus[], settings: Settings): AllocationPlan {
  if (account === 'cash' && settings.cashToSavings) {
    return { income, lines: income > 0 ? [{ jarId: settings.surplusJarId, ideal: 0, amount: income }] : [], surplus: income, shortfall: 0 }
  }
  return planAllocation(income, statuses, settings)
}

export function planToAllocations(plan: AllocationPlan): Allocation[] {
  return plan.lines.filter((l) => l.amount > 0).map((l) => ({ jarId: l.jarId, amount: l.amount }))
}

// ---------- Privire de ansamblu ----------

/** Câte încasări ai, în medie, pe săptămână. */
const paychecksPerWeek = (s: Settings) => Math.max(1, s.paydays.length)

/**
 * Cât îți trebuie, în medie, pe încasare ca să acoperi tot (recurente la regim normal + quest-uri),
 * după ce scazi ce acoperă sursele fixe (ex. părinții plătesc chiria).
 * Ex.: Claude 120 lei/lună, încasări L–V ≈ 5,52 lei pe zi.
 */
export function averageNeedPerPaycheck(statuses: JarStatus[], settings: Settings, sources: IncomeSource[] = []): Bani {
  let perWeek = 0
  let goals = 0
  for (const s of statuses) {
    const r = s.jar.recurrence
    if (s.done || s.jar.funding === 'own') continue
    if (s.jar.kind === 'goal') { goals += s.ideal; continue }
    const len = r ? cycleDays(r) : null
    if (!len) continue
    let covered = 0
    for (const src of sources) {
      if (src.archived) continue
      const share = src.splits.filter((x) => x.jarId === s.jar.id).reduce((a, x) => a + x.amount, 0)
      const srcLen = cycleDays(src.recurrence)
      if (share && srcLen) covered += (share * 7) / srcLen
    }
    perWeek += Math.max(0, (s.target * 7) / len - covered)
  }
  return Math.round(perWeek / paychecksPerWeek(settings) + goals)
}

/** Facturile cu scadență cea mai apropiată („boss fights”). */
export function upcomingBills(statuses: JarStatus[], n = 3): JarStatus[] {
  return statuses
    .filter((s) => s.jar.kind === 'bill' && s.dueDate && s.target > 0)
    .sort((a, b) => dayNum(a.dueDate!) - dayNum(b.dueDate!))
    .slice(0, n)
}

/** Ce a intrat și ce a ieșit în luna calendaristică curentă. */
export function monthFlow(txs: Transaction[], today: ISODate): { income: Bani; outcome: Bani } {
  const month = today.slice(0, 7)
  let income = 0
  let outcome = 0
  for (const t of txs) {
    if (!t.date.startsWith(month)) continue
    if (t.type === 'income') income += t.amount
    if (t.type === 'spend') outcome += t.amount
  }
  return { income, outcome }
}
