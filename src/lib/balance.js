// Pure balance logic. All money is integer cents in the trip's base currency.
// `null` as a party id means the pool (kitty cash).

export const POOL = null

export function toBaseCents(amountCents, fxRate = 1) {
  return Math.round(amountCents * fxRate)
}

/** Split `total` equally among memberIds; leftover cents go to `remainderTo` (the payer) if included, else first member. */
export function splitEqual(total, memberIds, remainderTo = null) {
  const n = memberIds.length
  if (n === 0) return {}
  const base = Math.floor(total / n)
  let rest = total - base * n
  const shares = Object.fromEntries(memberIds.map((id) => [id, base]))
  const order = memberIds.includes(remainderTo)
    ? [remainderTo, ...memberIds.filter((id) => id !== remainderTo)]
    : memberIds
  for (let i = 0; rest > 0; i = (i + 1) % order.length, rest--) shares[order[i]] += 1
  return shares
}

/** Check custom shares add up exactly to the total. */
export function sharesMatch(total, shares) {
  return Object.values(shares).reduce((a, b) => a + b, 0) === total
}

/**
 * net[id] > 0: the group owes them. net[id] < 0: they owe the group.
 * The pool is a pseudo account: net = -(contributions - pool-paid expenses),
 * so the sum of every net is always 0.
 *
 * expenses: [{ base_cents, paid_by | null, splits: [{member_id, share_cents}] }]
 * contributions: [{member_id, amount_cents}]
 * settlements: [{from_member | null, to_member | null, amount_cents}]
 */
export function computeBalances({ members, expenses = [], contributions = [], settlements = [] }) {
  const net = Object.fromEntries(members.map((m) => [m.id, 0]))
  let pool = 0

  for (const e of expenses) {
    if (e.paid_by == null) pool -= e.base_cents
    else net[e.paid_by] = (net[e.paid_by] ?? 0) + e.base_cents
    for (const s of e.splits ?? []) net[s.member_id] = (net[s.member_id] ?? 0) - s.share_cents
  }
  for (const c of contributions) {
    net[c.member_id] = (net[c.member_id] ?? 0) + c.amount_cents
    pool += c.amount_cents
  }
  // A settlement is a real payment: payer's net goes up (owes less), receiver's goes down.
  for (const s of settlements) {
    if (s.from_member == null) pool -= s.amount_cents
    else net[s.from_member] = (net[s.from_member] ?? 0) + s.amount_cents
    if (s.to_member == null) pool += s.amount_cents
    else net[s.to_member] = (net[s.to_member] ?? 0) - s.amount_cents
  }
  // Pool leftover is cash somebody holds: it is owed out to contributors.
  return { net, pool }
}

/** Currency of a row; contributions/settlements saved before multi-currency have none, so they belong to the base currency. */
export const curOf = (row, base) => row.currency || base

/** Currencies in use: base first, then any others in order of first appearance. */
export function currenciesUsed({ expenses = [], contributions = [], settlements = [] }, base = 'MYR') {
  const seen = [base]
  for (const row of [...expenses, ...contributions, ...settlements]) {
    const c = curOf(row, base)
    if (!seen.includes(c)) seen.push(c)
  }
  return seen
}

/**
 * One independent ledger per currency, no conversion anywhere.
 * An expense's amount and splits are in its own currency (amount_cents).
 * Returns { MYR: {net, pool}, THB: {net, pool}, ... } for every currency in use.
 */
export function balancesByCurrency({ members, expenses = [], contributions = [], settlements = [], base = 'MYR', extra = [] }) {
  const list = currenciesUsed({ expenses, contributions, settlements }, base)
  for (const c of extra) if (!list.includes(c)) list.push(c)
  const out = {}
  for (const cur of list) {
    out[cur] = computeBalances({
      members,
      expenses: expenses.filter((e) => curOf(e, base) === cur).map((e) => ({ ...e, base_cents: e.amount_cents })),
      contributions: contributions.filter((c) => curOf(c, base) === cur),
      settlements: settlements.filter((s) => curOf(s, base) === cur),
    })
  }
  return out
}

/** Suggested transfers for every currency: { MYR: [...], THB: [...] }. */
export function suggestAll(books) {
  return Object.fromEntries(Object.entries(books).map(([cur, b]) => [cur, suggestTransfers(b)]))
}

// ---- Optional exchange rates (informational only; ledgers and settling stay per currency) ----
// A rate means "1 base currency = rate units of the foreign currency" (e.g. 1 MYR = 7.6 THB).

/** Base-currency value of a foreign amount at a rate; null when there is no usable rate. */
export function equivBase(cents, rate) {
  const r = Number(rate)
  return r > 0 ? Math.round(cents / r) : null
}

/** Average rate the pool money was bought at (foreign contributed / base value of it); null if no contribution has a rate. */
export function poolAvgRate(contribs = []) {
  let foreign = 0
  let baseValue = 0
  for (const c of contribs) {
    const r = Number(c.rate)
    if (!(r > 0)) continue
    foreign += c.amount_cents
    baseValue += c.amount_cents / r
  }
  return foreign > 0 && baseValue > 0 ? foreign / baseValue : null
}

/** An expense's own rate, else (pool-paid only) the pool's average rate, else null. */
export function expenseRate(e, poolRate = null) {
  const own = Number(e.rate)
  if (own > 0) return own
  return e.paid_by == null && poolRate > 0 ? poolRate : null
}

/** Sum expenses of ONE currency in base currency. `missing` counts expenses with no usable rate (left out of the total). */
export function sumInBase(expenses, poolRate, base) {
  let total = 0
  let missing = 0
  for (const e of expenses) {
    if (e.currency === base) { total += e.amount_cents; continue }
    const v = equivBase(e.amount_cents, expenseRate(e, poolRate))
    if (v == null) missing++
    else total += v
  }
  return { total, missing }
}

/**
 * Whole trip in base currency: base-currency expenses plus foreign ones that have a rate.
 * perPerson[memberId] is each person's share converted the same way.
 */
export function totalsInBase({ members, expenses = [], contributions = [], base = 'MYR' }) {
  const perPerson = Object.fromEntries(members.map((m) => [m.id, 0]))
  const poolRates = {}
  for (const e of expenses) {
    if (e.currency !== base && !(e.currency in poolRates)) {
      poolRates[e.currency] = poolAvgRate(contributions.filter((c) => curOf(c, base) === e.currency))
    }
  }
  let total = 0
  let missing = 0
  for (const e of expenses) {
    const rate = e.currency === base ? 1 : expenseRate(e, poolRates[e.currency])
    if (!(rate > 0)) { missing++; continue }
    total += e.currency === base ? e.amount_cents : Math.round(e.amount_cents / rate)
    for (const sp of e.splits ?? []) {
      perPerson[sp.member_id] = (perPerson[sp.member_id] ?? 0) + (e.currency === base ? sp.share_cents : Math.round(sp.share_cents / rate))
    }
  }
  return { total, missing, perPerson }
}

/** Fewest-transfers settlement: repeatedly match the biggest debtor with the biggest creditor. */
export function suggestTransfers({ net, pool = 0 }) {
  const parties = Object.entries(net).map(([id, cents]) => ({ id, cents }))
  // The pool holds `pool` cents of cash: it owes that out (or is owed, if overspent).
  if (pool !== 0) parties.push({ id: POOL, cents: -pool })

  const cmp = (a, b) => String(a.id).localeCompare(String(b.id))
  const debtors = parties.filter((p) => p.cents < 0).map((p) => ({ ...p })).sort(cmp)
  const creditors = parties.filter((p) => p.cents > 0).map((p) => ({ ...p })).sort(cmp)
  const out = []
  while (debtors.length && creditors.length) {
    debtors.sort((a, b) => a.cents - b.cents || cmp(a, b))
    creditors.sort((a, b) => b.cents - a.cents || cmp(a, b))
    const d = debtors[0]
    const c = creditors[0]
    const amt = Math.min(-d.cents, c.cents)
    out.push({ from: d.id, to: c.id, cents: amt })
    d.cents += amt
    c.cents -= amt
    if (d.cents === 0) debtors.shift()
    if (c.cents === 0) creditors.shift()
  }
  return out
}

/** Split suggested transfers into what `memberId` pays and what they receive, with totals. */
export function transfersFor(transfers, memberId) {
  const pay = transfers.filter((t) => t.from === memberId)
  const receive = transfers.filter((t) => t.to === memberId)
  const sum = (l) => l.reduce((a, t) => a + t.cents, 0)
  return { pay, receive, payTotal: sum(pay), receiveTotal: sum(receive) }
}

const SYMBOLS = { THB: '฿', MYR: 'RM', USD: '$', SGD: 'S$', JPY: '¥', CNY: '¥', EUR: '€', KRW: '₩', IDR: 'Rp', VND: '₫', TWD: 'NT$', HKD: 'HK$' }

/** "฿1,280", "RM 25.50": symbol first, decimals only when needed. */
export function formatMoney(cents, currency = 'MYR') {
  const sign = cents < 0 ? '-' : ''
  const abs = Math.abs(cents)
  const whole = abs % 100 === 0
  const v = (abs / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })
  const sym = SYMBOLS[currency] ?? currency
  return `${sign}${sym}${sym.length > 1 ? ' ' : ''}${v}`
}

/** Parse "12.5" / "12,50" into cents; returns NaN when invalid. */
export function parseCents(input) {
  const s = String(input).trim().replace(',', '.')
  if (!/^\d*\.?\d{0,2}$/.test(s) || s === '' || s === '.') return NaN
  return Math.round(parseFloat(s) * 100)
}
