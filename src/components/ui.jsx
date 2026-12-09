export const AVATAR_COLORS = ['#3ddc97', '#6aa8ff', '#f5b94a', '#b79bff', '#ff8a73', '#5ad1e6', '#e58bd0', '#c4d96a']

export function memberColor(members, id) {
  const i = members.findIndex((m) => m.id === id)
  return AVATAR_COLORS[(i < 0 ? 0 : i) % AVATAR_COLORS.length]
}

/** Round initial avatar. id === null means the pool. */
export function Avatar({ members, id, size = 32 }) {
  const m = members.find((x) => x.id === id)
  const pool = id == null
  return (
    <div
      className="flex flex-none items-center justify-center rounded-full font-semibold text-ink"
      style={{ width: size, height: size, fontSize: size * 0.4, background: pool ? '#1a1f22' : memberColor(members, id), color: pool ? '#3ddc97' : '#04130c' }}
      aria-hidden="true"
    >
      {pool ? 'P' : (m?.name ?? '?').trim().charAt(0).toUpperCase()}
    </div>
  )
}

const P = {
  food: 'M7 3v8M5 3v5a2 2 0 004 0V3M7 11v10M17 3c-2.5 2-2.5 7 0 9v9',
  transport: 'M5 16l1.6-5.2a2 2 0 011.9-1.4h7a2 2 0 011.9 1.4L19 16M4 16h16v3H4zM7.5 19v1.5M16.5 19v1.5',
  stay: 'M3 19V6M3 14h18v5M21 14v-2.5A2.5 2.5 0 0018.5 9H11v5M7 11.5h.01',
  activities: 'M4 9a2 2 0 002-2h12a2 2 0 002 2v1.5a1.5 1.5 0 000 3V15a2 2 0 00-2 2H6a2 2 0 00-2-2v-1.5a1.5 1.5 0 000-3zM13 7v10',
  shopping: 'M6 8h12l-1 12H7zM9 8a3 3 0 016 0',
  other: 'M5 12h.01M12 12h.01M19 12h.01',
}
export const CAT_COLOR = { food: '#ff8a73', transport: '#6aa8ff', stay: '#b79bff', activities: '#f5b94a', shopping: '#e58bd0', other: '#8c9895' }

export function CategoryTile({ category, size = 44 }) {
  const c = CAT_COLOR[category] ?? CAT_COLOR.other
  return (
    <div className="flex flex-none items-center justify-center rounded-2xl bg-raised" style={{ width: size, height: size, color: c }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={P[category] ?? P.other} />
      </svg>
    </div>
  )
}

export const TAB_ICONS = {
  feed: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  pool: 'M3 9a3 3 0 013-3h12a3 3 0 013 3v7a3 3 0 01-3 3H6a3 3 0 01-3-3zM16 12.5h2M6 6l9-2.5',
  balances: 'M4 8h13l-3-3M20 16H7l3 3',
  trip: 'M9 11.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20c.8-3.6 3.4-5 6.5-5s5.7 1.4 6.5 5M16 4.8a3.5 3.5 0 010 6.4M18 15c2 .6 3.2 2.2 3.5 5',
}

export function Icon({ d, size = 24, stroke = 1.8 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

export const CURRENCIES = ['MYR', 'THB', 'SGD', 'IDR', 'VND', 'USD', 'EUR', 'JPY', 'KRW', 'CNY', 'TWD', 'HKD']

/** Switch between currency ledgers (each currency is separate, nothing is converted). */
export function CurrencyBar({ currencies, value, onChange, onAdd }) {
  const addable = CURRENCIES.filter((c) => !currencies.includes(c))
  return (
    <div className="flex items-center gap-2 overflow-x-auto px-5 pb-1 pt-2" role="tablist" aria-label="Currency">
      {currencies.map((c) => (
        <button key={c} role="tab" aria-selected={value === c} onClick={() => onChange(c)} className={`chip ${value === c ? 'chip-on' : ''}`}>{c}</button>
      ))}
      <select aria-label="Add currency" className="chip !bg-transparent" value="" onChange={(e) => e.target.value && onAdd(e.target.value)}>
        <option value="">+ currency</option>
        {addable.map((c) => <option key={c} value={c}>{c}</option>)}
      </select>
    </div>
  )
}
