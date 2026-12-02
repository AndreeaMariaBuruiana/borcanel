import { dayNum, monthDays } from './dates'
import { allStatuses, planForIncome, planToAllocations } from './engine'
import type { Account, AppState, Bani, ISODate, Session, Transaction } from './types'

// ---------- Calendarul cu ședințe ----------

export interface DayPlan {
  date: ISODate
  sessions: Session[]
  /** cât estimezi că încasezi în ziua asta */
  planned: Bani
  /** din care cash */
  plannedCash: Bani
  /** cât ai încasat de fapt */
  actual: Bani
}

export interface MonthSummary {
  days: DayPlan[]
  /** încasat deja în luna asta */
  earned: Bani
  /** planificat de azi încolo (azi doar dacă n-ai încasat încă) */
  ahead: Bani
  /** zile trecute cu ședințe planificate, dar fără încasare */
  missed: Bani
  /** din `ahead`, cât e cash */
  aheadCash: Bani
  /** earned + ahead */
  expected: Bani
}

/** Ședințele care încă n-au avut loc: de mâine încolo, plus cele de azi dacă n-ai încasat nimic azi. */
export function isAhead(day: ISODate, today: ISODate, actualThatDay: Bani): boolean {
  return dayNum(day) > dayNum(today) || (day === today && actualThatDay === 0)
}

export function monthSummary(state: Pick<AppState, 'sessions' | 'transactions'>, anyDayInMonth: ISODate, today: ISODate): MonthSummary {
  const days: DayPlan[] = monthDays(anyDayInMonth).map((date) => {
    const sessions = state.sessions.filter((s) => s.date === date)
    const actual = state.transactions.reduce((a, t) => a + (t.type === 'income' && t.date === date ? t.amount : 0), 0)
    const plannedCash = sessions.reduce((a, s) => a + (s.account === 'cash' ? s.amount : 0), 0)
    return { date, sessions, planned: sessions.reduce((a, s) => a + s.amount, 0), plannedCash, actual }
  })
  let earned = 0
  let ahead = 0
  let missed = 0
  let aheadCash = 0
  for (const d of days) {
    earned += d.actual
    if (isAhead(d.date, today, d.actual)) { ahead += d.planned; aheadCash += d.plannedCash }
    else if (d.actual === 0) missed += d.planned
  }
  return { days, earned, ahead, missed, aheadCash, expected: earned + ahead }
}

// ---------- Proiecția: unde vor ajunge banii planificați ----------

export interface Projection {
  /** cât ar primi fiecare borcan din ședințele planificate până la `until` */
  perJar: Map<string, Bani>
  total: Bani
  /** facturile cu scadența până la `until`: ajung banii la timp? */
  bills: { jarId: string; due: ISODate; target: Bani; projected: Bani; ok: boolean }[]
}

/**
 * Simulează încasările planificate, zi cu zi, prin aceeași logică de împărțire ca la INSERT COIN.
 * Facturile ajunse la scadență și strânse se consideră plătite, ca să nu blocheze bani.
 */
export function projectSessions(state: AppState, today: ISODate, until: ISODate): Projection {
  const byDay = new Map<string, Bani>() // „data|cont”
  const actualToday = state.transactions.some((t) => t.type === 'income' && t.date === today)
  for (const s of state.sessions) {
    if (dayNum(s.date) < dayNum(today) || dayNum(s.date) > dayNum(until)) continue
    if (s.date === today && actualToday) continue
    const key = `${s.date}|${s.account ?? 'card'}`
    byDay.set(key, (byDay.get(key) ?? 0) + s.amount)
  }

  const txs: Transaction[] = [...state.transactions]
  const sim: AppState = { ...state, transactions: txs }
  const received: { date: ISODate; jarId: string; amount: Bani }[] = []
  let n = 0
  for (const key of [...byDay.keys()].sort()) {
    const [date, account] = key.split('|') as [ISODate, Account]
    for (const s of allStatuses(sim, date)) {
      if (s.jar.kind === 'bill' && s.dueDate && dayNum(s.dueDate) < dayNum(date) && s.target > 0 && s.balance.total >= s.target) {
        txs.push({ id: `sim-pay-${n++}`, type: 'spend', date: s.dueDate, account: 'card', jarId: s.jar.id, amount: s.target, billDue: s.dueDate })
      }
    }
    const amount = byDay.get(key)!
    const allocations = planToAllocations(planForIncome(amount, account, allStatuses(sim, date), state.settings))
    txs.push({ id: `sim-in-${n++}`, type: 'income', date, account, amount, allocations })
    allocations.forEach((a) => received.push({ date, ...a }))
  }

  const perJar = new Map<string, Bani>()
  for (const r of received) perJar.set(r.jarId, (perJar.get(r.jarId) ?? 0) + r.amount)

  const bills = allStatuses(state, today)
    .filter((s) => s.jar.kind === 'bill' && s.dueDate && s.target > 0 && dayNum(s.dueDate) <= dayNum(until))
    .map((s) => {
      const projected = s.balance.total + received.filter((r) => r.jarId === s.jar.id && dayNum(r.date) <= dayNum(s.dueDate!)).reduce((a, r) => a + r.amount, 0)
      return { jarId: s.jar.id, due: s.dueDate!, target: s.target, projected, ok: projected >= s.target }
    })

  return { perJar, total: [...byDay.values()].reduce((a, b) => a + b, 0), bills }
}
