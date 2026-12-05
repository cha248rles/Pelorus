import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { configureAuth } from '../api/client.js'
import { AUTH_MODE, MISSING_FIREBASE_CONFIG } from '../lib/authConfig.js'

const loadBackend = () => (AUTH_MODE === 'firebase'
  ? import('../lib/firebase.js').then((m) => m.firebaseBackend)
  : import('../lib/demoAuth.js').then((m) => m.demoBackend))

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [backend, setBackend] = useState(null)
  const [account, setAccount] = useState(undefined) // undefined = still checking
  const [loadError, setLoadError] = useState(null)
  const [expired, setExpired] = useState(null)

  useEffect(() => {
    let unsubscribe = () => {}
    let cancelled = false
    if (MISSING_FIREBASE_CONFIG.length) return undefined
    loadBackend()
      .then((b) => {
        if (cancelled) return
        setBackend(b)
        configureAuth({
          getToken: b.getToken,
          // The backend rejected the token: sign out so the user can sign in again.
          onUnauthorized: (message) => { setExpired(message); b.signOut() },
        })
        unsubscribe = b.subscribe((a) => setAccount(a ?? null))
      })
      .catch((e) => setLoadError(e))
    return () => { cancelled = true; unsubscribe() }
  }, [])

  const status = MISSING_FIREBASE_CONFIG.length ? 'misconfigured'
    : account === undefined ? 'loading'
    : account === null ? 'signed-out'
      : account.emailVerified ? 'signed-in' : 'unverified'

  const call = useCallback((name) => async (...args) => {
    setExpired(null)
    return backend[name](...args)
  }, [backend])

  const value = useMemo(() => ({
    mode: AUTH_MODE,
    status,
    account,
    loadError,
    // Set when the backend ended the session (e.g. an expired or revoked token).
    expiredMessage: expired,
    usingEmulator: Boolean(backend?.usingEmulator),
    sampleEmail: backend?.sampleEmail,
    signIn: backend && call('signIn'),
    signUp: backend && call('signUp'),
    signInWithGoogle: backend && call('signInWithGoogle'),
    sendPasswordReset: backend && call('sendPasswordReset'),
    sendVerification: backend && call('sendVerification'),
    reload: backend && call('reload'),
    signOut: backend && call('signOut'),
    deleteAccount: backend && call('deleteAccount'),
  }), [status, account, loadError, expired, backend, call])

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
