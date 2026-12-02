import { describe, expect, it } from 'vitest'
import { countPaydays, nextOccurrence, prevOccurrence } from './dates'
import {
  accountTotals, allStatuses, monthFlow, averageNeedPerPaycheck, incomeDaysBetween, jarBalances, jarStatus, partsProgress,
  pendingSweeps, planAllocation, planForIncome, planOverspend, planToAllocations, splitProportional,
} from './engine'
import { lei } from './money'
import { monthSummary, projectSessions } from './plan'
import { actions, migrate } from './store'
import type { AppState, Jar, Transaction } from './types'

const base = { color: '#ffcd75', currency: 'RON' as const, icon: 'jar', createdAt: '2026-11-01' }
const savings: Jar = { ...base, id: 'eco', name: 'Economii', kind: 'free', amount: 0, priority: 'flexible' }
const claude: Jar = { ...base, id: 'claude', name: 'Claude', kind: 'bill', amount: lei(120), recurrence: { kind: 'monthly', dayOfMonth: 28 }, priority: 'essential' }
const trip: Jar = { ...base, id: 'trip', name: 'Trip Viena', kind: 'goal', amount: lei(1000), recurrence: { kind: 'once', date: '2027-01-25' }, priority: 'flexible' }

const WEEKLY_MON = [1]
const WEEKDAYS = [1, 2, 3, 4, 5]

function state(jars: Jar[], transactions: Transaction[] = [], paydays = WEEKLY_MON): AppState {
  return {
    version: 5,
    settings: { playerName: 'Eu', paydays, eurRate: 5, surplusJarId: 'eco', sound: false, cashToSavings: true, startCard: 0, startCash: 0 },
    sessions: [],
    jars: [savings, ...jars],
    transactions,
  }
}

const funded: Transaction = { id: 'i0', type: 'income', account: 'card', date: '2026-11-21', amount: lei(120), allocations: [{ jarId: 'claude', amount: lei(120) }] }
const paidNov: Transaction = { id: 'p', type: 'spend', account: 'card', date: '2026-11-28', jarId: 'claude', amount: lei(120), billDue: '2026-11-28' }

describe('calendar', () => {
  it('lunar, cu ziua 31 tăiată la sfârșitul lunii', () => {
    expect(nextOccurrence({ kind: 'monthly', dayOfMonth: 31 }, '2027-02-10')).toBe('2027-02-28')
    expect(nextOccurrence({ kind: 'monthly', dayOfMonth: 15 }, '2026-12-20')).toBe('2027-01-15')
    expect(prevOccurrence({ kind: 'monthly', dayOfMonth: 15 }, '2026-12-10')).toBe('2026-11-15')
  })
  it('săptămânal (30 nov 2026 e luni)', () => {
    expect(nextOccurrence({ kind: 'weekly', weekday: 5 }, '2026-11-30')).toBe('2026-12-04')
    expect(prevOccurrence({ kind: 'weekly', weekday: 5 }, '2026-11-30')).toBe('2026-11-27')
  })
  it('numără zilele lucrătoare', () => {
    expect(countPaydays('2026-11-30', '2026-12-07', WEEKDAYS)).toBe(5)
    expect(countPaydays('2026-11-30', '2026-12-28', WEEKDAYS)).toBe(20)
    expect(countPaydays('2026-12-05', '2026-12-07', WEEKDAYS)).toBe(0) // weekend
  })
})

describe('starea borcanelor', () => {
  it('Claude 120 lei pe 28, încasare săptămânală: 4 încasări -> 30 lei', () => {
    const st = jarStatus(claude, state([claude], [funded, paidNov]), '2026-11-30')
    expect(st.dueDate).toBe('2026-12-28')
    expect(st.paychecksLeft).toBe(4)
    expect(st.ideal).toBe(lei(30))
  })

  it('Claude cu încasare zilnică L–V: 20 încasări -> 6 lei pe zi', () => {
    const st = jarStatus(claude, state([claude], [funded, paidNov], WEEKDAYS), '2026-11-30')
    expect(st.paychecksLeft).toBe(20)
    expect(st.ideal).toBe(lei(6))
  })

  it('factură neplătită și trecută => restanță, cere tot acum', () => {
    const st = jarStatus(claude, state([claude]), '2026-11-30')
    expect(st.overdue).toBe(true)
    expect(st.ideal).toBe(lei(120))
  })

  it('factură plătită din borcan gol => deficitul se recuperează', () => {
    expect(jarStatus(claude, state([claude], [paidNov]), '2026-11-30').remaining).toBe(lei(240))
  })

  it('quest: 1000 lei până pe 25 ian -> 8 încasări -> 125 lei', () => {
    const st = jarStatus(trip, state([trip]), '2026-11-30')
    expect(st.paychecksLeft).toBe(8)
    expect(st.ideal).toBe(lei(125))
  })

  it('quest în euro, defalcat: ținta totală e suma părților convertită', () => {
    const eu: Jar = {
      ...trip, currency: 'EUR', amount: lei(300),
      parts: [{ id: 'a', name: 'Cazare', amount: lei(200) }, { id: 'b', name: 'Transport', amount: lei(100) }],
    }
    const s = state([eu], [{ id: 'x', type: 'adjust', account: 'card', date: '2026-11-29', jarId: 'trip', amount: lei(750) }])
    const st = jarStatus(eu, s, '2026-11-30')
    expect(st.target).toBe(lei(1500))
    expect(st.remaining).toBe(lei(750))
    const parts = partsProgress(eu, st.balance.total, s.settings)
    expect(parts.map((p) => p.haveLei)).toEqual([lei(500), lei(250)])
    expect(parts.map((p) => p.needLei)).toEqual([lei(1000), lei(500)])
  })

  it('buget lunar: alocările din perioadă contează, cheltuielile nu re-umplu bugetul', () => {
    const food: Jar = { ...base, id: 'food', name: 'Mâncare', kind: 'budget', amount: lei(1200), recurrence: { kind: 'monthly', dayOfMonth: 1 }, priority: 'essential' }
    const s = state([food], [
      { id: 'i', type: 'income', account: 'card', date: '2026-12-01', amount: lei(600), allocations: [{ jarId: 'food', amount: lei(400) }] },
      { id: 'x', type: 'spend', account: 'card', date: '2026-12-02', jarId: 'food', amount: lei(350) },
    ])
    const st = jarStatus(food, s, '2026-12-08')
    expect(st.remaining).toBe(lei(800))
    expect(st.paychecksLeft).toBe(4)
    expect(st.ideal).toBe(lei(200))
  })
})

describe('împărțirea venitului', () => {
  it('venit suficient: fiecare își ia partea, surplusul merge la Economii', () => {
    const s = state([claude, trip], [funded, paidNov])
    const plan = planAllocation(lei(500), allStatuses(s, '2026-11-30'), s.settings)
    const by = Object.fromEntries(plan.lines.map((l) => [l.jarId, l.amount]))
    expect(by).toMatchObject({ claude: lei(30), trip: lei(125), eco: lei(345) })
  })

  it('săptămână slabă: esențialele primele', () => {
    const s = state([claude, trip], [funded, paidNov])
    const plan = planAllocation(lei(100), allStatuses(s, '2026-11-30'), s.settings)
    const by = Object.fromEntries(plan.lines.map((l) => [l.jarId, l.amount]))
    expect(by).toMatchObject({ claude: lei(30), trip: lei(70) })
    expect(plan.surplus).toBe(0)
    expect(plan.shortfall).toBe(lei(55))
  })

  it('după o săptămână slabă, borcanul rămas în urmă cere mai mult', () => {
    const s = state([claude, trip], [funded, paidNov])
    const plan = planAllocation(lei(100), allStatuses(s, '2026-11-30'), s.settings)
    s.transactions.push({ id: 'i', type: 'income', account: 'card', date: '2026-11-30', amount: lei(100), allocations: planToAllocations(plan) })
    const next = jarStatus(trip, s, '2026-12-07')
    expect(next.remaining).toBe(lei(930))
    expect(next.ideal).toBe(lei(132.86))
  })

  it('suma alocată e mereu exact venitul', () => {
    const s = state([claude, trip], [funded, paidNov], WEEKDAYS)
    for (const inc of [1, 999, lei(37.37), lei(155), lei(2000)]) {
      const plan = planAllocation(inc, allStatuses(s, '2026-11-30'), s.settings)
      expect(plan.lines.reduce((a, l) => a + l.amount, 0)).toBe(inc)
    }
  })

  it('împărțirea proporțională nu pierde bani', () => {
    expect(splitProportional(100, [1, 1, 1])).toEqual([34, 33, 33])
  })

  it('medie necesară: Claude 120/lună ≈ 27,6 lei/săpt sau 5,52 lei/zi lucrătoare', () => {
    expect(averageNeedPerPaycheck(allStatuses(state([claude], [funded, paidNov]), '2026-11-30'), state([]).settings)).toBe(2760)
    const d = state([claude], [funded, paidNov], WEEKDAYS)
    expect(averageNeedPerPaycheck(allStatuses(d, '2026-11-30'), d.settings)).toBe(552)
  })
})

describe('cash și card', () => {
  it('banii stau pe contul pe care au intrat; depunerea îi mută', () => {
    const txs: Transaction[] = [
      { id: '1', type: 'income', account: 'cash', date: '2026-11-30', amount: lei(200), allocations: [{ jarId: 'eco', amount: lei(200) }] },
      { id: '2', type: 'income', account: 'card', date: '2026-11-30', amount: lei(100), allocations: [{ jarId: 'eco', amount: lei(100) }] },
      { id: '3', type: 'transfer', date: '2026-11-30', amount: lei(50), fromJarId: 'eco', fromAccount: 'cash', toJarId: 'eco', toAccount: 'card' },
    ]
    const b = jarBalances(txs)
    expect(b.get('eco')).toEqual({ cash: lei(150), card: lei(150), total: lei(300) })
    expect(accountTotals(b)).toEqual({ cash: lei(150), card: lei(150), total: lei(300) })
  })
})

describe('bugete care se golesc', () => {
  it('buget săptămânal din încasări: „left” = suma propusă minus ce ai cheltuit săptămâna asta', () => {
    const fun: Jar = { ...base, id: 'fun', name: 'Fun', kind: 'budget', amount: lei(300), recurrence: { kind: 'weekly', weekday: 1 }, priority: 'important' }
    const s = state([fun], [
      { id: 'i', type: 'income', account: 'card', date: '2026-11-30', amount: lei(100), allocations: [{ jarId: 'fun', amount: lei(60) }] },
      { id: 'x', type: 'spend', account: 'card', date: '2026-12-01', jarId: 'fun', amount: lei(45) },
      { id: 'old', type: 'spend', account: 'card', date: '2026-11-25', jarId: 'fun', amount: lei(999) }, // săptămâna trecută
    ], WEEKDAYS)
    const st = jarStatus(fun, s, '2026-12-02')
    expect(st.budget).toMatchObject({ spent: lei(45), left: lei(255) })
    expect(st.progress).toBe(0.85)
    expect(st.ideal).toBe(lei(80)) // 240 rămași de alimentat / 3 încasări (mi, j, v)
  })
})

describe('obiective cu sau fără dată', () => {
  it('fără dată: primește suma fixă pe încasare până atinge ținta', () => {
    const laptop: Jar = { ...base, id: 'lap', name: 'Laptop', kind: 'goal', amount: lei(3000), perPaycheck: lei(50), priority: 'flexible' }
    expect(jarStatus(laptop, state([laptop]), '2026-11-30').ideal).toBe(lei(50))
    const almost = state([laptop], [{ id: 'a', type: 'adjust', account: 'card', date: '2026-11-01', jarId: 'lap', amount: lei(2980) }])
    expect(jarStatus(laptop, almost, '2026-11-30').ideal).toBe(lei(20))
  })

  it('tripul apare la împărțire, după facturi', () => {
    const s = state([claude, trip], [funded, paidNov])
    const plan = planAllocation(lei(20), allStatuses(s, '2026-11-30'), s.settings)
    const by = Object.fromEntries(plan.lines.map((l) => [l.jarId, l]))
    expect(by.claude.amount).toBe(lei(20))
    expect(by.trip).toMatchObject({ amount: 0, ideal: lei(125) })
  })
})

describe('IN / OUT pe lună', () => {
  it('adună încasările și cheltuielile din luna curentă', () => {
    const txs: Transaction[] = [
      { id: '1', type: 'income', account: 'card', date: '2026-12-01', amount: lei(500), allocations: [] },
      { id: '2', type: 'spend', account: 'card', date: '2026-12-02', jarId: 'x', amount: lei(120) },
      { id: '3', type: 'income', account: 'card', date: '2026-11-30', amount: lei(999), allocations: [] },
    ]
    expect(monthFlow(txs, '2026-12-15')).toEqual({ income: lei(500), outcome: lei(120) })
  })
})

describe('rezervă (buffer) și investiții', () => {
  const util: Jar = { ...base, id: 'util', name: 'Utilities', kind: 'buffer', amount: lei(500), priority: 'essential' }
  const inv: Jar = { ...base, id: 'inv', name: 'Investing', kind: 'invest', amount: lei(100), recurrence: { kind: 'weekly', weekday: 1 }, priority: 'important' }

  it('buffer-ul cere tot ce-i lipsește, din prima încasare', () => {
    const s = state([util], [{ id: 'p', type: 'spend', account: 'card', date: '2026-12-01', jarId: 'util', amount: lei(180) }])
    const st = jarStatus(util, s, '2026-12-02')
    expect(st.remaining).toBe(lei(680)) // era gol (0), a plătit 180 => -180, până la 500
    expect(st.ideal).toBe(lei(680))
  })

  it('invest: 100 pe săptămână, eșalonat pe încasările rămase; peste țintă => restul la economii', () => {
    const s = state([inv], [
      { id: 'i', type: 'income', account: 'card', date: '2026-11-30', amount: lei(50), allocations: [{ jarId: 'inv', amount: lei(40) }, { jarId: 'eco', amount: lei(10) }] },
    ], WEEKDAYS)
    const st = jarStatus(inv, s, '2026-12-02')
    expect(st.period?.funded).toBe(lei(40))
    expect(st.ideal).toBe(lei(20)) // 60 rămași / 3 încasări (mi, j, v)
    const plan = planAllocation(lei(200), allStatuses(s, '2026-12-02'), s.settings)
    expect(plan.lines.find((l) => l.jarId === 'inv')?.amount).toBe(lei(20))
    expect(plan.surplus).toBe(lei(180))
  })
})

describe('banii de start', () => {
  it('apar în totalul cardului / cash-ului și contează la ținta de economii, dar nu sunt în borcan', () => {
    const s = state([])
    s.settings = { ...s.settings, startCard: lei(1000), startCash: lei(200) }
    s.jars = [{ ...savings, amount: lei(2000) }]
    s.transactions = [{ id: 'a', type: 'adjust', account: 'card', date: '2026-12-01', jarId: 'eco', amount: lei(300) }]
    expect(accountTotals(jarBalances(s.transactions), s.settings)).toEqual({ card: lei(1300), cash: lei(200), total: lei(1500) })
    const st = jarStatus(s.jars[0], s, '2026-12-02')
    expect(st.balance.total).toBe(lei(300))
    expect(st.progress).toBe(0.75) // (300 + 1200) / 2000
  })
})

describe('depășirea bugetului', () => {
  const fun: Jar = { ...base, id: 'fun', name: 'Spending', kind: 'budget', amount: lei(300), recurrence: { kind: 'weekly', weekday: 1 }, priority: 'important' }
  const inv: Jar = { ...base, id: 'inv', name: 'Investing', kind: 'invest', amount: lei(100), recurrence: { kind: 'weekly', weekday: 1 }, priority: 'important' }
  const util: Jar = { ...base, id: 'util', name: 'Utilities', kind: 'buffer', amount: lei(500), priority: 'essential' }
  const digi: Jar = { ...base, id: 'digi', name: 'Digi', kind: 'bill', amount: lei(60), recurrence: { kind: 'monthly', dayOfMonth: 20 }, priority: 'essential' }
  const fill = (jarId: string, amount: number, account: 'card' | 'cash' = 'card'): Transaction => ({ id: `f-${jarId}-${account}`, type: 'adjust', account, date: '2026-11-30', jarId, amount })
  const mk = (extra: Transaction[] = []) => state([fun, inv, util, claude, digi], [
    { id: 'i', type: 'income', account: 'card', date: '2026-11-30', amount: lei(300), allocations: [{ jarId: 'fun', amount: lei(300) }] },
    fill('eco', lei(300)), fill('inv', lei(100)), fill('util', lei(500)), fill('claude', lei(120)), fill('digi', lei(60)),
    ...extra,
  ])

  it('în limita bugetului nu se ia nimic de nicăieri', () => {
    const s = mk()
    expect(planOverspend('fun', 'card', lei(250), allStatuses(s, '2026-12-02'))).toEqual({ excess: 0, draws: [], uncovered: 0 })
  })

  it('diferența se ia proporțional din Savings și Investing, facturile rămân neatinse', () => {
    const s = mk()
    const plan = planOverspend('fun', 'card', lei(380), allStatuses(s, '2026-12-02'))
    expect(plan.excess).toBe(lei(80))
    expect(plan.draws).toEqual([{ jarId: 'eco', amount: lei(60) }, { jarId: 'inv', amount: lei(20) }])
  })

  it('dacă nu ajung, ia din rezervă, apoi din factura cu scadența cea mai îndepărtată', () => {
    const s = mk()
    const plan = planOverspend('fun', 'card', lei(300 + 400 + 500 + 30), allStatuses(s, '2026-12-02'))
    // 400 din Savings+Investing, 500 din Utilities, apoi 30 din factura cu scadența cea mai îndepărtată (Claude, nu Digi)
    expect(plan.draws).toEqual([
      { jarId: 'eco', amount: lei(300) }, { jarId: 'inv', amount: lei(100) }, { jarId: 'util', amount: lei(500) }, { jarId: 'claude', amount: lei(30) },
    ])
    expect(plan.uncovered).toBe(0)
  })

  it('cheltuiala pe card nu atinge banii din cash; ce nu se poate acoperi rămâne pe minus', () => {
    const s = state([fun], [fill('eco', lei(50), 'cash')])
    const plan = planOverspend('fun', 'card', lei(350), allStatuses(s, '2026-12-02'))
    expect(plan).toEqual({ excess: lei(50), draws: [], uncovered: lei(50) })
  })

  it('acoperirea nu contează ca alimentare: bugetul tot cere banii lui din încasări', () => {
    const s = state([fun, inv], [fill('inv', lei(100))], WEEKDAYS)
    const after = actions.spendSmart(s, 'fun', 'card', lei(350), '2026-12-02')
    const st = jarStatus(fun, after, '2026-12-02')
    expect(st.budget).toMatchObject({ spent: lei(350), left: lei(-50) })
    expect(st.balance.total).toBe(lei(-300)) // 350 cheltuiți, 50 acoperiți din Investing
    expect(st.remaining).toBe(lei(300))
    expect(jarBalances(after.transactions).get('inv')?.total).toBe(lei(50))
  })
})

describe('calendarul cu ședințe', () => {
  const sessions = [
    { id: 'a', date: '2026-12-03', amount: lei(150) },
    { id: 'b', date: '2026-12-05', amount: lei(200) },
  ]

  it('până la ultima ședință contează doar zilele cu ședințe, apoi zilele de încasare', () => {
    // [3 dec, 14 dec): ședințe pe 3 și 5; după 5 dec: L–V 7–11 dec = 5
    expect(incomeDaysBetween('2026-12-03', '2026-12-14', WEEKDAYS, [sessions[1]])).toBe(6) // sâmbătă 5 + L–V
    expect(incomeDaysBetween('2026-12-03', '2026-12-14', WEEKDAYS)).toBe(7) // j, v + L–V
  })

  it('suma estimată pe lună: ce a intrat + ce mai e planificat; ștergerea unei ședințe o scade', () => {
    const s = state([], [{ id: 'i', type: 'income', account: 'card', date: '2026-12-01', amount: lei(120), allocations: [] }])
    s.sessions = [...sessions, { id: 'c', date: '2026-12-01', amount: lei(100) }]
    const sum = monthSummary(s, '2026-12-02', '2026-12-02')
    expect(sum).toMatchObject({ earned: lei(120), ahead: lei(350), missed: 0, expected: lei(470) })
    const after = actions.deleteSession(s, 'b')
    expect(monthSummary(after, '2026-12-02', '2026-12-02').expected).toBe(lei(270))
  })

  it('proiecția trece ședințele prin împărțirea normală', () => {
    const s = state([{ ...claude, createdAt: '2026-12-01' }], [], [])
    s.sessions = sessions
    const p = projectSessions(s, '2026-12-02', '2026-12-31')
    expect(p.total).toBe(lei(350))
    expect(p.perJar.get('claude')).toBe(lei(120))
    expect(p.perJar.get('eco')).toBe(lei(230))
    expect(p.bills).toEqual([{ jarId: 'claude', due: '2026-12-28', target: lei(120), projected: lei(120), ok: true }])
  })
})

describe('migrarea: dispar banii de la părinți', () => {
  it('arhivează borcanele părinților, mută ce aveau la economii, Utilities devine rezervă de 500', () => {
    const legacy = {
      version: 4,
      settings: { playerName: 'Eu', paydays: WEEKDAYS, eurRate: 5, surplusJarId: 'eco', sound: false, cashToSavings: true },
      jars: [
        savings,
        { ...base, id: 'rent', name: 'Rent', kind: 'bill', amount: lei(1870), recurrence: { kind: 'monthly' as const, dayOfMonth: 5 }, priority: 'essential' as const },
        { ...base, id: 'util', name: 'Utilities', kind: 'bill', amount: lei(550), recurrence: { kind: 'monthly' as const, dayOfMonth: 25 }, priority: 'essential' as const },
        { ...base, id: 'food', name: 'Food', kind: 'budget', funding: 'own' as const, amount: lei(775), recurrence: { kind: 'monthly' as const, dayOfMonth: 1 }, priority: 'important' as const },
        claude,
      ],
      sources: [{ splits: [{ jarId: 'rent' }, { jarId: 'util' }] }],
      transactions: [
        { id: 'p', type: 'income' as const, sourceId: 'par', account: 'card' as const, date: '2026-11-01', amount: lei(2000), allocations: [{ jarId: 'rent', amount: lei(1870) }, { jarId: 'util', amount: lei(130) }] },
      ],
    }
    const s = migrate(legacy, '2026-12-02')!
    expect(s.version).toBe(5)
    expect(s.jars.find((j) => j.id === 'rent')?.archived).toBe(true)
    expect(s.jars.find((j) => j.id === 'food')?.archived).toBe(true)
    expect(s.jars.find((j) => j.id === 'util')).toMatchObject({ kind: 'buffer', amount: lei(500) })
    expect(s.jars.find((j) => j.id === 'claude')?.archived).toBeUndefined()
    expect(s.jars.some((j) => j.kind === 'invest')).toBe(true)
    const b = jarBalances(s.transactions)
    expect(b.get('rent')?.total).toBe(0)
    expect(b.get('eco')?.total).toBe(lei(1870))
    expect(b.get('util')?.total).toBe(lei(130))
    expect(s.transactions.some((t) => 'sourceId' in t)).toBe(false)
    expect(s.settings).toMatchObject({ startCard: 0, startCash: 0 })
  })
})

describe('cash și restul de buget', () => {
  it('cash-ul merge tot la economii, fără să plătească facturi', () => {
    const s = state([claude], [], WEEKDAYS)
    const plan = planForIncome(lei(200), 'cash', allStatuses(s, '2026-11-30'), s.settings)
    expect(planToAllocations(plan)).toEqual([{ jarId: 'eco', amount: lei(200) }])
    const card = planForIncome(lei(200), 'card', allStatuses(s, '2026-11-30'), s.settings)
    expect(card.lines.find((l) => l.jarId === 'claude')?.amount).toBe(lei(120))
  })

  it('la final de săptămână, restul din buget merge întâi la borcanele cu prioritate, apoi la economii (o singură dată)', () => {
    const fun: Jar = { ...base, id: 'fun', name: 'Fun', kind: 'budget', amount: lei(300), recurrence: { kind: 'weekly', weekday: 1 }, priority: 'important', sweepLeftover: true }
    const inv: Jar = { ...base, id: 'inv', name: 'Investing', kind: 'invest', amount: lei(40), recurrence: { kind: 'weekly', weekday: 1 }, priority: 'important' }
    const s = state([fun, claude, inv], [
      { id: 'i', type: 'income', account: 'card', date: '2026-11-23', amount: lei(400), allocations: [{ jarId: 'fun', amount: lei(300) }, { jarId: 'claude', amount: lei(100) }] },
      { id: 'x', type: 'spend', account: 'card', date: '2026-11-25', jarId: 'fun', amount: lei(235) },
      { id: 'y', type: 'adjust', account: 'cash', date: '2026-11-26', jarId: 'fun', amount: lei(10) },
    ])
    let n = 0
    const sweeps = pendingSweeps(s, '2026-11-30', () => `s${n++}`)
    // card: 65 → Claude 20 (essential, mai lipseau 20), Investing 40 (important), Savings 5; cash: 10 → Savings
    expect(sweeps.map((t) => t.type === 'transfer' && [t.fromAccount, t.toJarId, t.amount, t.date])).toEqual([
      ['card', 'claude', lei(20), '2026-11-30'], ['card', 'inv', lei(40), '2026-11-30'], ['card', 'eco', lei(5), '2026-11-30'], ['cash', 'eco', lei(10), '2026-11-30'],
    ])
    s.transactions.push(...sweeps)
    expect(pendingSweeps(s, '2026-12-02', () => 'z')).toEqual([])
    expect(jarBalances(s.transactions).get('fun')?.total).toBe(0)
    expect(jarStatus(inv, s, '2026-12-02').period?.funded).toBe(lei(40))
  })
})

describe('ședințe cash', () => {
  it('merg direct la economii în proiecție și nu contează ca încasări pentru borcane', () => {
    const c = { ...claude, createdAt: '2026-12-01' }
    const s = state([c], [], [])
    s.sessions = [
      { id: 'a', date: '2026-12-03', amount: lei(100), account: 'cash' },
      { id: 'b', date: '2026-12-05', amount: lei(200) },
    ]
    expect(jarStatus(c, s, '2026-12-02').paychecksLeft).toBe(1) // estimările nu schimbă împărțirea reală
    const p = projectSessions(s, '2026-12-02', '2026-12-31')
    expect(p.perJar.get('eco')).toBe(lei(100 + 80)) // cash-ul întreg + restul de pe card
    expect(p.perJar.get('claude')).toBe(lei(120)) // singura încasare pe card până la scadență
    expect(monthSummary(s, '2026-12-02', '2026-12-02')).toMatchObject({ ahead: lei(300), aheadCash: lei(100) })
  })
})
