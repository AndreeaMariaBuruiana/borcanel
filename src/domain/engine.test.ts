import { describe, expect, it } from 'vitest'
import { countPaydays, nextOccurrence, prevOccurrence } from './dates'
import {
  accountTotals, allStatuses, monthFlow, averageNeedPerPaycheck, jarBalances, jarStatus, partsProgress,
  planAllocation, planToAllocations, splitProportional,
} from './engine'
import { lei } from './money'
import type { AppState, Jar, Transaction } from './types'

const base = { color: '#ffcd75', currency: 'RON' as const, icon: 'jar', createdAt: '2026-11-01' }
const savings: Jar = { ...base, id: 'eco', name: 'Economii', kind: 'free', amount: 0, priority: 'flexible' }
const claude: Jar = { ...base, id: 'claude', name: 'Claude', kind: 'bill', amount: lei(120), recurrence: { kind: 'monthly', dayOfMonth: 28 }, priority: 'essential' }
const trip: Jar = { ...base, id: 'trip', name: 'Trip Viena', kind: 'goal', amount: lei(1000), recurrence: { kind: 'once', date: '2027-01-25' }, priority: 'flexible' }

const WEEKLY_MON = [1]
const WEEKDAYS = [1, 2, 3, 4, 5]

function state(jars: Jar[], transactions: Transaction[] = [], paydays = WEEKLY_MON): AppState {
  return {
    version: 3,
    settings: { playerName: 'Eu', paydays, eurRate: 5, surplusJarId: 'eco', sound: false },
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
  const food: Jar = {
    ...base, id: 'food', name: 'Food', kind: 'budget', funding: 'own', amount: lei(1000),
    recurrence: { kind: 'monthly', dayOfMonth: 5 }, priority: 'important',
  }

  it('venit propriu: până la refill cere „a intrat?”, iar încasările nu-l alimentează', () => {
    const s = state([food])
    const st = jarStatus(food, s, '2026-12-08')
    expect(st.budget?.refillPending).toBe(true)
    expect(st.ideal).toBe(0)
    expect(st.dueDate).toBe('2027-01-05')
  })

  it('venit propriu: după refill, bara scade cu fiecare cheltuială', () => {
    const s = state([food], [
      { id: 'r', type: 'income', refill: true, account: 'card', date: '2026-12-05', amount: lei(1000), allocations: [{ jarId: 'food', amount: lei(1000) }] },
      { id: 'a', type: 'spend', account: 'card', date: '2026-12-06', jarId: 'food', amount: lei(150) },
      { id: 'b', type: 'spend', account: 'cash', date: '2026-12-07', jarId: 'food', amount: lei(100) },
    ])
    const st = jarStatus(food, s, '2026-12-08')
    expect(st.budget).toMatchObject({ refillPending: false, spent: lei(250), left: lei(750) })
    expect(st.progress).toBe(0.75)
  })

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
