// Stand-in for Firebase in sample-data mode (VITE_API_MODE unset), so the
// frontend can be developed without a Firebase project or the backend.
// Any email and password work; nothing is checked. The account is kept in
// localStorage, and the mock API uses its email to find the profile.
import { SAMPLE_STUDENT_EMAIL } from '../api/mock/seed.js'

const KEY = 'application-tracker:demo-account'
const listeners = new Set()

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY))
  } catch {
    return null
  }
}

function write(account) {
  if (account) localStorage.setItem(KEY, JSON.stringify(account))
  else localStorage.removeItem(KEY)
  listeners.forEach((cb) => cb(account))
}

function signInAs(email, name = null) {
  const clean = String(email).trim().toLowerCase()
  if (!/^\S+@\S+\.\S+$/.test(clean)) throw Object.assign(new Error('Enter a valid email'), { code: 'auth/invalid-email' })
  write({ uid: `demo:${clean}`, email: clean, name, emailVerified: true })
}

export const demoBackend = {
  mode: 'demo',
  sampleEmail: SAMPLE_STUDENT_EMAIL,
  subscribe(cb) {
    listeners.add(cb)
    queueMicrotask(() => cb(read()))
    return () => listeners.delete(cb)
  },
  signIn: async (email) => signInAs(email),
  signUp: async (email) => signInAs(email),
  signInWithGoogle: async () => signInAs(SAMPLE_STUDENT_EMAIL, 'Jordan Rivera'),
  sendPasswordReset: async () => {},
  sendVerification: async () => {},
  reload: async () => {},
  signOut: async () => write(null),
  deleteAccount: async () => write(null),
  getToken: async () => read()?.email ?? null,
}
