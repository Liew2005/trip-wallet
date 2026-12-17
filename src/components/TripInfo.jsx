import { useState } from 'react'
import { addMember } from '../lib/api.js'
import { equivBase, expenseRate, formatMoney, curOf, poolAvgRate, totalsInBase } from '../lib/balance.js'

const csvCell = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`

export default function TripInfo({ data, tripId, me, base, currencies, nameOf, chooseMe, reload, setToast }) {
  const [name, setName] = useState('')
  const link = `${window.location.origin}${window.location.pathname}#/t/${tripId}`

  async function share() {
    try {
      if (navigator.share) await navigator.share({ title: data.trip.name, text: `Join our trip on Trip Wallet: ${data.trip.name}`, url: link })
      else { await navigator.clipboard.writeText(link); setToast('Link copied') }
    } catch { /* user cancelled */ }
  }

  async function add(e) {
    e.preventDefault()
    const n = name.trim()
    if (!n) return
    if (data.members.some((m) => m.name.toLowerCase() === n.toLowerCase())) { setToast('That name is already in the trip'); return }
    try { await addMember(tripId, n); setName(''); await reload() } catch (er) { setToast(er.message) }
  }

  function exportCsv() {
    const poolRateOf = (c) => (c === base ? null : poolAvgRate(data.contributions.filter((x) => curOf(x, base) === c)))
    const head = ['date', 'title', 'category', 'paid_by', 'amount', 'currency', `rate_1${base}`, `amount_${base}_equiv`, 'split', 'note', 'receipt']
    const rows = data.expenses.map((e) => [
      e.spent_on, e.title, e.category, e.paid_by == null ? 'Pool' : nameOf(e.paid_by),
      (e.amount_cents / 100).toFixed(2), e.currency,
      Number(e.rate) > 0 ? Number(e.rate) : '',
      e.currency === base ? (e.amount_cents / 100).toFixed(2) : (() => { const v = equivBase(e.amount_cents, expenseRate(e, poolRateOf(e.currency))); return v == null ? '' : (v / 100).toFixed(2) })(),
      e.splits.map((s) => `${nameOf(s.member_id)}:${(s.share_cents / 100).toFixed(2)}`).join(' | '),
      e.note ?? '', e.receipt_path ? 'yes' : '',
    ])
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(',')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
    a.download = `${data.trip.name.replace(/[^\w-]+/g, '_')}.csv`
    a.click()
  }

  const inBase = totalsInBase({ members: data.members, expenses: data.expenses, contributions: data.contributions, base })
  const hasForeign = currencies.some((c) => c !== base)
  const totals = currencies.map((c) => [c, data.expenses.filter((e) => e.currency === c).reduce((a, e) => a + e.amount_cents, 0)])

  return (
    <div className="space-y-4">
      <section className="card space-y-2 p-4">
        <div className="font-semibold">Invite friends</div>
        <p className="text-sm text-mute">Anyone with this link can view and edit this trip. Send it to the group chat.</p>
        <div className="break-all rounded-lg bg-raised p-2 text-xs">{link}</div>
        <button className="btn btn-primary w-full" onClick={share}>{navigator.share ? 'Share link' : 'Copy link'}</button>
      </section>

      <section className="card space-y-2 p-4">
        <div className="font-semibold">People</div>
        {data.members.map((m) => (
          <div key={m.id} className="flex items-center justify-between">
            <span>{m.name}</span>
            {m.id === me ? <span className="text-xs text-mint">this is you</span>
              : <button className="text-sm text-mute underline" onClick={() => chooseMe(m.id)}>I'm {m.name}</button>}
          </div>
        ))}
        <form onSubmit={add} className="flex gap-2 pt-1">
          <input className="field" placeholder="Add a person" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn btn-ghost">Add</button>
        </form>
      </section>

      <section className="card space-y-2 p-4">
        <div className="font-semibold">Summary</div>
        <div className="text-sm text-mute">{data.expenses.length} expenses</div>
        {totals.map(([c, t]) => <div key={c} className="flex justify-between text-sm"><span className="text-mute">Total {c}</span><b className="num">{formatMoney(t, c)}</b></div>)}
        {hasForeign && (
          <div className="mt-1 space-y-1.5 border-t border-line pt-3">
            <div className="flex justify-between text-sm"><span className="font-semibold">Whole trip in {base}</span><b className="num text-mint">{formatMoney(inBase.total, base)}</b></div>
            {inBase.missing > 0 && <div className="text-xs text-amber">{inBase.missing} expense{inBase.missing === 1 ? ' has' : 's have'} no rate and {inBase.missing === 1 ? "isn't" : "aren't"} included. Add a rate to the expense or to the pool money.</div>}
            <div className="label pt-2">Per person in {base}</div>
            {data.members.map((m) => (
              <div key={m.id} className="flex justify-between text-sm"><span className="text-mute">{m.name}</span><b className="num">{formatMoney(inBase.perPerson[m.id] ?? 0, base)}</b></div>
            ))}
          </div>
        )}
        <button className="btn btn-ghost w-full" onClick={exportCsv}>Download CSV</button>
      </section>
    </div>
  )
}
