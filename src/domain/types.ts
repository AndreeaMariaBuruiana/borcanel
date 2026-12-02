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
 * bill   – factură/abonament: strângi suma până la scadență, apoi o plătești (Claude, Digi).
 * budget – sumă fixă de cheltuit pe perioadă (Spending); bara scade pe măsură ce cheltui.
 * invest – sumă pusă deoparte în fiecare perioadă (ex. Investing: 100 lei pe săptămână).
 * buffer – rezervă ținută mereu plină până la o sumă (ex. Utilities: 500 lei); după o plată se reumple.
 * goal   – quest/trip: strângi o sumă până la o dată; poate fi defalcat pe părți.
 * free   – borcanul de surplus (Savings).
 */
export type JarKind = 'bill' | 'budget' | 'invest' | 'buffer' | 'goal' | 'free'

export interface JarPart {
  id: string
  name: string
  /** în moneda borcanului */
  amount: Bani
}

export interface Jar {
  id: string
  name: string
  /** cheia unei iconițe pixel-art (vezi ui/icons.tsx) */
  icon: string
  color: string
  kind: JarKind
  currency: Currency
  /**
   * bill/budget/invest: suma pe ciclu; buffer: nivelul de ținut; goal: ținta totală (= suma părților, dacă are);
   * free: țintă opțională (0 = fără); în `currency`
   */
  amount: Bani
  parts?: JarPart[]
  recurrence?: Recurrence
  priority: Priority
  /** goal fără dată țintă: cât primește din fiecare încasare până atinge ținta */
  perPaycheck?: Bani
  /** budget: la finalul perioadei, ce a rămas se împarte după prioritate (restul la economii) */
  sweepLeftover?: boolean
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
      /** mutare automată a restului de buget; = începutul perioadei noi */
      sweepFor?: ISODate
      /** bani luați din alt borcan ca să acopere o depășire de buget (nu contează ca alimentare) */
      cover?: boolean
    }
  | { id: string; type: 'adjust'; date: ISODate; account: Account; jarId: string; amount: Bani; note?: string }

/** O ședință/zi de lucru planificată în calendar, cu cât estimezi că vei încasa. */
export interface Session {
  id: string
  date: ISODate
  /** lei */
  amount: Bani
  note?: string
  /** unde intră banii; implicit card. Cash-ul merge direct la economii (dacă setarea e activă). */
  account?: Account
}

export interface Settings {
  playerName: string
  /** zilele săptămânii în care încasezi (0 = duminică). Folosite când calendarul nu are ședințe planificate. */
  paydays: number[]
  /** câți lei face 1 euro */
  eurRate: number
  /** borcanul în care merge surplusul (Economii) */
  surplusJarId: string
  sound: boolean
  /** încasările cash merg integral la economii, fără să fie împărțite */
  cashToSavings: boolean
  /** bani de start pe card / cash: nu se împart, nu acoperă depășiri; contează la ținta de economii */
  startCard: Bani
  startCash: Bani
}

export interface AppState {
  version: 5
  settings: Settings
  jars: Jar[]
  sessions: Session[]
  transactions: Transaction[]
}
