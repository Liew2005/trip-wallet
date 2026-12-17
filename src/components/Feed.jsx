import { useMemo, useState } from 'react'
import { equivBase, expenseRate, formatMoney, curOf, poolAvgRate, sumInBase } from '../lib/balance.js'
import { receiptUrl } from '../lib/api.js'
import { CategoryTile } from './ui.jsx'

export const CATEGORIES = ['food', 'transport', 'stay', 'activities', 'shopping', 'other']

const ymd = (d) => d.toLocaleDateString('en-CA')
function dayLabel(iso) {
  const now = new Date()
  const y = new Date(now); y.setDate(now.getDate() - 1)
  if (iso === ymd(now)) return 'Today'
  if (iso === ymd(y)) return 'Yesterday'
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
}

export default function Feed({ data, base, cur, nameOf, onOpen, balances, onPool }) {
  const [who, setWho] = useState('all')
  const [cat, setCat] = useState('all')

  const inCur = useMemo(() => data.expenses.filter((e) => e.currency === cur), [data.expenses, cur])
  const list = useMemo(
    () => inCur.filter((e) => (who === 'all' || (who === 'pool' ? e.paid_by == null : e.paid_by === who)) && (cat === 'all' || e.category === cat)),
    [inCur, who, cat],
  )
  const groups = useMemo(() => {
    const g = []
    for (const e of list) {
      const last = g[g.length - 1]
      if (last && last.date === e.spent_on) last.items.push(e)
      else g.push({ date: e.spent_on, items: [e] })
    }
    return g
  }, [list])

  const foreign = cur !== base
  const poolRate = foreign ? poolAvgRate(data.contributions.filter((c) => curOf(c, base) === cur)) : null
  const inBase = foreign ? sumInBase(list, poolRate, base) : null
  const total = list.reduce((a, e) => a + e.amount_cents, 0)
  const putIn = data.contributions.filter((c) => curOf(c, base) === cur).reduce((a, c) => a + c.amount_cents, 0)
  const pct = putIn > 0 ? Math.max(0, Math.min(100, Math.round((balances.pool / putIn) * 100))) : 0

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <button onClick={onPool} className="card p-4 text-left active:scale-[0.98] transition">
          <div className="text-xs text-mute">Pool left</div>
          <div className={`num mt-1 text-3xl font-bold ${balances.pool < 0 ? 'text-coral' : balances.pool === 0 ? 'text-mute' : 'text-mint'}`}>{formatMoney(balances.pool, cur)}</div>
          <div className="mt-3 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-mint" style={{ width: `${pct}%` }} /></div>
          <div className="mt-2 text-xs text-mute">{putIn > 0 ? `of ${formatMoney(putIn, cur)}` : 'No pool yet'}</div>
        </button>
        <div className="card p-4">
          <div className="text-xs text-mute">{who === 'all' && cat === 'all' ? 'Total spent' : 'Filtered total'}</div>
          <div className="num mt-1 text-3xl font-bold">{formatMoney(total, cur)}</div>
          {inBase && inBase.total > 0 && <div className="num mt-1 text-sm font-semibold text-mute">≈ {formatMoney(inBase.total, base)}</div>}
          <div className={`${inBase && inBase.total > 0 ? 'mt-2' : 'mt-[1.65rem]'} text-xs text-mute`}>{list.length} expense{list.length === 1 ? '' : 's'}{inBase && inBase.missing > 0 ? ` · ${inBase.missing} no rate` : ''}</div>
        </div>
      </div>

      <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
        <button className={`chip ${who === 'all' ? 'chip-on' : ''}`} onClick={() => setWho('all')}>Everyone</button>
        {data.members.map((m) => <button key={m.id} className={`chip !normal-case ${who === m.id ? 'chip-on' : ''}`} onClick={() => setWho(m.id)}>{m.name}</button>)}
        <button className={`chip ${who === 'pool' ? 'chip-on' : ''}`} onClick={() => setWho('pool')}>Pool</button>
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
        <button className={`chip ${cat === 'all' ? 'chip-on' : ''}`} onClick={() => setCat('all')}>All types</button>
        {CATEGORIES.map((c) => <button key={c} className={`chip ${cat === c ? 'chip-on' : ''}`} onClick={() => setCat(c)}>{c}</button>)}
      </div>

      {list.length === 0 && (
        <div className="py-16 text-center text-mute">
          {inCur.length === 0 ? `No ${cur} expenses yet. Tap + to add one.` : 'Nothing matches this filter.'}
        </div>
      )}

      {groups.map((g) => (
        <section key={g.date} className="mt-5">
          <div className="label mb-2">{dayLabel(g.date)}</div>
          <div className="space-y-1.5">
            {g.items.map((e) => {
              return (
                <button key={e.id} onClick={() => onOpen(e)} className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface p-2.5 text-left active:scale-[0.99] transition">
                  {e.receipt_path
                    ? <img src={receiptUrl(e.receipt_path)} alt="" loading="lazy" className="h-11 w-11 flex-none rounded-2xl object-cover" />
                    : <CategoryTile category={e.category} />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[15px] font-semibold">{e.title}</div>
                    <div className={`truncate text-xs ${e.paid_by == null ? 'text-mint' : 'text-mute'}`}>
                      {e.paid_by == null ? 'Paid from pool' : `${nameOf(e.paid_by)} paid`} · split {e.splits.length}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="num text-base font-semibold">{formatMoney(e.amount_cents, e.currency)}</div>
                    {foreign && equivBase(e.amount_cents, expenseRate(e, poolRate)) != null && (
                      <div className="text-xs text-mute">≈ {formatMoney(equivBase(e.amount_cents, expenseRate(e, poolRate)), base)}</div>
                    )}
                  </div>
                </button>
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
