import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../api/client.js'
import { todayISO } from '../lib/format.js'
import { discardPendingProfile, readPendingProfile } from '../lib/pendingProfile.js'
import { useAuth } from './AuthContext.jsx'

// Everything about the signed-in student: their profile row (from GET /me),
// their co-op searches, and which search is selected. Mounted only once the
// user is signed in with a verified email (see App.jsx).
const SEARCH_KEY = 'application-tracker:search-id'

const SessionContext = createContext(null)

/** POST /me, then start the first co-op search. `search_type` isn't a User column. */
async function createProfileAndSearch({ search_type: searchType, ...profile }) {
  let me
  try {
    me = await api.createMe(profile)
  } catch (e) {
    if (e.status !== 409) throw e
    return // already exists (e.g. created from another tab)
  }
  await api.createSearch(me.user_id, {
    coop_number: 1, search_type: searchType || 'Co-op', search_start_date: todayISO(), search_status: 'Active',
  })
}

export function SessionProvider({ children }) {
  const { account } = useAuth()
  const email = account.email
  const [user, setUser] = useState(null)
  // 'loading' | 'needs-profile' | 'ready' | 'error'
  const [state, setState] = useState('loading')
  const [searches, setSearches] = useState([])
  const [searchId, setSearchIdState] = useState(() => Number(localStorage.getItem(SEARCH_KEY)) || null)
  const [error, setError] = useState(null)
  const [version, setVersion] = useState(0)

  const load = useCallback(async () => {
    try {
      let me
      try {
        me = await api.getMe()
      } catch (e) {
        if (e.status !== 404) throw e
        // No profile yet. Use the details from the sign-up form if this browser has them.
        const pending = readPendingProfile(email)
        if (!pending) {
          setState('needs-profile')
          return
        }
        await createProfileAndSearch(pending)
        discardPendingProfile()
        me = await api.getMe()
      }
      const s = await api.listSearches(me.user_id)
      setUser(me)
      setSearches(s)
      setError(null)
      setState('ready')
      setSearchIdState((current) => {
        if (current && s.some((x) => x.search_id === current)) return current
        // Default to the newest active search, else the newest search.
        return (s.find((x) => x.search_status === 'Active') ?? s[0])?.search_id ?? null
      })
    } catch (e) {
      setError(e)
      setState((st) => (st === 'ready' ? st : 'error'))
    }
  }, [email])

  // One load at a time, so a double effect run can't create the profile twice.
  const inflight = useRef(null)
  const refresh = useCallback(() => {
    inflight.current ??= load().finally(() => { inflight.current = null })
    return inflight.current
  }, [load])

  useEffect(() => { refresh() }, [refresh, version])

  const setSearchId = useCallback((id) => {
    localStorage.setItem(SEARCH_KEY, String(id))
    setSearchIdState(id)
  }, [])

  const createProfile = useCallback(async (profile) => {
    await createProfileAndSearch(profile)
    await refresh()
  }, [refresh])

  const value = useMemo(() => ({
    state,
    userId: user?.user_id ?? null,
    user,
    searches,
    searchId,
    search: searches.find((s) => s.search_id === searchId) ?? null,
    setSearchId,
    refresh,
    createProfile,
    // Bump to make every page reload its data (used after resetting sample data).
    reloadAll: () => setVersion((v) => v + 1),
    version,
    error,
  }), [state, user, searches, searchId, setSearchId, refresh, createProfile, version, error])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>')
  return ctx
}
