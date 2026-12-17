import { describe, it, expect } from 'vitest'
import {
  computeBalances, equivBase, poolAvgRate, expenseRate, sumInBase, totalsInBase, balancesByCurrency, currenciesUsed, suggestAll, suggestTransfers, transfersFor, splitEqual, sharesMatch, toBaseCents, parseCents, POOL,
} from './balance.js'

const members = ['A', 'B', 'C', 'D'].map((id) => ({ id }))
const ids = members.map((m) => m.id)
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0)

function exp(base_cents, paid_by, shares) {
  return { base_cents, paid_by, splits: Object.entries(shares).map(([member_id, share_cents]) => ({ member_id, share_cents })) }
}

describe('splitEqual', () => {
  it('splits evenly', () => {
    expect(splitEqual(1000, ids)).toEqual({ A: 250, B: 250, C: 250, D: 250 })
  })
  it('puts leftover cents on the payer first', () => {
    const s = splitEqual(1000, ['A', 'B', 'C'], 'C')
    expect(s).toEqual({ A: 333, B: 333, C: 334 })
    expect(sharesMatch(1000, s)).toBe(true)
  })
  it('always sums to the total', () => {
    for (let total = 1; total < 500; total += 7) {
      for (let n = 1; n <= 4; n++) {
        expect(sharesMatch(total, splitEqual(total, ids.slice(0, n)))).toBe(true)
      }
    }
  })
})

describe('computeBalances', () => {
  it('one payer, everyone shares', () => {
    const e = exp(10000, 'A', splitEqual(10000, ids, 'A'))
    const { net, pool } = computeBalances({ members, expenses: [e] })
    expect(net).toEqual({ A: 7500, B: -2500, C: -2500, D: -2500 })
    expect(pool).toBe(0)
  })

  it('left-out friend owes nothing for that expense', () => {
    const e = exp(9000, 'A', splitEqual(9000, ['A', 'B', 'C'], 'A'))
    const { net } = computeBalances({ members, expenses: [e] })
    expect(net.D).toBe(0)
    expect(net).toEqual({ A: 6000, B: -3000, C: -3000, D: 0 })
  })

  it('pool: contributions fund pool-paid expenses, leftover is owed back', () => {
    const contributions = ids.map((member_id) => ({ member_id, amount_cents: 10000 })) // 400.00 in kitty
    const e = exp(16000, POOL, splitEqual(16000, ids)) // 160.00 from kitty
    const { net, pool } = computeBalances({ members, contributions, expenses: [e] })
    expect(pool).toBe(24000)
    expect(net).toEqual({ A: 6000, B: 6000, C: 6000, D: 6000 })
    // kitty holder pays everyone 60.00
    const t = suggestTransfers({ net, pool })
    expect(t).toHaveLength(4)
    expect(t.every((x) => x.from === POOL && x.cents === 6000)).toBe(true)
  })

  it('mix of pool and out-of-pocket', () => {
    const contributions = [{ member_id: 'A', amount_cents: 20000 }, { member_id: 'B', amount_cents: 20000 }]
    const expenses = [
      exp(8000, POOL, splitEqual(8000, ids)),               // everyone's 20.00 from kitty
      exp(12000, 'C', splitEqual(12000, ids, 'C')),         // C paid 120.00, 30.00 each
    ]
    const { net, pool } = computeBalances({ members, contributions, expenses })
    expect(pool).toBe(32000)
    expect(net).toEqual({ A: 20000 - 2000 - 3000, B: 20000 - 2000 - 3000, C: 12000 - 2000 - 3000, D: -5000 })
    expect(sum(net)).toBe(pool)
  })

  it('settlement moves the right direction', () => {
    const e = exp(10000, 'A', splitEqual(10000, ids, 'A'))
    // B pays A 25.00
    const { net } = computeBalances({ members, expenses: [e], settlements: [{ from_member: 'B', to_member: 'A', amount_cents: 2500 }] })
    expect(net).toEqual({ A: 5000, B: 0, C: -2500, D: -2500 })
  })

  it('paying out of the pool via settlement', () => {
    const contributions = [{ member_id: 'A', amount_cents: 10000 }]
    const base = computeBalances({ members, contributions })
    expect(base.pool).toBe(10000)
    const after = computeBalances({ members, contributions, settlements: [{ from_member: POOL, to_member: 'A', amount_cents: 10000 }] })
    expect(after.pool).toBe(0)
    expect(after.net.A).toBe(0)
  })

  it('currency conversion rounds once', () => {
    expect(toBaseCents(100000, 0.0312)).toBe(3120)
    expect(toBaseCents(333, 0.1)).toBe(33)
  })
})

describe('suggestTransfers', () => {
  it('clears every balance', () => {
    const e1 = exp(10000, 'A', splitEqual(10000, ids, 'A'))
    const e2 = exp(4500, 'B', splitEqual(4500, ['B', 'C'], 'B'))
    const { net, pool } = computeBalances({ members, expenses: [e1, e2] })
    const transfers = suggestTransfers({ net, pool })
    const applied = computeBalances({
      members, expenses: [e1, e2],
      settlements: transfers.map((t) => ({ from_member: t.from, to_member: t.to, amount_cents: t.cents })),
    })
    expect(Object.values(applied.net).every((v) => v === 0)).toBe(true)
    expect(transfers.length).toBeLessThanOrEqual(3)
  })

  it('random trips always settle to zero with at most n transfers', () => {
    let seed = 42
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296)
    for (let trial = 0; trial < 300; trial++) {
      const expenses = []
      const contributions = []
      for (let i = 0; i < 1 + Math.floor(rnd() * 12); i++) {
        const total = 100 + Math.floor(rnd() * 50000)
        const who = ids.filter(() => rnd() > 0.35)
        const parts = who.length ? who : ['A']
        const payer = rnd() < 0.25 ? POOL : ids[Math.floor(rnd() * 4)]
        expenses.push(exp(total, payer, splitEqual(total, parts, payer)))
      }
      for (const id of ids) if (rnd() < 0.5) contributions.push({ member_id: id, amount_cents: Math.floor(rnd() * 50000) + 1 })
      const state = { members, expenses, contributions }
      const bal = computeBalances(state)
      expect(sum(bal.net)).toBe(bal.pool)
      const transfers = suggestTransfers(bal)
      expect(transfers.length).toBeLessThanOrEqual(5)
      const after = computeBalances({
        ...state,
        settlements: transfers.map((t) => ({ from_member: t.from, to_member: t.to, amount_cents: t.cents })),
      })
      expect(Object.values(after.net).every((v) => v === 0)).toBe(true)
      expect(after.pool).toBe(0)
    }
  })
})

describe('parseCents', () => {
  it('parses valid input', () => {
    expect(parseCents('12.5')).toBe(1250)
    expect(parseCents('12,50')).toBe(1250)
    expect(parseCents('0.07')).toBe(7)
    expect(parseCents('100')).toBe(10000)
  })
  it('rejects junk', () => {
    expect(parseCents('')).toBeNaN()
    expect(parseCents('abc')).toBeNaN()
    expect(parseCents('1.234')).toBeNaN()
  })
})

describe('transfersFor', () => {
  const t = [
    { from: 'B', to: 'A', cents: 2500 },
    { from: 'C', to: 'A', cents: 2500 },
    { from: 'A', to: 'D', cents: 700 },
    { from: POOL, to: 'B', cents: 900 },
  ]
  it('only owes', () => {
    const r = transfersFor(t, 'C')
    expect(r.pay).toEqual([{ from: 'C', to: 'A', cents: 2500 }])
    expect(r.receive).toEqual([])
    expect(r.payTotal).toBe(2500)
    expect(r.receiveTotal).toBe(0)
  })
  it('both pays and receives', () => {
    const r = transfersFor(t, 'A')
    expect(r.payTotal).toBe(700)
    expect(r.receiveTotal).toBe(5000)
  })
  it('pool pays you shows as receive', () => {
    const r = transfersFor(t, 'B')
    expect(r.receive).toEqual([{ from: POOL, to: 'B', cents: 900 }])
    expect(r.pay).toHaveLength(1)
  })
  it('nothing to do', () => {
    const r = transfersFor(t, 'Z')
    expect(r).toEqual({ pay: [], receive: [], payTotal: 0, receiveTotal: 0 })
  })
})

describe('per-currency ledgers (no conversion)', () => {
  const e = (cur, amount_cents, paid_by, shares) => ({
    currency: cur, amount_cents, paid_by,
    splits: Object.entries(shares).map(([member_id, share_cents]) => ({ member_id, share_cents })),
  })
  const expenses = [
    e('MYR', 4000, 'A', { A: 1000, B: 1000, C: 1000, D: 1000 }), // toll
    e('THB', 80000, 'B', { A: 20000, B: 20000, C: 20000, D: 20000 }), // thai food
    e('THB', 10000, null, { A: 2500, B: 2500, C: 2500, D: 2500 }), // paid from THB pool
  ]
  const contributions = [{ member_id: 'C', amount_cents: 50000, currency: 'THB' }]

  it('lists base currency first, then others', () => {
    expect(currenciesUsed({ expenses }, 'MYR')).toEqual(['MYR', 'THB'])
    expect(currenciesUsed({ expenses }, 'THB')).toEqual(['THB', 'MYR'])
  })
  it('keeps each currency separate and each sums to zero', () => {
    const b = balancesByCurrency({ members, expenses, contributions, base: 'MYR' })
    expect(Object.keys(b)).toEqual(['MYR', 'THB'])
    expect(b.MYR.net).toEqual({ A: 3000, B: -1000, C: -1000, D: -1000 })
    expect(b.MYR.pool).toBe(0)
    expect(b.THB.pool).toBe(40000)
    expect(sum(b.THB.net) - b.THB.pool).toBe(0)
  })
  it('treats rows without currency as base currency', () => {
    const b = balancesByCurrency({ members, expenses: [], contributions: [{ member_id: 'A', amount_cents: 500 }], base: 'MYR' })
    expect(b.MYR.pool).toBe(500)
  })
  it('settling in one currency does not touch the other', () => {
    const settlements = [{ from_member: 'B', to_member: 'A', amount_cents: 1000, currency: 'MYR' }]
    const b = balancesByCurrency({ members, expenses, contributions, settlements, base: 'MYR' })
    expect(b.MYR.net.B).toBe(0)
    expect(b.THB.net.B).toBe(80000 - 20000 - 2500)
  })
  it('suggestAll gives transfers per currency', () => {
    const all = suggestAll(balancesByCurrency({ members, expenses, contributions, base: 'MYR' }))
    expect(all.MYR.every((x) => x.to === 'A')).toBe(true)
    expect(all.THB.length).toBeGreaterThan(0)
  })
})

describe('optional exchange rates', () => {
  const sp = (o) => Object.entries(o).map(([member_id, share_cents]) => ({ member_id, share_cents }))
  it('equivBase divides by the rate and ignores bad rates', () => {
    expect(equivBase(40000, 7.6)).toBe(5263)
    expect(equivBase(40000, null)).toBeNull()
    expect(equivBase(40000, 0)).toBeNull()
    expect(equivBase(40000, '7.6')).toBe(5263)
  })
  it('poolAvgRate is weighted and skips contributions without a rate', () => {
    // RM 500 -> 3800 THB (7.6) and RM 250 -> 1750 THB (7.0)
    const r = poolAvgRate([
      { amount_cents: 380000, rate: 7.6 }, { amount_cents: 175000, rate: 7 }, { amount_cents: 99999 },
    ])
    expect(r).toBeCloseTo(555000 / 75000, 6)
    expect(poolAvgRate([{ amount_cents: 100 }])).toBeNull()
    expect(poolAvgRate([])).toBeNull()
  })
  it('expenseRate: own rate, else pool average for pool-paid only', () => {
    expect(expenseRate({ rate: 8, paid_by: 'A' }, 7)).toBe(8)
    expect(expenseRate({ paid_by: null }, 7)).toBe(7)
    expect(expenseRate({ paid_by: 'A' }, 7)).toBeNull()
  })
  it('sumInBase counts missing rates and keeps base amounts as is', () => {
    const r = sumInBase([
      { currency: 'THB', amount_cents: 7600, rate: 7.6, paid_by: 'A' },
      { currency: 'THB', amount_cents: 5000, paid_by: 'A' },
      { currency: 'MYR', amount_cents: 1000, paid_by: 'A' },
    ], null, 'MYR')
    expect(r).toEqual({ total: 2000, missing: 1 })
  })
  it('totalsInBase: whole trip and per person in MYR', () => {
    const expenses = [
      { currency: 'MYR', amount_cents: 4000, paid_by: 'A', splits: sp({ A: 1000, B: 1000, C: 1000, D: 1000 }) },
      { currency: 'THB', amount_cents: 76000, rate: 7.6, paid_by: 'B', splits: sp({ A: 19000, B: 19000, C: 19000, D: 19000 }) },
      { currency: 'THB', amount_cents: 15200, paid_by: null, splits: sp({ A: 3800, B: 3800, C: 3800, D: 3800 }) }, // pool avg
      { currency: 'THB', amount_cents: 9999, paid_by: 'C', splits: sp({ A: 9999 }) }, // no rate
    ]
    const contributions = [{ member_id: 'A', amount_cents: 380000, currency: 'THB', rate: 7.6 }]
    const r = totalsInBase({ members, expenses, contributions, base: 'MYR' })
    expect(r.total).toBe(4000 + 10000 + 2000)
    expect(r.missing).toBe(1)
    expect(r.perPerson.B).toBe(1000 + 2500 + 500)
    expect(r.perPerson.D).toBe(1000 + 2500 + 500)
  })
})
