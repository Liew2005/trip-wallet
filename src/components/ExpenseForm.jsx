import { useMemo, useRef, useState } from 'react'
import { equivBase, formatMoney, parseCents, poolAvgRate, curOf, sharesMatch, splitEqual } from '../lib/balance.js'
import { deleteExpense, receiptUrl, removeReceipt, saveExpense, uploadReceipt } from '../lib/api.js'
import { CATEGORIES } from './Feed.jsx'
import { Avatar } from './ui.jsx'

import { CURRENCIES } from './ui.jsx'
const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const lsSet = (k, v) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } }
const today = () => new Date().toLocaleDateString('en-CA') // yyyy-mm-dd in local time

export default function ExpenseForm({ data, tripId, me, base, cur, expense, mutate, onClose, books, setCur }) {
  const editing = Boolean(expense)
  const memberIds = data.members.map((m) => m.id)

  const initialParticipants = expense ? expense.splits.map((s) => s.member_id) : memberIds
  const initialEqual = useMemo(() => {
    if (!expense) return true
    const eq = splitEqual(expense.amount_cents, expense.splits.map((s) => s.member_id), expense.paid_by)
    return expense.splits.every((s) => eq[s.member_id] === s.share_cents)
  }, [expense])

  const [title, setTitle] = useState(expense?.title ?? '')
  const [amount, setAmount] = useState(expense ? (expense.amount_cents / 100).toFixed(2) : '')
  const [currency, setCurrency] = useState(expense?.currency ?? cur)
  const [rate, setRate] = useState(expense?.rate ? String(Number(expense.rate)) : '')
  const [method, setMethod] = useState(expense ? (expense.paid_by == null ? 'pool' : 'friend') : lsGet(`tw:method:${tripId}`, 'friend'))
  const [friend, setFriend] = useState(expense?.paid_by ?? me)
  const [date, setDate] = useState(expense?.spent_on ?? today())
  const [category, setCategory] = useState(expense?.category ?? 'food')
  const [note, setNote] = useState(expense?.note ?? '')
  const [who, setWho] = useState(new Set(initialParticipants))
  const [custom, setCustom] = useState(!initialEqual)
  const [customVals, setCustomVals] = useState(
    Object.fromEntries((expense?.splits ?? []).map((s) => [s.member_id, (s.share_cents / 100).toFixed(2)])),
  )
  const [receiptPath, setReceiptPath] = useState(expense?.receipt_path ?? null)
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const fileRef = useRef(null)
  const camRef = useRef(null)

  // No conversion: every currency is its own ledger. The amount is stored as typed.
  const ccy = currency.trim().toUpperCase() || cur
  const amountCents = parseCents(amount)
  const baseCents = Number.isFinite(amountCents) ? amountCents : NaN
  // Optional transaction rate: 1 base currency (MYR) = `rate` units of this currency. Informational only.
  const foreign = ccy !== base
  const rateNum = parseFloat(String(rate).replace(',', '.'))
  const rateText = String(rate).trim()
  const rateOk = !foreign || rateText === '' || rateNum > 0
  const lastRate = foreign ? lsGet(`tw:rate:${tripId}:${ccy}`, '') : ''
  const equiv = foreign && rateNum > 0 && Number.isFinite(amountCents) ? equivBase(amountCents, rateNum) : null
  const poolRate = foreign ? poolAvgRate(data.contributions.filter((c) => curOf(c, base) === ccy)) : null
  const payerId = method === 'pool' ? null : friend
  const participants = memberIds.filter((id) => who.has(id))
  const poolNow = (books?.[ccy]?.pool ?? 0) + (expense && expense.paid_by == null && expense.currency === ccy ? expense.amount_cents : 0)
  const poolAfter = poolNow - (Number.isFinite(baseCents) ? baseCents : 0)

  const shares = useMemo(() => {
    if (!Number.isFinite(baseCents) || participants.length === 0) return null
    if (!custom) return splitEqual(baseCents, participants, payerId)
    const m = {}
    for (const id of participants) {
      const c = parseCents(customVals[id] ?? '0')
      m[id] = Number.isFinite(c) ? c : 0
    }
    return m
  }, [baseCents, participants.join(), custom, customVals, payerId])

  const customSum = custom && shares ? Object.values(shares).reduce((a, b) => a + b, 0) : 0
  const customOk = !custom || (shares && sharesMatch(baseCents, shares))
  const valid = title.trim() && Number.isFinite(amountCents) && amountCents > 0 && baseCents > 0 && shares && customOk && ccy.length === 3 && rateOk

  function pickFile(f) {
    if (!f) return
    setFile(f)
    setPreview(URL.createObjectURL(f))
  }

  function toggle(id) {
    const n = new Set(who)
    n.has(id) ? n.delete(id) : n.add(id)
    setWho(n)
  }

  async function submit(e) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true); setErr('')
    try {
      let path = receiptPath
      const oldPath = expense?.receipt_path
      if (file) path = await uploadReceipt(tripId, file)
      const cu = ccy
      const fields = {
        title: title.trim(), amount_cents: amountCents, currency: cu, fx_rate: 1,
        base_cents: amountCents, paid_by: payerId, category, spent_on: date, note: note.trim() || null, receipt_path: path,
        ...(foreign && rateNum > 0 ? { rate: rateNum } : editing && expense.rate ? { rate: null } : {}),
        ...(editing ? {} : { created_by: me }),
      }
      await mutate(() => saveExpense({ tripId, id: expense?.id, fields, shares }))
      if (oldPath && oldPath !== path) removeReceipt(oldPath)
      lsSet(`tw:method:${tripId}`, method)
      if (foreign && rateNum > 0) lsSet(`tw:rate:${tripId}:${cu}`, String(rateNum))
      setCur?.(cu)
      onClose()
    } catch (er) {
      setErr(er.message); setBusy(false)
    }
  }

  async function remove() {
    if (!window.confirm('Delete this expense? Balances will update.')) return
    setBusy(true)
    try { await mutate(() => deleteExpense(expense)); onClose() } catch (er) { setErr(er.message); setBusy(false) }
  }

  const shownReceipt = preview || receiptUrl(receiptPath)
  const symbol = formatMoney(0, ccy).replace(/0$/, '').trim()

  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-ink" role="dialog" aria-label={editing ? 'Edit expense' : 'New expense'}>
      <form onSubmit={submit} className="flex h-full w-full max-w-lg flex-col">
        <div className="safe-t flex items-center justify-between px-5 pb-1 pt-5">
          <h2 className="num text-[22px] font-semibold">{editing ? 'Edit expense' : 'New expense'}</h2>
          <button type="button" onClick={onClose} className="text-sm text-mute">Close</button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto px-5 pb-6 pt-3">
          <div>
            <div className="text-xs text-mute">Amount</div>
            <div className="mt-1 flex items-center gap-3">
              <span className="num flex-none text-3xl font-bold text-mute">{symbol}</span>
              <input className="num min-w-0 flex-1 bg-transparent text-4xl font-bold tracking-tight text-fg outline-none placeholder:text-line"
                inputMode="decimal" placeholder="0.00" aria-label="Amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
              <input className="w-[4.75rem] flex-none rounded-full bg-raised px-2 py-2 text-center text-sm font-semibold uppercase text-fg outline-none" list="cur2" value={currency} maxLength={3} aria-label="Currency"
                onChange={(e) => { setCurrency(e.target.value.toUpperCase()); setRate('') }} />
              <datalist id="cur2">{[...new Set([cur, ...Object.keys(books ?? {}), ...CURRENCIES])].map((c) => <option key={c} value={c} />)}</datalist>
            </div>
          </div>

          <input className="field" placeholder="What was it? (e.g. Dinner at night market)" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus={!editing} />

          {foreign && (
            <div className="card p-3.5">
              <div className="flex items-center gap-2 text-sm">
                <span className="flex-none">1 {base} =</span>
                <input className="field !w-28 !py-1.5" inputMode="decimal" placeholder="rate" aria-label="Exchange rate" value={rate} onChange={(e) => setRate(e.target.value)} />
                <span className="flex-none">{ccy}</span>
                <span className="ml-auto text-xs text-mute">optional</span>
              </div>
              <div className="mt-1.5 text-xs text-mute">
                {!rateOk ? <span className="text-coral">Enter a number, like 7.6</span>
                  : equiv != null ? `≈ ${formatMoney(equiv, base)}`
                  : method === 'pool' && poolRate ? `No rate: counts at the pool's average, 1 ${base} = ${poolRate.toFixed(2)} ${ccy}`
                  : 'The rate you paid or exchanged at. Only used to total the trip back in ' + base + '.'}
              </div>
              {lastRate && rateText !== lastRate && (
                <button type="button" className="chip mt-2" onClick={() => setRate(lastRate)}>Use last rate {lastRate}</button>
              )}
            </div>
          )}

          <div className="card space-y-3 p-3.5">
            <div className="text-sm font-semibold text-mute">Paid with</div>
            <div className="grid grid-cols-2 gap-1 rounded-2xl bg-ink p-1 text-sm font-semibold">
              <button type="button" onClick={() => setMethod('pool')} className={`rounded-xl py-2.5 ${method === 'pool' ? 'bg-mint text-ink' : 'text-mute'}`}>Pool money</button>
              <button type="button" onClick={() => setMethod('friend')} className={`rounded-xl py-2.5 ${method === 'friend' ? 'bg-mint text-ink' : 'text-mute'}`}>A friend paid</button>
            </div>
            {method === 'friend' ? (
              <select className="field" value={friend} onChange={(e) => setFriend(e.target.value)} aria-label="Who paid">
                {data.members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === me ? ' (you)' : ''}</option>)}
              </select>
            ) : (
              <div className="text-sm text-mute">
                Pool left {formatMoney(poolNow, ccy)}
                {Number.isFinite(baseCents) && (
                  <span className={`font-semibold ${poolAfter < 0 ? 'text-coral' : 'text-mint'}`}> → after this {formatMoney(poolAfter, ccy)}</span>
                )}
                {poolAfter < 0 && Number.isFinite(baseCents) && <div className="mt-1 text-coral">Pool doesn't have enough. Someone should top it up.</div>}
              </div>
            )}
            <div>
              <label className="text-xs text-mute" htmlFor="spent-on">Date</label>
              <input id="spent-on" type="date" className="field mt-1" value={date} onChange={(e) => setDate(e.target.value)} />
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {CATEGORIES.map((c) => (
              <button type="button" key={c} onClick={() => setCategory(c)} className={`chip ${category === c ? 'chip-on' : ''}`}>{c}</button>
            ))}
          </div>

          <div className="card p-3.5">
            <div className="mb-1 flex items-center justify-between">
              <div className="text-sm font-semibold text-mute">Split between</div>
              <div className="flex rounded-xl bg-ink p-0.5 text-xs font-semibold">
                <button type="button" onClick={() => setCustom(false)} className={`rounded-lg px-3 py-1.5 ${!custom ? 'bg-raised text-fg' : 'text-mute'}`}>Equal</button>
                <button type="button" onClick={() => setCustom(true)} className={`rounded-lg px-3 py-1.5 ${custom ? 'bg-raised text-fg' : 'text-mute'}`}>Custom</button>
              </div>
            </div>
            <div>
              {data.members.map((m) => (
                <div key={m.id} className="flex min-h-[2.75rem] items-center gap-3">
                  <label className="flex flex-1 cursor-pointer items-center gap-3">
                    <input type="checkbox" className="h-5 w-5 accent-[#3ddc97]" checked={who.has(m.id)} onChange={() => toggle(m.id)} />
                    <Avatar members={data.members} id={m.id} size={28} />
                    <span className="text-[15px]">{m.name}</span>
                  </label>
                  {who.has(m.id) && (custom
                    ? <input className="field !w-28 !rounded-xl !py-1.5 text-right" inputMode="decimal" aria-label={`${m.name} share`} value={customVals[m.id] ?? ''}
                        onChange={(e) => setCustomVals({ ...customVals, [m.id]: e.target.value })} placeholder="0.00" />
                    : <span className="num text-[15px] font-semibold">{shares && Number.isFinite(baseCents) ? formatMoney(shares[m.id] ?? 0, ccy) : ''}</span>)}
                </div>
              ))}
            </div>
            {custom && Number.isFinite(baseCents) && (
              <div className={`mt-2 text-sm ${customOk ? 'text-mint' : 'text-coral'}`}>
                {customOk ? 'Adds up.' : `Entered ${formatMoney(customSum, ccy)} of ${formatMoney(baseCents, ccy)} (${formatMoney(baseCents - customSum, ccy)} left)`}
              </div>
            )}
            {participants.length === 0 && <div className="mt-2 text-sm text-coral">Pick at least one person.</div>}
          </div>

          <div>
            {shownReceipt && <img src={shownReceipt} alt="Receipt" className="mb-2 max-h-72 w-full rounded-2xl bg-surface object-contain" />}
            <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" aria-label="Take receipt photo" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
            <input ref={fileRef} type="file" accept="image/*" className="hidden" aria-label="Choose receipt from gallery" onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = '' }} />
            <div className="flex gap-2">
              <button type="button" onClick={() => camRef.current?.click()}
                className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[#3a4347] text-sm font-medium text-mute">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l1.5-2h7L17 8h3v11H4zM12 16.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z" /></svg>
                Take photo
              </button>
              <button type="button" onClick={() => fileRef.current?.click()}
                className="flex h-14 flex-1 items-center justify-center gap-2 rounded-2xl border-[1.5px] border-dashed border-[#3a4347] text-sm font-medium text-mute">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 5h16v14H4zM4 16l4.5-4.5 3.5 3.5 3-3 5 5M9 9.5h.01" /></svg>
                From gallery
              </button>
              {shownReceipt && <button type="button" className="btn btn-ghost !px-4 text-sm" onClick={() => { setFile(null); setPreview(null); setReceiptPath(null) }}>Remove</button>}
            </div>
          </div>

          <input className="field" placeholder="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          {err && <p className="text-sm text-coral">{err}</p>}
        </div>

        <div className="safe-b flex gap-2 border-t border-line bg-[#0f1214] px-5 pt-3">
          {editing && <button type="button" onClick={remove} className="btn bg-coral/15 text-coral" disabled={busy}>Delete</button>}
          <button className="btn btn-primary h-14 flex-1 text-base" disabled={!valid || busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Add expense'}</button>
        </div>
      </form>
    </div>
  )
}
