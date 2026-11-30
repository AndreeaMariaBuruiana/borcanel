/** Toate sumele sunt în bani (întregi): 1 leu = 100 bani. Evităm erorile de virgulă mobilă. */
export type Bani = number
/** Dată calendaristică „YYYY-MM-DD”, fără oră / fus orar. */
export type ISODate = string

export type Priority = 'essential' | 'important' | 'flexible'

export type Recurrence =
  | { kind: 'monthly'; dayOfMonth: number } // ex. Claude pe 15 ale lunii (31 => ultima zi)
  | { kind: 'weekly'; weekday: number } // 0 = duminică … 6 = sâmbătă
  | { kind: 'yearly'; month: number; day: number } // month 1-12
  | { kind: 'once'; date: ISODate } // trip, plată unică

/**
 * bill   – factură/abonament: se plătește integral la scadență (Claude, chirie, Spotify).
 * budget – buget de cheltuit treptat pe perioadă (mâncare, transport); ce rămâne se reportează.
 * goal   – obiectiv cu termen (trip, laptop): strângi suma până la o dată.
 * free   – borcanul unde ajunge surplusul („Liber de cheltuit”).
 */
export type JarKind = 'bill' | 'budget' | 'goal' | 'free'

export interface Jar {
  id: string
  name: string
  emoji: string
  kind: JarKind
  /** bill/budget: suma pe ciclu; goal: suma țintă; free: ignorat */
  amount: Bani
  /** obligatoriu pentru bill/budget/goal (goal => 'once') */
  recurrence?: Recurrence
  priority: Priority
  createdAt: ISODate
  archived?: boolean
}

export interface Allocation {
  jarId: string
  amount: Bani
}

export type Transaction =
  | { id: string; type: 'income'; date: ISODate; amount: Bani; note?: string; allocations: Allocation[] }
  /** cheltuială din borcan; dacă e plata unei facturi, billDue = scadența achitată */
  | { id: string; type: 'spend'; date: ISODate; jarId: string; amount: Bani; note?: string; billDue?: ISODate }
  | { id: string; type: 'transfer'; date: ISODate; fromJarId: string; toJarId: string; amount: Bani; note?: string }
  /** corecție manuală de sold (ex. sold inițial) */
  | { id: string; type: 'adjust'; date: ISODate; jarId: string; amount: Bani; note?: string }

export interface Settings {
  currency: 'RON'
  /** la câte zile vine, în medie, un venit (7 = săptămânal) */
  payIntervalDays: number
  /** borcanul în care ajunge surplusul */
  surplusJarId: string
}

export interface AppState {
  version: 1
  settings: Settings
  jars: Jar[]
  transactions: Transaction[]
}
