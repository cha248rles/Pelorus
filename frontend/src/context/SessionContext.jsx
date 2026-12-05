import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api } from '../api/client.js'

// There is no login yet, so the app acts as user 1 (the sample student).
// When auth exists, replace CURRENT_USER_ID with the signed-in user's id.
export const CURRENT_USER_ID = 1
const SEARCH_KEY = 'application-tracker:search-id'

const SessionContext = createContext(null)

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null)
  const [searches, setSearches] = useState([])
  const [searchId, setSearchIdState] = useState(() => Number(localStorage.getItem(SEARCH_KEY)) || null)
  const [error, setError] = useState(null)
  const [version, setVersion] = useState(0)

  const refresh = useCallback(async () => {
    try {
      const [u, s] = await Promise.all([api.getUser(CURRENT_USER_ID), api.listSearches(CURRENT_USER_ID)])
      setUser(u)
      setSearches(s)
      setError(null)
      setSearchIdState((current) => {
        if (current && s.some((x) => x.search_id === current)) return current
        // Default to the newest active search, else the newest search.
        return (s.find((x) => x.search_status === 'Active') ?? s[0])?.search_id ?? null
      })
    } catch (e) {
      setError(e)
    }
  }, [])

  useEffect(() => { refresh() }, [refresh, version])

  const setSearchId = useCallback((id) => {
    localStorage.setItem(SEARCH_KEY, String(id))
    setSearchIdState(id)
  }, [])

  const value = useMemo(() => ({
    userId: CURRENT_USER_ID,
    user,
    searches,
    searchId,
    search: searches.find((s) => s.search_id === searchId) ?? null,
    setSearchId,
    refresh,
    // Bump to make every page reload its data (used after resetting sample data).
    reloadAll: () => setVersion((v) => v + 1),
    version,
    error,
  }), [user, searches, searchId, setSearchId, refresh, version, error])

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
}

export function useSession() {
  const ctx = useContext(SessionContext)
  if (!ctx) throw new Error('useSession must be used inside <SessionProvider>')
  return ctx
}
