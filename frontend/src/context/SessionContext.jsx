import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'

// Everything about the signed-in student: their profile row (from GET /me),
// their co-op searches, and which search is selected. Mounted only once the
// user is signed in with a verified email (see App.jsx).
const SEARCH_KEY = 'application-tracker:search-id'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null)
  // 'loading' | 'needs-profile' | 'ready' | 'error'
  const [state, setState] = useState('loading')
  const [searches, setSearches] = useState([])
  const [searchId, setSearchIdState] = useState(() => Number(localStorage.getItem(SEARCH_KEY)) || null)
  const [error, setError] = useState(null)
  const [version, setVersion] = useState(0)

  const refresh = useCallback(async () => {
    try {
      let me
      try {
        me = await api.getMe()
      } catch (e) {
        if (e.status === 404) {
          setState('needs-profile')
          return
        }
        throw e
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
  }, [])

  useEffect(() => { refresh() }, [refresh, version])

  const setSearchId = useCallback((id) => {
    localStorage.setItem(SEARCH_KEY, String(id))
    setSearchIdState(id)
  }, [])

  const createProfile = useCallback(async (profile) => {
    await api.createMe(profile)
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
