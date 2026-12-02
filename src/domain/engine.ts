import { addDays, countPaydays, cycleDays, dayNum, fromDayNum, nextOccurrence, prevOccurrence } from './dates'
import { jarTargetLei } from './money'
import type { Account, Allocation, AppState, Bani, ISODate, Jar, Priority, Session, Settings, Transaction } from './types'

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

/** Total pe card / cash. Cu `settings`, include și banii de start (care nu stau în niciun borcan). */
export function accountTotals(balances: Map<string, Balance>, settings?: Pick<Settings, 'startCard' | 'startCash'>): Balance {
  const t = emptyBalance()
  for (const b of balances.values()) {
    t.card += b.card
    t.cash += b.cash
    t.total += b.total
  }
  if (settings) {
    t.card += settings.startCard ?? 0
    t.cash += settings.startCash ?? 0
    t.total += (settings.startCard ?? 0) + (settings.startCash ?? 0)
  }
  return t
}

export const startTotal = (s: Pick<Settings, 'startCard' | 'startCash'>) => (s.startCard ?? 0) + (s.startCash ?? 0)

// ---------- Câte încasări mai vin ----------

/**
 * Câte zile cu încasări cad în [from, to). Dacă ai ședințe planificate în calendar, până la ultima
 * ședință planificată contează doar zilele cu ședințe; după ea, zilele de încasare din setări.
 */
export function incomeDaysBetween(from: ISODate, to: ISODate, paydays: number[], sessions: Session[] = []): number {
  const planned = sessions.filter((s) => s.amount > 0)
  if (planned.length === 0) return countPaydays(from, to, paydays)
  const horizon = Math.max(...planned.map((s) => dayNum(s.date)))
  const dates = new Set(planned.map((s) => s.date))
  let n = 0
  const lim = Math.min(dayNum(to), horizon + 1)
  for (let d = dayNum(from); d < lim; d++) if (dates.has(fromDayNum(d))) n++
  const after = Math.max(dayNum(from), horizon + 1)
  if (after < dayNum(to)) n += countPaydays(fromDayNum(after), to, paydays)
  return n
}

/** Încasarea de azi + zilele de încasare dintre mâine și ziua dinaintea scadenței. */
export function paychecksUntil(today: ISODate, due: ISODate, paydays: number[], sessions: Session[] = []): number {
  if (dayNum(due) <= dayNum(today)) return 1
  return 1 + incomeDaysBetween(addDays(today, 1), due, paydays, sessions)
}

// ---------- Starea unui borcan ----------

export interface JarStatus {
  jar: Jar
  balance: Balance
  /** ținta curentă, în lei (0 = fără țintă) */
  target: Bani
  /** termenul până la care trebuie strânși banii / sfârșitul perioadei (null = fără termen) */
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
  /** doar la Savings: banii de start, socotiți la țintă */
  start?: Bani
  /** doar la bugete: */
  budget?: {
    periodStart: ISODate
    /** cât ai cheltuit în perioada curentă */
    spent: Bani
    /** cât mai poți cheltui până la perioada următoare */
    left: Bani
  }
  /** doar la invest: cât a intrat în perioada curentă */
  period?: { start: ISODate; funded: Bani }
}

function lastPaidDue(jarId: string, txs: Transaction[]): ISODate | null {
  let best: ISODate | null = null
  for (const t of txs) {
    if (t.type === 'spend' && t.jarId === jarId && t.billDue && (!best || dayNum(t.billDue) > dayNum(best))) best = t.billDue
  }
  return best
}

/** Bani intrați în borcan de la `since` încoace (încasări, mutări, corecții pozitive) – fără acoperiri de depășire. */
function fundedSince(jarId: string, since: ISODate, txs: Transaction[]): Bani {
  let sum = 0
  for (const t of txs) {
    if (dayNum(t.date) < dayNum(since)) continue
    if (t.type === 'income') for (const a of t.allocations) if (a.jarId === jarId) sum += a.amount
    if (t.type === 'transfer' && t.toJarId === jarId && t.fromJarId !== jarId && !t.cover) sum += t.amount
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
  const isSurplus = jar.id === state.settings.surplusJarId
  const start = isSurplus ? startTotal(state.settings) : 0
  const base: JarStatus = {
    jar, balance, target, dueDate: null, remaining: 0, paychecksLeft: 0, ideal: 0,
    progress: target > 0 ? clamp01((balance.total + start) / target) : 0, overdue: false, done: false,
    ...(isSurplus ? { start } : {}),
  }
  if (jar.archived || jar.kind === 'free') return base

  const finish = (dueDate: ISODate, remaining: Bani, progress = base.progress): JarStatus => {
    remaining = Math.max(0, remaining)
    const overdue = dayNum(dueDate) < dayNum(today)
    // ședințele din calendar sunt doar estimări: împărțirea reală se bazează pe zilele de încasare din setări
    const paychecksLeft = overdue ? 1 : paychecksUntil(today, dueDate, state.settings.paydays)
    return { ...base, dueDate, remaining, paychecksLeft, overdue, progress, ideal: Math.ceil(remaining / paychecksLeft) }
  }

  if (jar.kind === 'buffer') {
    // rezervă: se reumple cât mai repede până la nivelul ei
    const remaining = Math.max(0, target - balance.total)
    return { ...base, remaining, ideal: remaining, paychecksLeft: 1, done: target > 0 && remaining === 0 }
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
    return finish(due, target - balance.total)
  }

  // budget / invest – perioada curentă: [ultima apariție <= azi, următoarea apariție > azi)
  const periodStart = prevOccurrence(jar.recurrence, today) ?? jar.createdAt
  const end = nextOccurrence(jar.recurrence, addDays(today, 1))
  if (!end) return { ...base, done: true }
  const since = dayNum(jar.createdAt) > dayNum(periodStart) ? jar.createdAt : periodStart
  const funded = fundedSince(jar.id, since, state.transactions)

  if (jar.kind === 'invest') {
    const st = finish(end, target - funded, target > 0 ? clamp01(funded / target) : 0)
    return { ...st, done: target > 0 && funded >= target, period: { start: since, funded } }
  }

  // budget alimentat din încasări: cerem suma fixă eșalonat, iar bara arată cât mai ai de cheltuit
  const spent = spentSince(jar.id, since, state.transactions)
  const left = target - spent
  return {
    ...finish(end, target - funded, target > 0 ? clamp01(left / target) : 0),
    budget: { periodStart: since, spent, left },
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

interface Want { jarId: string; priority: Priority; want: Bani }

/**
 * Umple cererile pe niveluri de prioritate: esențiale → importante → flexibile.
 * În nivelul unde banii se termină, se împart proporțional cu cererea.
 */
function fillByPriority(amount: Bani, wants: Want[]): { amounts: Map<string, Bani>; left: Bani } {
  const amounts = new Map<string, Bani>()
  let left = amount
  for (const p of PRIORITY_ORDER) {
    const tier = wants.filter((w) => w.priority === p && w.want > 0)
    const need = tier.reduce((a, w) => a + w.want, 0)
    if (need <= left) {
      tier.forEach((w) => amounts.set(w.jarId, w.want))
      left -= need
    } else {
      const split = splitProportional(left, tier.map((w) => w.want))
      tier.forEach((w, i) => amounts.set(w.jarId, split[i]))
      left = 0
    }
  }
  return { amounts, left }
}

/**
 *  1. Fiecare borcan cere „ideal” = cât mai lipsește / câte încasări mai vin până la termen.
 *  2. Dacă venitul ajunge, fiecare primește idealul, iar restul (surplusul) merge la Economii.
 *  3. Dacă nu ajunge, se acoperă pe rând: esențiale → importante → flexibile.
 *  Ce n-a primit un borcan azi, cere în plus la următoarele încasări.
 */
export function planAllocation(income: Bani, statuses: JarStatus[], settings: Settings): AllocationPlan {
  const wanting = statuses.filter((s) => s.ideal > 0)
  const { amounts, left } = fillByPriority(income, wanting.map((s) => ({ jarId: s.jar.id, priority: s.jar.priority, want: s.ideal })))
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

// ---------- Depășirea bugetului ----------

export interface OverspendPlan {
  /** cât depășește bugetul rămas */
  excess: Bani
  /** de unde se iau banii, pe contul cheltuielii */
  draws: Allocation[]
  /** ce n-a putut fi acoperit (borcanul de buget intră pe minus) */
  uncovered: Bani
}

/**
 * Când o cheltuială depășește ce mai ai de cheltuit dintr-un buget, diferența se ia de pe același cont
 * (card sau cash) din celelalte borcane. Banii de start nu se ating niciodată.
 *  1. întâi din Savings, invest, quest-uri, alte bugete – proporțional cu cât are fiecare;
 *  2. apoi din rezerve (buffer);
 *  3. la final din facturi, începând cu cea cu scadența cea mai îndepărtată (cele apropiate sunt protejate).
 */
export function planOverspend(jarId: string, account: Account, amount: Bani, statuses: JarStatus[]): OverspendPlan {
  const me = statuses.find((s) => s.jar.id === jarId)
  if (!me?.budget) return { excess: 0, draws: [], uncovered: 0 }
  const excess = Math.max(0, amount - Math.max(0, me.budget.left))
  if (excess === 0) return { excess: 0, draws: [], uncovered: 0 }

  const others = statuses.filter((s) => s.jar.id !== jarId && s.balance[account] > 0)
  const draws = new Map<string, Bani>()
  let left = excess

  const soft = others.filter((s) => s.jar.kind !== 'bill' && s.jar.kind !== 'buffer')
  const softTotal = soft.reduce((a, s) => a + s.balance[account], 0)
  const fromSoft = Math.min(left, softTotal)
  splitProportional(fromSoft, soft.map((s) => s.balance[account])).forEach((v, i) => v > 0 && draws.set(soft[i].jar.id, v))
  left -= fromSoft

  const far = (s: JarStatus) => (s.dueDate ? dayNum(s.dueDate) : Number.MAX_SAFE_INTEGER)
  const hard = [
    ...others.filter((s) => s.jar.kind === 'buffer'),
    ...others.filter((s) => s.jar.kind === 'bill').sort((a, b) => far(b) - far(a)),
  ]
  for (const s of hard) {
    if (left <= 0) break
    const take = Math.min(left, s.balance[account])
    draws.set(s.jar.id, take)
    left -= take
  }
  return { excess, draws: [...draws.entries()].map(([id, a]) => ({ jarId: id, amount: a })), uncovered: left }
}

// ---------- Restul bugetului, la final de perioadă ----------

/**
 * Pentru bugetele cu „sweepLeftover”: la începutul unei perioade noi, ce a rămas în borcan
 * din perioadele trecute merge întâi la borcanele care mai au nevoie de bani, după prioritate
 * (esențiale → importante → flexibile), iar restul la economii. Pe card și pe cash separat.
 */
export function pendingSweeps(state: AppState, today: ISODate, newId: () => string): Transaction[] {
  const out: Transaction[] = []
  const statuses = allStatuses(state, today)
  for (const jar of state.jars) {
    if (jar.archived || jar.kind !== 'budget' || !jar.sweepLeftover || !jar.recurrence) continue
    if (jar.id === state.settings.surplusJarId) continue
    const start = prevOccurrence(jar.recurrence, today)
    if (!start || dayNum(start) <= dayNum(jar.createdAt)) continue
    const already = state.transactions.some((t) => t.type === 'transfer' && t.fromJarId === jar.id && t.sweepFor === start)
    if (already) continue
    const before = jarBalances(state.transactions.filter((t) => dayNum(t.date) < dayNum(start))).get(jar.id)
    if (!before) continue
    const wants: Want[] = statuses
      .filter((s) => s.jar.id !== jar.id && s.jar.kind !== 'free' && s.remaining > 0)
      .map((s) => ({ jarId: s.jar.id, priority: s.jar.priority, want: s.remaining }))
    for (const acc of ['card', 'cash'] as Account[]) {
      if (before[acc] <= 0) continue
      const { amounts, left } = fillByPriority(before[acc], wants)
      const move = (toJarId: string, amount: Bani) => out.push({
        id: newId(), type: 'transfer', date: start, amount, sweepFor: start,
        fromJarId: jar.id, fromAccount: acc, toJarId, toAccount: acc, note: `${jar.name} leftover`,
      })
      for (const w of wants) {
        const a = amounts.get(w.jarId) ?? 0
        if (a > 0) { move(w.jarId, a); w.want -= a }
      }
      if (left > 0) move(state.settings.surplusJarId, left)
    }
  }
  return out
}

// ---------- Privire de ansamblu ----------

/** Câte încasări ai, în medie, pe săptămână. */
const paychecksPerWeek = (s: Settings) => Math.max(1, s.paydays.length)

/** Cât costă pe săptămână borcanele recurente (facturi, bugete, invest), la regim normal. */
function weeklyRecurring(statuses: JarStatus[]): Bani {
  let perWeek = 0
  for (const s of statuses) {
    if (s.done && s.jar.kind === 'bill') continue
    if (s.jar.kind !== 'bill' && s.jar.kind !== 'budget' && s.jar.kind !== 'invest') continue
    const len = s.jar.recurrence ? cycleDays(s.jar.recurrence) : null
    if (len) perWeek += (s.target * 7) / len
  }
  return perWeek
}

/**
 * Cât îți trebuie, în medie, pe încasare ca să acoperi tot (recurente la regim normal + quest-uri).
 * Ex.: Claude 120 lei/lună, încasări L–V ≈ 5,52 lei pe zi.
 */
export function averageNeedPerPaycheck(statuses: JarStatus[], settings: Settings): Bani {
  const goals = statuses.filter((s) => s.jar.kind === 'goal' && !s.done).reduce((a, s) => a + s.ideal, 0)
  return Math.round(weeklyRecurring(statuses) / paychecksPerWeek(settings) + goals)
}

/** Cât îți trebuie, aproximativ, într-o lună: recurente + quest-uri + reumplerea rezervelor. */
export function monthlyNeed(statuses: JarStatus[], settings: Settings): Bani {
  const weeksPerMonth = 365.25 / 12 / 7
  let sum = weeklyRecurring(statuses) * weeksPerMonth
  for (const s of statuses) {
    if (s.jar.kind === 'buffer') sum += s.remaining
    if (s.jar.kind === 'goal' && !s.done) sum += s.dueDate ? s.ideal * Math.min(s.paychecksLeft, paychecksPerWeek(settings) * weeksPerMonth) : s.ideal * paychecksPerWeek(settings) * weeksPerMonth
  }
  return Math.round(sum)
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
