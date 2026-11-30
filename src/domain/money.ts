import type { Bani, Currency, Jar, Settings } from './types'

export const lei = (n: number): Bani => Math.round(n * 100)

export function parseAmount(s: string): Bani {
  const n = Number(s.replace(/\s/g, '').replace(',', '.'))
  return Number.isFinite(n) && n > 0 ? lei(n) : 0
}

const fmt = new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export function formatMoney(b: Bani, currency: Currency = 'RON'): string {
  return `${fmt.format(b / 100)} ${currency === 'EUR' ? '€' : 'lei'}`
}
export const formatLei = (b: Bani) => formatMoney(b, 'RON')

export function toLei(amount: Bani, currency: Currency, s: Pick<Settings, 'eurRate'>): Bani {
  return currency === 'EUR' ? Math.round(amount * s.eurRate) : amount
}

export function fromLei(amount: Bani, currency: Currency, s: Pick<Settings, 'eurRate'>): Bani {
  return currency === 'EUR' ? Math.round(amount / s.eurRate) : amount
}

/** Ținta borcanului, în lei. */
export const jarTargetLei = (j: Jar, s: Pick<Settings, 'eurRate'>) => toLei(j.amount, j.currency, s)

/** „Din fiecare leu, X bani merg aici.” */
export function perLeu(part: Bani, whole: Bani): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0
}
