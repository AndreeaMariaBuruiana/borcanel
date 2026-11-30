/** Toate sumele sunt întregi în subunități (bani / eurocenți). 1 leu = 100 bani. */
export type Bani = number
/** Dată calendaristică „YYYY-MM-DD”, fără oră / fus orar. */
export type ISODate = string

export type Currency = 'RON' | 'EUR'
/** Unde stau fizic banii. Borcanele sunt împărțirea pe destinații. */
export type Account = 'card' | 'cash'

export type Priority = 'essential' | 'important' | 'flexible'

export type Recurrence =
  | { kind: 'monthly'; dayOfMonth: number } // 31 => ultima zi a lunii
  | { kind: 'weekly'; weekday: number } // 0 = duminică … 6 = sâmbătă
  | { kind: 'yearly'; month: number; day: number } // month 1-12
  | { kind: 'once'; date: ISODate }

/**
 * bill   – factură/abonament: strângi suma până la scadență, apoi o plătești (Claude, întreținere, Digi).
 * budget – sumă fixă de cheltuit pe perioadă (mâncare, cheltuieli); ce rămâne se reportează.
 * goal   – quest/trip: strângi o sumă până la o dată; poate fi defalcat pe părți.
 * free   – borcanul de surplus (Economii).
 */
export type JarKind = 'bill' | 'budget' | 'goal' | 'free'

export interface JarPart {
  id: string
  name: string
  /** în moneda borcanului */
  amount: Bani
}

export interface Jar {
  id: string
  name: string
  emoji: string
  color: string
  kind: JarKind
  currency: Currency
  /** bill/budget: suma pe ciclu; goal: ținta totală (= suma părților, dacă are); în `currency` */
  amount: Bani
  parts?: JarPart[]
  recurrence?: Recurrence
  priority: Priority
  createdAt: ISODate
  archived?: boolean
}

export interface Allocation {
  jarId: string
  /** mereu în lei */
  amount: Bani
}

/** Toate sumele din tranzacții sunt în LEI (bani). Cele în euro se convertesc la intrare. */
export type Transaction =
  | {
      id: string; type: 'income'; date: ISODate; account: Account; amount: Bani; allocations: Allocation[]
      note?: string; original?: { currency: Currency; amount: Bani }
    }
  | { id: string; type: 'spend'; date: ISODate; account: Account; jarId: string; amount: Bani; note?: string; billDue?: ISODate }
  | {
      id: string; type: 'transfer'; date: ISODate; amount: Bani; note?: string
      fromJarId: string; fromAccount: Account; toJarId: string; toAccount: Account
    }
  | { id: string; type: 'adjust'; date: ISODate; account: Account; jarId: string; amount: Bani; note?: string }

export interface Settings {
  playerName: string
  /** zilele săptămânii în care încasezi (0 = duminică). L–V = [1,2,3,4,5] */
  paydays: number[]
  /** câți lei face 1 euro */
  eurRate: number
  /** borcanul în care merge surplusul (Economii) */
  surplusJarId: string
  sound: boolean
}

export interface AppState {
  version: 2
  settings: Settings
  jars: Jar[]
  transactions: Transaction[]
}
