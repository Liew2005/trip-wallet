import { useEffect, useState } from 'react'
import { configured } from './lib/supabase.js'
import Home from './components/Home.jsx'
import TripView from './components/TripView.jsx'

const parseHash = () => {
  const m = window.location.hash.match(/^#\/t\/([0-9a-f-]{36})/i)
  return m ? m[1] : null
}

export default function App() {
  const [tripId, setTripId] = useState(parseHash())

  useEffect(() => {
    const on = () => setTripId(parseHash())
    window.addEventListener('hashchange', on)
    return () => window.removeEventListener('hashchange', on)
  }, [])

  if (!configured) {
    return (
      <div className="mx-auto max-w-md p-6">
        <h1 className="text-xl font-semibold">Almost there</h1>
        <p className="mt-2 text-slate-600">
          Supabase isn't configured. Copy <code>.env.example</code> to <code>.env</code>, fill in
          <code> VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code>, run
          <code> supabase/schema.sql</code> in the SQL editor, then restart.
        </p>
      </div>
    )
  }
  return tripId ? <TripView key={tripId} tripId={tripId} /> : <Home />
}
