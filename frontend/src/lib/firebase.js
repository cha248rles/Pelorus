// Firebase Authentication. Only loaded when the app talks to the real backend
// (VITE_API_MODE=http); sample-data mode uses ./demoAuth.js instead.
//
// Config comes from .env.local (see .env.example). For local development,
// VITE_FIREBASE_AUTH_EMULATOR_URL points the SDK at the Firebase Auth emulator.
import { initializeApp } from 'firebase/app'
import {
  GoogleAuthProvider, connectAuthEmulator, createUserWithEmailAndPassword, getAuth, onIdTokenChanged,
  sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut,
} from 'firebase/auth'

const env = import.meta.env
const config = {
  apiKey: env.VITE_FIREBASE_API_KEY,
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: env.VITE_FIREBASE_PROJECT_ID,
  appId: env.VITE_FIREBASE_APP_ID,
}
const EMULATOR_URL = env.VITE_FIREBASE_AUTH_EMULATOR_URL

let auth = null
function firebaseAuth() {
  if (!auth) {
    auth = getAuth(initializeApp(config))
    if (EMULATOR_URL) connectAuthEmulator(auth, EMULATOR_URL, { disableWarnings: true })
  }
  return auth
}

const toAccount = (u) => u && {
  uid: u.uid,
  email: u.email,
  name: u.displayName,
  emailVerified: u.emailVerified,
}

// After sign-up and password reset, Firebase's emails link back to the app.
const continueUrl = () => ({ url: `${window.location.origin}/login` })

export const firebaseBackend = {
  mode: 'firebase',
  usingEmulator: Boolean(EMULATOR_URL),

  // onIdTokenChanged also fires after reload() + a forced token refresh,
  // which is how the app notices that an email has just been verified.
  subscribe: (cb) => onIdTokenChanged(firebaseAuth(), (u) => cb(toAccount(u))),

  signIn: (email, password) => signInWithEmailAndPassword(firebaseAuth(), email, password),

  async signUp(email, password) {
    const { user } = await createUserWithEmailAndPassword(firebaseAuth(), email, password)
    await sendEmailVerification(user, continueUrl())
  },

  async signInWithGoogle() {
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    await signInWithPopup(firebaseAuth(), provider)
  },

  sendPasswordReset: (email) => sendPasswordResetEmail(firebaseAuth(), email, continueUrl()),

  sendVerification: () => sendEmailVerification(firebaseAuth().currentUser, continueUrl()),

  /** Re-check the account (e.g. after the user clicked the verification link). */
  async reload() {
    const user = firebaseAuth().currentUser
    if (!user) return
    await user.reload()
    if (user.emailVerified) await user.getIdToken(true) // new token carries email_verified
  },

  signOut: () => signOut(firebaseAuth()),

  /** The ID token the backend verifies. The SDK refreshes it before it expires. */
  getToken: async () => (await firebaseAuth().currentUser?.getIdToken()) ?? null,
}
