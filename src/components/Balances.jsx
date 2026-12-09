import { useMemo, useState } from 'react'
import { suggestTransfers, transfersFor, formatMoney, curOf } from '../lib/balance.js'
import { addSettlement, deleteSettlement } from '../lib/api.js'
import { Avatar } from './ui.jsx'

export default function Balances({ data, tripId, me, base, cur, nameOf, mutate, balances, books, setCur }) {
  const [view, setView] = useState('me')
  const [busy, setBusy] = useState(null)
  const transfers = useMemo(() => suggestTransfers(balances), [balances])
  const mine = useMemo(() => transfersFor(transfers, me), [transfers, me])
  const label = (id) => (id == null ? 'Pool' : nameOf(id))
  // Only this currency's rows: every currency is settled on its own.
  const exps = data.expenses.filter((e) => e.currency === cur)
  const conts = data.contributions.filter((c) => curOf(c, base) === cur)
  const sets = data.settlements.filter((s) => curOf(s, base) === cur)
  const others = Object.entries(books ?? {}).filter(([c, b]) => c !== cur && ((b.net[me] ?? 0) !== 0))

  async function markDone(t, key) {
    setBusy(key)
    try { await mutate(() => addSettlement(tripId, t.from, t.to, t.cents, cur)) } catch { /* toast shown */ }
    setBusy(null)
  }

  const net = balances.net[me] ?? 0
  const sum = (a) => a.reduce((x, y) => x + y, 0)
  const myShare = sum(exps.flatMap((e) => e.splits.filter((s) => s.member_id === me).map((s) => s.share_cents)))
  const myPool = sum(conts.filter((c) => c.member_id === me).map((c) => c.amount_cents))
  const myPaid = sum(exps.filter((e) => e.paid_by === me).map((e) => e.amount_cents))
  const myPayments = sum(sets.filter((s) => s.from_member === me).map((s) => s.amount_cents))
    - sum(sets.filter((s) => s.to_member === me).map((s) => s.amount_cents))
  const mySettlements = sets.filter((s) => s.from_member === me || s.to_member === me)
  const shown = view === 'me' ? mySettlements : sets

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-1 rounded-2xl border border-line bg-surface p-1 text-sm font-semibold">
        <button onClick={() => setView('me')} className={`rounded-xl py-2.5 ${view === 'me' ? 'bg-mint text-ink' : 'text-mute'}`}>Me ({nameOf(me)})</button>
        <button onClick={() => setView('all')} className={`rounded-xl py-2.5 ${view === 'all' ? 'bg-mint text-ink' : 'text-mute'}`}>Everyone</button>
      </div>

      {view === 'me' ? (
        <>
          <div className="card p-5">
            <div className="text-sm text-mute">{net > 0 ? 'You get back' : net < 0 ? 'You owe' : 'Your balance'}</div>
            <div className={`num mt-1 text-5xl font-bold tracking-tight ${net > 0 ? 'text-mint' : net < 0 ? 'text-coral' : 'text-mute'}`}>
              {net === 0 ? 'All settled' : formatMoney(Math.abs(net), cur)}
            </div>
            <div className="my-4 h-px bg-line" />
            <Line label="Your share of the trip" value={`−${formatMoney(myShare, cur)}`} />
            {myPool > 0 && <Line label="You put in the pool" value={`+${formatMoney(myPool, cur)}`} good />}
            {myPaid > 0 && <Line label="You paid yourself" value={`+${formatMoney(myPaid, cur)}`} good />}
            {myPayments !== 0 && <Line label="Payments already made" value={`${myPayments > 0 ? '+' : '−'}${formatMoney(Math.abs(myPayments), cur)}`} good={myPayments > 0} />}
          </div>

          {mine.pay.length > 0 && (
            <section>
              <div className="label mb-2">You need to pay</div>
              <div className="space-y-2">
                {mine.pay.map((t, i) => (
                  <Row key={`p${i}`} members={data.members} id={t.to} title={<>Pay <b>{label(t.to)}</b></>} cents={t.cents} cur={cur}
                    action="Mark paid" busy={busy === `p${i}`} onClick={() => markDone(t, `p${i}`)} highlight />
                ))}
              </div>
            </section>
          )}

          <section>
            <div className="label mb-2">You will receive</div>
            {mine.receive.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-line p-4 text-center text-sm text-mute">Nobody owes you anything.</div>
            ) : (
              <div className="space-y-2">
                {mine.receive.map((t, i) => (
                  <Row key={`r${i}`} members={data.members} id={t.from} title={<><b>{label(t.from)}</b> pays you</>} cents={t.cents} cur={cur}
                    action="Mark received" busy={busy === `r${i}`} onClick={() => markDone(t, `r${i}`)} />
                ))}
              </div>
            )}
          </section>
          {others.length > 0 && (
            <section>
              <div className="label mb-2">Other currencies</div>
              <div className="space-y-1.5">
                {others.map(([c, b]) => {
                  const n = b.net[me]
                  return (
                    <button key={c} onClick={() => setCur(c)} className="flex w-full items-center justify-between rounded-2xl border border-line bg-surface p-3 text-left">
                      <span className="text-sm">{c}: {n > 0 ? 'you get back' : 'you owe'}</span>
                      <span className={`num font-semibold ${n > 0 ? 'text-mint' : 'text-coral'}`}>{formatMoney(Math.abs(n), c)}</span>
                    </button>
                  )
                })}
              </div>
            </section>
          )}
          <p className="text-xs leading-relaxed text-mute">Tap the button after the money has actually moved. Either side can confirm, and it updates for everyone.</p>
        </>
      ) : (
        <>
          <section>
            <div className="label mb-2">Who owes who</div>
            {transfers.length === 0 ? (
              <div className="card p-4 text-center text-mute">All settled up.</div>
            ) : (
              <div className="space-y-2">
                {transfers.map((t, i) => (
                  <Row key={i} members={data.members} id={t.from} title={<><b>{label(t.from)}</b> pays <b>{label(t.to)}</b></>} cents={t.cents} cur={cur}
                    action="Mark paid" busy={busy === `a${i}`} onClick={() => markDone(t, `a${i}`)} highlight={t.from === me || t.to === me} />
                ))}
              </div>
            )}
          </section>

          <section>
            <div className="label mb-2">Balances</div>
            <div className="card divide-y divide-line">
              {data.members.map((m) => {
                const n = balances.net[m.id] ?? 0
                return (
                  <div key={m.id} className="flex items-center gap-3 px-4 py-3">
                    <Avatar members={data.members} id={m.id} size={32} />
                    <div className="flex-1">{m.name}{m.id === me ? <span className="text-xs text-mute"> (you)</span> : ''}</div>
                    <div className={`num font-semibold ${n > 0 ? 'text-mint' : n < 0 ? 'text-coral' : 'text-mute'}`}>
                      {n === 0 ? 'even' : `${n > 0 ? 'gets back ' : 'owes '}${formatMoney(Math.abs(n), cur)}`}
                    </div>
                  </div>
                )
              })}
              {balances.pool !== 0 && (
                <div className="flex items-center gap-3 px-4 py-3">
                  <Avatar members={data.members} id={null} size={32} />
                  <div className="flex-1">Pool cash left</div>
                  <div className={`num ${balances.pool > 0 ? 'text-mute' : 'font-semibold text-coral'}`}>{formatMoney(balances.pool, cur)}</div>
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {shown.length > 0 && (
        <section>
          <div className="label mb-2">{view === 'me' ? 'Your payments' : 'Payments made'}</div>
          <div className="space-y-1.5">
            {shown.map((s) => (
              <div key={s.id} className="flex items-center gap-3 rounded-2xl border border-line bg-surface p-3">
                <div className="min-w-0 flex-1 text-sm">
                  <b>{label(s.from_member)}</b> <span className="text-mute">→</span> <b>{label(s.to_member)}</b>
                  <div className="text-xs text-mute">{s.settled_on}</div>
                </div>
                <div className="num font-semibold">{formatMoney(s.amount_cents, cur)}</div>
                <button className="text-xs text-mute underline" onClick={() => window.confirm('Undo this payment?') && mutate(() => deleteSettlement(s.id)).catch(() => {})}>Undo</button>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}

function Line({ label, value, good }) {
  return (
    <div className="flex justify-between py-1.5 text-sm text-mute">
      <span>{label}</span>
      <span className={`num ${good ? 'text-mint' : 'text-fg'}`}>{value}</span>
    </div>
  )
}

function Row({ members, id, title, cents, cur, action, busy, onClick, highlight }) {
  return (
    <div className={`flex items-center gap-3 rounded-3xl border bg-surface p-3 ${highlight ? 'border-mint' : 'border-line'}`}>
      <Avatar members={members} id={id} size={40} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px]">{title}</div>
        <div className="num text-xl font-bold">{formatMoney(cents, cur)}</div>
      </div>
      <button className="btn btn-primary !px-4 !py-2.5 text-sm" disabled={busy} onClick={onClick}>{busy ? '…' : action}</button>
    </div>
  )
}
