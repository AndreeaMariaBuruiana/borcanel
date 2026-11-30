import type { Bani } from './types'

export const lei = (n: number): Bani => Math.round(n * 100)

const fmt = new Intl.NumberFormat('ro-RO', { minimumFractionDigits: 0, maximumFractionDigits: 2 })

export function formatLei(b: Bani): string {
  return `${fmt.format(b / 100)} lei`
}

/** „Din fiecare leu, X bani merg aici.” */
export function perLeu(part: Bani, whole: Bani): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0
}
