import type { ISODate, Recurrence } from './types'

const DAY = 86_400_000

/** Numărul zilei (UTC) – ușor de comparat și scăzut. */
export function dayNum(d: ISODate): number {
  const [y, m, day] = d.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, day) / DAY)
}

export function fromDayNum(n: number): ISODate {
  return new Date(n * DAY).toISOString().slice(0, 10)
}

export function addDays(d: ISODate, days: number): ISODate {
  return fromDayNum(dayNum(d) + days)
}

export function daysBetween(from: ISODate, to: ISODate): number {
  return dayNum(to) - dayNum(from)
}

export function todayISO(now = new Date()): ISODate {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate() // m = 1..12
}

function iso(y: number, m: number, d: number): ISODate {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function monthlyIn(y: number, m: number, dom: number): ISODate {
  return iso(y, m, Math.min(dom, daysInMonth(y, m)))
}

/** Prima apariție >= d (sau null pentru 'once' deja trecut). */
export function nextOccurrence(r: Recurrence, d: ISODate): ISODate | null {
  const [y, m] = d.split('-').map(Number)
  switch (r.kind) {
    case 'once':
      return dayNum(r.date) >= dayNum(d) ? r.date : null
    case 'weekly': {
      const wd = new Date(dayNum(d) * DAY).getUTCDay()
      return addDays(d, (r.weekday - wd + 7) % 7)
    }
    case 'monthly': {
      const here = monthlyIn(y, m, r.dayOfMonth)
      if (dayNum(here) >= dayNum(d)) return here
      return m === 12 ? monthlyIn(y + 1, 1, r.dayOfMonth) : monthlyIn(y, m + 1, r.dayOfMonth)
    }
    case 'yearly': {
      const clamp = (yy: number) => iso(yy, r.month, Math.min(r.day, daysInMonth(yy, r.month)))
      const here = clamp(y)
      return dayNum(here) >= dayNum(d) ? here : clamp(y + 1)
    }
  }
}

/** Ultima apariție <= d (null dacă nu există). */
export function prevOccurrence(r: Recurrence, d: ISODate): ISODate | null {
  const [y, m] = d.split('-').map(Number)
  switch (r.kind) {
    case 'once':
      return dayNum(r.date) <= dayNum(d) ? r.date : null
    case 'weekly': {
      const wd = new Date(dayNum(d) * DAY).getUTCDay()
      return addDays(d, -((wd - r.weekday + 7) % 7))
    }
    case 'monthly': {
      const here = monthlyIn(y, m, r.dayOfMonth)
      if (dayNum(here) <= dayNum(d)) return here
      return m === 1 ? monthlyIn(y - 1, 12, r.dayOfMonth) : monthlyIn(y, m - 1, r.dayOfMonth)
    }
    case 'yearly': {
      const clamp = (yy: number) => iso(yy, r.month, Math.min(r.day, daysInMonth(yy, r.month)))
      const here = clamp(y)
      return dayNum(here) <= dayNum(d) ? here : clamp(y - 1)
    }
  }
}

/** Lungimea medie a unui ciclu, în zile (pentru estimări). */
export function cycleDays(r: Recurrence): number | null {
  switch (r.kind) {
    case 'weekly':
      return 7
    case 'monthly':
      return 365.25 / 12
    case 'yearly':
      return 365.25
    case 'once':
      return null
  }
}

export function weekday(d: ISODate): number {
  return new Date(dayNum(d) * DAY).getUTCDay()
}

/** Câte zile de încasare cad în intervalul [from, to) – capătul `to` exclus. */
export function countPaydays(from: ISODate, to: ISODate, paydays: number[]): number {
  const n = daysBetween(from, to)
  if (n <= 0 || paydays.length === 0) return 0
  const set = new Set(paydays)
  let count = Math.floor(n / 7) * set.size
  const start = weekday(from)
  for (let i = 0; i < n % 7; i++) if (set.has((start + i) % 7)) count++
  return count
}

/** Toate zilele lunii din care face parte `d`. */
export function monthDays(d: ISODate): ISODate[] {
  const [y, m] = d.split('-').map(Number)
  return Array.from({ length: daysInMonth(y, m) }, (_, i) => iso(y, m, i + 1))
}

/** Prima zi a lunii mutate cu `delta` luni față de luna lui `d`. */
export function shiftMonth(d: ISODate, delta: number): ISODate {
  const [y, m] = d.split('-').map(Number)
  const idx = y * 12 + (m - 1) + delta
  return iso(Math.floor(idx / 12), (idx % 12) + 1, 1)
}

/** Ultima zi a lunii lui `d`. */
export const endOfMonth = (d: ISODate): ISODate => monthDays(d).at(-1)!
