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

/**
 * paychecks – se alimentează din încasările tale, împărțite automat (implicit).
 * own       – are venitul lui separat, în ziua X (ex. banii de mâncare primiți lunar):
 *             borcanul se umple la „refill” și se golește pe măsură ce cheltui.
 */
export type Funding = 'paychecks' | 'own'

export interface Jar {
  id: string
  name: string
  /** cheia unei iconițe pixel-art (vezi ui/icons.tsx) */
  icon: string
  color: string
  kind: JarKind
  currency: Currency
  /** bill/budget: suma pe ciclu; goal: ținta totală (= suma părților, dacă are); free: țintă opțională (0 = fără); în `currency` */
  amount: Bani
  parts?: JarPart[]
  recurrence?: Recurrence
  priority: Priority
  /** doar pentru budget; implicit 'paychecks' */
  funding?: Funding
  /** goal fără dată țintă: cât primește din fiecare încasare până atinge ținta */
  perPaycheck?: Bani
  /** budget: la finalul perioadei, ce a rămas se mută automat la economii */
  sweepLeftover?: boolean
  createdAt: ISODate
  archived?: boolean
}

/**
 * Sursă de venit cu împărțire fixă, separată de încasările tale.
 * Ex. părinții: 2500 lei pe lună → chirie 1870, asigurare 285, întreținere 345.
 */
export interface IncomeSource {
  id: string
  name: string
  icon: string
  /** suma așteptată (lei) */
  amount: Bani
  recurrence: Recurrence
  /** sume fixe, în ordine; dacă vine mai puțin, se umplu pe rând */
  splits: Allocation[]
  /** unde merge ce depășește suma împărțirilor (implicit ultimul borcan din listă) */
  restJarId?: string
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
      /** venit dintr-o sursă cu împărțire fixă (părinți, bani de mâncare), nu o încasare împărțită automat */
      sourceId?: string
      /** @deprecated v3: venit dedicat unui singur borcan; migrat la sourceId */
      refill?: boolean
    }
  | { id: string; type: 'spend'; date: ISODate; account: Account; jarId: string; amount: Bani; note?: string; billDue?: ISODate }
  | {
      id: string; type: 'transfer'; date: ISODate; amount: Bani; note?: string
      fromJarId: string; fromAccount: Account; toJarId: string; toAccount: Account
      /** mutare automată a restului de buget la economii; = începutul perioadei noi */
      sweepFor?: ISODate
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
  /** încasările cash merg integral la economii, fără să fie împărțite */
  cashToSavings: boolean
}

export interface AppState {
  version: 4
  settings: Settings
  jars: Jar[]
  sources: IncomeSource[]
  transactions: Transaction[]
}
