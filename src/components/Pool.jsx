import { useState } from 'react'
import { addContribution, deleteContribution } from '../lib/api.js'
import { equivBase, formatMoney, parseCents, curOf, poolAvgRate } from '../lib/balance.js'
import { Avatar } from './ui.jsx'

export default function Pool({ data, tripId, me, base, cur, nameOf, mutate, balances }) {
  const [who, setWho] = useState(me)
  const [amount, setAmount] = useState('')
  const [note, setNote] = useState('')
  const [rate, setRate] = useState('')
  const [busy, setBusy] = useState(false)

  const cents = parseCents(amount)
  const conts = data.contributions.filter((c) => curOf(c, base) === cur)
  const totalIn = conts.reduce((a, c) => a + c.amount_cents, 0)
  const spent = data.expenses.filter((e) => e.paid_by == null && e.currency === cur).reduce((a, e) => a + e.amount_cents, 0)
  const foreign = cur !== base
  const rateNum = parseFloat(rate.replace(',', '.'))
  const rateOk = rate.trim() === '' || rateNum > 0
  const avg = foreign ? poolAvgRate(conts) : null
  const pct = totalIn > 0 ? Math.max(0, Math.min(100, Math.round((balances.pool / totalIn) * 100))) : 0

  async function add(e) {
    e.preventDefault()
    if (!(cents > 0) || !rateOk || busy) return
    setBusy(true)
    try { await mutate(() => addContribution(tripId, who, cents, cur, note.trim() || null, foreign && rateNum > 0 ? rateNum : null)); setAmount(''); setNote(''); setRate('') } catch { /* toast shown */ }
    setBusy(false)
  }

  return (
    <div className="space-y-3">
      <div className="card p-5">
        <div className="text-sm text-mute">Pool left ({cur})</div>
        <div className={`num mt-1 text-5xl font-bold tracking-tight ${balances.pool < 0 ? 'text-coral' : 'text-mint'}`}>{formatMoney(balances.pool, cur)}</div>
        <div className="mt-4 h-2.5 rounded-full bg-line"><div className="h-2.5 rounded-full bg-mint" style={{ width: `${pct}%` }} /></div>
        <div className="mt-3 flex justify-between text-sm text-mute">
          <div>Put in <b className="font-semibold text-fg">{formatMoney(totalIn, cur)}</b></div>
          <div>Spent <b className="font-semibold text-fg">{formatMoney(spent, cur)}</b></div>
        </div>
        {avg && <div className="mt-3 text-xs text-mute">Average rate: 1 {base} = {avg.toFixed(2)} {cur}</div>}
        {balances.pool < 0 && <div className="mt-3 text-sm text-coral">The pool has paid out more than was put in. Someone should top it up.</div>}
      </div>

      <form onSubmit={add} className="card space-y-2 p-4">
        <div className="font-semibold">Add {cur} to the pool</div>
        <div className="flex gap-2">
          <select className="field !w-36" value={who} onChange={(e) => setWho(e.target.value)}>
            {data.members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
          </select>
          <input className="field" inputMode="decimal" placeholder={`Amount (${cur})`} value={amount} onChange={(e) => setAmount(e.target.value)} />
        </div>
        {foreign && (
          <div>
            <div className="flex items-center gap-2 text-sm">
              <span className="flex-none">1 {base} =</span>
              <input className="field !w-28 !py-1.5" inputMode="decimal" placeholder="rate" aria-label="Exchange rate" value={rate} onChange={(e) => setRate(e.target.value)} />
              <span className="flex-none">{cur}</span>
              <span className="ml-auto text-xs text-mute">optional</span>
            </div>
            <div className="mt-1 text-xs text-mute">
              {!rateOk ? <span className="text-coral">Enter a number, like 7.6</span>
                : rateNum > 0 && cents > 0 ? `≈ ${formatMoney(equivBase(cents, rateNum), base)} exchanged`
                : 'The rate you exchanged at. Pool expenses without their own rate use the average.'}
            </div>
          </div>
        )}
        <input className="field" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
        <button className="btn btn-primary w-full" disabled={!(cents > 0) || busy}>Add contribution</button>
      </form>

      <div className="label pt-3">Contributions</div>
      <div className="space-y-1.5">
        {conts.length === 0 && <div className="py-6 text-center text-mute">No {cur} contributions yet.</div>}
        {conts.map((c) => (
          <div key={c.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
            <Avatar members={data.members} id={c.member_id} size={36} />
            <div className="min-w-0 flex-1">
              <div className="font-semibold">{nameOf(c.member_id)}</div>
              <div className="truncate text-xs text-mute">{c.contributed_on}{c.note ? ` · ${c.note}` : ''}</div>
            </div>
            <div className="text-right">
              <div className="num font-semibold text-mint">+{formatMoney(c.amount_cents, cur)}</div>
              {Number(c.rate) > 0 && <div className="text-xs text-mute">≈ {formatMoney(equivBase(c.amount_cents, c.rate), base)}</div>}
            </div>
            <button className="text-xs text-mute underline" onClick={() => window.confirm('Remove this contribution?') && mutate(() => deleteContribution(c.id)).catch(() => {})}>Remove</button>
          </div>
        ))}
      </div>
    </div>
  )
}
