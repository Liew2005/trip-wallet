import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { loadTrip, joinSync, addMember } from '../lib/api.js'
import { balancesByCurrency } from '../lib/balance.js'
import { rememberTrip } from './Home.jsx'
import Feed from './Feed.jsx'
import Pool from './Pool.jsx'
import Balances from './Balances.jsx'
import TripInfo from './TripInfo.jsx'
import ExpenseForm from './ExpenseForm.jsx'
import { Avatar, CurrencyBar, Icon, TAB_ICONS } from './ui.jsx'

const TABS = [
  ['feed', 'Expenses'],
  ['pool', 'Pool'],
  ['add', ''],
  ['balances', 'Settle'],
  ['trip', 'Trip'],
]

export default function TripView({ tripId }) {
  const [data, setData] = useState(null)
  const [missing, setMissing] = useState(false)
  const [tab, setTab] = useState('feed')
  const [editing, setEditing] = useState(null) // null | 'new' | expense
  const [toast, setToast] = useState('')
  const [me, setMe] = useState(() => {
    try { return localStorage.getItem(`tw:me:${tripId}`) } catch { return null }
  })
  const [extra, setExtra] = useState(() => {
    try { return JSON.parse(localStorage.getItem(`tw:curs:${tripId}`) || '[]') } catch { return [] }
  })
  const [active, setActive] = useState(() => {
    try { return localStorage.getItem(`tw:cur:${tripId}`) } catch { return null }
  })
  const sync = useRef(null)

  const reload = useCallback(async () => {
    try {
      const d = await loadTrip(tripId)
      if (!d) { setMissing(true); return }
      setData(d)
      rememberTrip(tripId, d.trip.name)
    } catch (e) { setToast(e.message) }
  }, [tripId])

  useEffect(() => {
    reload()
    sync.current = joinSync(tripId, reload)
    const poll = setInterval(reload, 30000)
    const vis = () => document.visibilityState === 'visible' && reload()
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(poll); document.removeEventListener('visibilitychange', vis); sync.current?.close() }
  }, [tripId, reload])

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(''), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const mutate = useCallback(async (fn) => {
    try { await fn(); await reload(); sync.current?.ping() } catch (e) { setToast(e.message); throw e }
  }, [reload])

  // One independent ledger per currency (MYR toll/fuel, THB food...). Nothing is converted.
  const books = useMemo(
    () => (data ? balancesByCurrency({
      members: data.members, expenses: data.expenses, contributions: data.contributions, settlements: data.settlements,
      base: data.trip.base_currency, extra: [...extra, ...(active ? [active] : [])],
    }) : null),
    [data, extra, active],
  )

  const setCur = (c) => {
    setActive(c)
    try { localStorage.setItem(`tw:cur:${tripId}`, c) } catch { /* ignore */ }
  }
  const addCurrency = (c) => {
    const next = [...new Set([...extra, c])]
    setExtra(next)
    try { localStorage.setItem(`tw:curs:${tripId}`, JSON.stringify(next)) } catch { /* ignore */ }
    setCur(c)
  }

  const chooseMe = (id) => { setMe(id); try { localStorage.setItem(`tw:me:${tripId}`, id) } catch { /* ignore */ } }

  if (missing) return <div className="p-6">Trip not found. Check the link. <a className="text-mint underline" href="#/">Home</a></div>
  if (!data) return <div className="p-6 text-mute">Loading…</div>

  const base = data.trip.base_currency
  const currencies = Object.keys(books)
  const cur = active && books[active] ? active : base
  const balances = books[cur]
  const nameOf = (id) => (id == null ? 'Pool' : data.members.find((m) => m.id === id)?.name ?? '?')

  if (!me || !data.members.some((m) => m.id === me)) {
    return <WhoAreYou data={data} onPick={chooseMe} onAdd={async (n) => { const m = await addMember(tripId, n); await reload(); sync.current?.ping(); chooseMe(m.id) }} />
  }

  const ctx = { data, tripId, me, base, cur, setCur, currencies, books, nameOf, mutate, balances, setToast, chooseMe }

  return (
    <div className="mx-auto flex h-full max-w-lg flex-col">
      <header className="safe-t flex items-center justify-between px-5 pb-1 pt-5">
        <div className="min-w-0">
          <div className="label">{data.members.length} people · {currencies.join(' + ')}</div>
          <h1 className="num mt-0.5 truncate text-2xl font-semibold">{data.trip.name}</h1>
        </div>
        <div className="flex items-center gap-3">
          <a href="#/" className="text-xs text-mute">All trips</a>
          <Avatar members={data.members} id={me} size={40} />
        </div>
      </header>

      {tab !== 'trip' && <CurrencyBar currencies={currencies} value={cur} onChange={setCur} onAdd={addCurrency} />}

      <main className="flex-1 overflow-y-auto px-5 pb-36 pt-3">
        {tab === 'feed' && <Feed {...ctx} onOpen={setEditing} onPool={() => setTab('pool')} />}
        {tab === 'pool' && <Pool {...ctx} />}
        {tab === 'balances' && <Balances {...ctx} />}
        {tab === 'trip' && <TripInfo {...ctx} reload={reload} />}
      </main>

      <nav className="safe-b fixed inset-x-0 bottom-0 z-10 border-t border-line bg-[#0f1214]">
        <div className="mx-auto grid max-w-lg grid-cols-5 items-start pt-3">
          {TABS.map(([k, label]) =>
            k === 'add' ? (
              <div key={k} className="relative h-12">
                <button onClick={() => setEditing('new')} aria-label="Add expense"
                  className="absolute left-1/2 -top-9 grid h-14 w-14 -translate-x-1/2 place-items-center rounded-full border-4 border-ink bg-mint text-ink shadow-lg active:scale-95 transition box-content">
                  <Icon d="M12 5v14M5 12h14" size={26} stroke={2.4} />
                </button>
              </div>
            ) : (
              <button key={k} onClick={() => setTab(k)}
                className={`flex flex-col items-center gap-1 pb-1 text-[11px] ${tab === k ? 'font-semibold text-mint' : 'font-medium text-mute'}`}>
                <Icon d={TAB_ICONS[k]} />
                {label}
              </button>
            ),
          )}
        </div>
      </nav>

      {editing && <ExpenseForm {...ctx} expense={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {toast && <div className="fixed inset-x-4 top-4 z-50 mx-auto max-w-sm rounded-2xl border border-line bg-raised px-4 py-3 text-sm text-fg shadow-lg">{toast}</div>}
    </div>
  )
}

function WhoAreYou({ data, onPick, onAdd }) {
  const [name, setName] = useState('')
  return (
    <div className="mx-auto max-w-md p-6 safe-t">
      <div className="label">Joining</div>
      <h1 className="num mt-1 text-3xl font-semibold">{data.trip.name}</h1>
      <p className="mt-2 text-mute">Who are you?</p>
      <div className="mt-5 space-y-2">
        {data.members.map((m) => (
          <button key={m.id} onClick={() => onPick(m.id)} className="card flex w-full items-center gap-3 px-4 py-3 text-left font-medium active:scale-[0.99]">
            <Avatar members={data.members} id={m.id} size={36} />
            {m.name}
          </button>
        ))}
      </div>
      <form className="mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) onAdd(name.trim()) }}>
        <input className="field" placeholder="Not listed? Add your name" value={name} onChange={(e) => setName(e.target.value)} />
        <button className="btn btn-primary">Add</button>
      </form>
    </div>
  )
}
