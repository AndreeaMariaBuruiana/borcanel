import { describe, expect, it } from 'vitest'
import { nextOccurrence, prevOccurrence } from './dates'
import { allStatuses, averageNeedPerPaycheck, jarStatus, planAllocation, planToAllocations, splitProportional } from './engine'
import { lei } from './money'
import type { AppState, Jar, Transaction } from './types'

const free: Jar = { id: 'free', name: 'Liber', emoji: '🪙', kind: 'free', amount: 0, priority: 'flexible', createdAt: '2026-11-01' }
const claude: Jar = {
  id: 'claude', name: 'Claude', emoji: '🤖', kind: 'bill', amount: lei(120),
  recurrence: { kind: 'monthly', dayOfMonth: 28 }, priority: 'essential', createdAt: '2026-11-01',
}
const trip: Jar = {
  id: 'trip', name: 'Trip Viena', emoji: '✈️', kind: 'goal', amount: lei(1000),
  recurrence: { kind: 'once', date: '2027-01-25' }, priority: 'flexible', createdAt: '2026-11-01',
}

function state(jars: Jar[], transactions: Transaction[] = []): AppState {
  return { version: 1, settings: { currency: 'RON', payIntervalDays: 7, surplusJarId: 'free' }, jars: [free, ...jars], transactions }
}

describe('recurențe', () => {
  it('lunar, cu ziua 31 tăiată la sfârșitul lunii', () => {
    expect(nextOccurrence({ kind: 'monthly', dayOfMonth: 31 }, '2027-02-10')).toBe('2027-02-28')
    expect(nextOccurrence({ kind: 'monthly', dayOfMonth: 15 }, '2026-12-20')).toBe('2027-01-15')
    expect(prevOccurrence({ kind: 'monthly', dayOfMonth: 15 }, '2026-12-10')).toBe('2026-11-15')
  })
  it('săptămânal', () => {
    // 2026-11-30 e luni
    expect(nextOccurrence({ kind: 'weekly', weekday: 5 }, '2026-11-30')).toBe('2026-12-04')
    expect(prevOccurrence({ kind: 'weekly', weekday: 5 }, '2026-11-30')).toBe('2026-11-27')
  })
})

describe('starea borcanelor', () => {
  it('Claude 120 lei pe 28: luni 30 nov -> 4 încasări până pe 28 dec -> 30 lei/încasare', () => {
    // scadența din noiembrie a fost plătită
    const s = state([claude], [
      { id: 'i', type: 'income', date: '2026-11-21', amount: lei(500), allocations: [{ jarId: 'claude', amount: lei(120) }] },
      { id: 'p', type: 'spend', date: '2026-11-28', jarId: 'claude', amount: lei(120), billDue: '2026-11-28' },
    ])
    const st = jarStatus(claude, s, '2026-11-30')
    expect(st.dueDate).toBe('2026-12-28')
    expect(st.paychecksLeft).toBe(4)
    expect(st.ideal).toBe(lei(30))
  })

  it('factură plătită din borcan gol => deficitul se recuperează din următoarele încasări', () => {
    const s = state([claude], [{ id: 'p', type: 'spend', date: '2026-11-28', jarId: 'claude', amount: lei(120), billDue: '2026-11-28' }])
    expect(jarStatus(claude, s, '2026-11-30').remaining).toBe(lei(240))
  })

  it('factură neplătită și trecută => restanță, cere tot acum', () => {
    const st = jarStatus(claude, state([claude]), '2026-11-30')
    expect(st.overdue).toBe(true)
    expect(st.ideal).toBe(lei(120))
  })

  it('banii deja strânși scad din ce mai trebuie', () => {
    const s = state([claude], [
      { id: 'p', type: 'spend', date: '2026-11-28', jarId: 'claude', amount: 0, billDue: '2026-11-28' },
      { id: 'a', type: 'adjust', date: '2026-11-29', jarId: 'claude', amount: lei(60) },
    ])
    expect(jarStatus(claude, s, '2026-11-30').ideal).toBe(lei(15))
  })

  it('obiectiv: 1000 lei până pe 25 ian, din 30 nov -> 8 încasări -> 125 lei', () => {
    const st = jarStatus(trip, state([trip]), '2026-11-30')
    expect(st.paychecksLeft).toBe(8)
    expect(st.ideal).toBe(lei(125))
  })

  it('buget lunar: ce s-a alocat deja în perioada curentă nu se mai cere', () => {
    const food: Jar = {
      id: 'food', name: 'Mâncare', emoji: '🛒', kind: 'budget', amount: lei(1200),
      recurrence: { kind: 'monthly', dayOfMonth: 1 }, priority: 'essential', createdAt: '2026-10-01',
    }
    const s = state([food], [
      { id: 'i', type: 'income', date: '2026-12-01', amount: lei(600), allocations: [{ jarId: 'food', amount: lei(400) }] },
      { id: 'x', type: 'spend', date: '2026-12-02', jarId: 'food', amount: lei(350) }, // cheltuitul nu re-umple bugetul
    ])
    const st = jarStatus(food, s, '2026-12-08')
    expect(st.remaining).toBe(lei(800))
    expect(st.paychecksLeft).toBe(4) // 8, 15, 22, 29 dec
    expect(st.ideal).toBe(lei(200))
  })
})

describe('împărțirea venitului', () => {
  const paid: Transaction = { id: 'p', type: 'spend', date: '2026-11-28', jarId: 'claude', amount: 0, billDue: '2026-11-28' }

  it('venit suficient: fiecare își ia partea, restul e liber', () => {
    const s = state([claude, trip], [paid])
    const plan = planAllocation(lei(500), allStatuses(s, '2026-11-30'), s.settings)
    const by = Object.fromEntries(plan.lines.map((l) => [l.jarId, l.amount]))
    expect(by.claude).toBe(lei(30))
    expect(by.trip).toBe(lei(125))
    expect(by.free).toBe(lei(345))
    expect(plan.shortfall).toBe(0)
  })

  it('săptămână slabă: esențialele primele, obiectivele primesc ce rămâne', () => {
    const s = state([claude, trip], [paid])
    const plan = planAllocation(lei(100), allStatuses(s, '2026-11-30'), s.settings)
    const by = Object.fromEntries(plan.lines.map((l) => [l.jarId, l.amount]))
    expect(by.claude).toBe(lei(30))
    expect(by.trip).toBe(lei(70))
    expect(plan.surplus).toBe(0)
    expect(plan.shortfall).toBe(lei(55))
  })

  it('după o săptămână slabă, borcanul rămas în urmă cere mai mult', () => {
    const s = state([claude, trip], [paid])
    const plan = planAllocation(lei(100), allStatuses(s, '2026-11-30'), s.settings)
    s.transactions.push({ id: 'i', type: 'income', date: '2026-11-30', amount: lei(100), allocations: planToAllocations(plan) })
    const next = jarStatus(trip, s, '2026-12-07')
    expect(next.remaining).toBe(lei(930))
    expect(next.ideal).toBe(lei(132.86)) // 930 / 7 = 132,857… -> rotunjit în sus la ban
  })

  it('suma alocată e mereu exact venitul', () => {
    const s = state([claude, trip], [paid])
    for (const inc of [1, 999, lei(37.37), lei(155), lei(2000)]) {
      const plan = planAllocation(inc, allStatuses(s, '2026-11-30'), s.settings)
      expect(plan.lines.reduce((a, l) => a + l.amount, 0)).toBe(inc)
    }
  })

  it('împărțirea proporțională nu pierde bani', () => {
    expect(splitProportional(100, [1, 1, 1])).toEqual([34, 33, 33])
  })

  it('medie necesară pe săptămână: Claude 120/lună ≈ 27,6 lei', () => {
    const s = state([claude], [paid])
    expect(averageNeedPerPaycheck(allStatuses(s, '2026-11-30'), s.settings)).toBe(2760)
  })
})
