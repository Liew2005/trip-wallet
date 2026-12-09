import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const configured = Boolean(url && key && !url.includes('YOUR-PROJECT'))

// Row Level Security keys off this header: a request only sees the trip it names.
let currentTripId = null
export const setTripId = (id) => { currentTripId = id }

export const supabase = configured
  ? createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: (input, init = {}) => {
          const headers = new Headers(init.headers)
          if (currentTripId) headers.set('x-trip-id', currentTripId)
          return fetch(input, { ...init, headers })
        },
      },
    })
  : null
