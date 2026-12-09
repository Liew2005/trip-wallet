import { useState } from 'react'
import { createTrip } from '../lib/api.js'

const CURRENCIES = ['MYR', 'SGD', 'THB', 'IDR', 'JPY', 'KRW', 'USD', 'EUR', 'CNY', 'VND', 'TWD', 'HKD']

export function recentTrips() {
  try { return JSON.parse(localStorage.getItem('tw:trips') || '[]') } catch { return [] }
}
export function rememberTrip(id, name) {
  try {
    const rest = recentTrips().filter((t) => t.id !== id)
    localStorage.setItem('tw:trips', JSON.stringify([{ id, name }, ...rest].slice(0, 10)))
  } catch { /* storage may be blocked */ }
}

export default function Home() {
  const [name, setName] = useState('')
  const [currency, setCurrency] = useState('MYR')
  const [people, setPeople] = useState(['', '', '', ''])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const recent = recentTrips()

  const names = people.map((p) => p.trim()).filter(Boolean)
  const unique = new Set(names.map((n) => n.toLowerCase())).size === names.length
  const valid = name.trim() && names.length >= 2 && unique

  async function submit(e) {
    e.preventDefault()
    if (!valid || busy) return
    setBusy(true); setError('')
    try {
      const { id } = await createTrip({ name: name.trim(), baseCurrency: currency.trim().toUpperCase(), memberNames: names })
      rememberTrip(id, name.trim())
      window.location.hash = `#/t/${id}`
    } catch (err) {
      setError(err.message); setBusy(false)
    }
  }

  return (
    <div className="mx-auto max-w-md p-5 safe-t">
      <h1 className="text-2xl font-bold text-mint">Trip Wallet</h1>
      <p className="mt-1 text-mute">Track who paid what and who owes who, for one trip.</p>

      {recent.length > 0 && (
        <div className="mt-5 card p-3">
          <div className="px-1 pb-1 text-sm font-medium text-mute">Your trips</div>
          {recent.map((t) => (
            <a key={t.id} href={`#/t/${t.id}`} className="block rounded-lg px-2 py-2 hover:bg-raised">{t.name}</a>
          ))}
        </div>
      )}

      <form onSubmit={submit} className="mt-5 card space-y-3 p-4">
        <div className="font-semibold">Start a new trip</div>
        <input className="field" placeholder="Trip name (e.g. Bali Dec 2026)" value={name} onChange={(e) => setName(e.target.value)} />
        <div>
          <label className="text-sm text-mute">Main currency</label>
          <input className="field" list="cur" value={currency} onChange={(e) => setCurrency(e.target.value)} maxLength={3} />
          <datalist id="cur">{CURRENCIES.map((c) => <option key={c} value={c} />)}</datalist>
        </div>
        <div className="space-y-2">
          <label className="text-sm text-mute">Who's going? (you can add more later)</label>
          {people.map((p, i) => (
            <input key={i} className="field" placeholder={`Person ${i + 1}`} value={p}
              onChange={(e) => setPeople(people.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
        </div>
        {!unique && <p className="text-sm text-coral">Names must be different.</p>}
        {error && <p className="text-sm text-coral">{error}</p>}
        <button className="btn btn-primary w-full" disabled={!valid || busy}>{busy ? 'Creating…' : 'Create trip'}</button>
      </form>
    </div>
  )
}
