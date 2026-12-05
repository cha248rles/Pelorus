import { API_MODE } from '../api/client.js'

// With the real backend, Firebase handles sign-in. In sample-data mode a
// stand-in (lib/demoAuth.js) accepts any email so the UI works offline.
export const AUTH_MODE = API_MODE === 'http' ? 'firebase' : 'demo'
// Settings the Firebase SDK can't start without (from frontend/.env.local).
export const MISSING_FIREBASE_CONFIG = AUTH_MODE === 'firebase'
  ? ['VITE_FIREBASE_API_KEY', 'VITE_FIREBASE_PROJECT_ID'].filter((k) => !import.meta.env[k])
  : []

// Firebase error codes → messages people can act on.
const MESSAGES = {
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/wrong-password': 'Wrong email or password.',
  'auth/user-not-found': 'Wrong email or password.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/missing-password': 'Enter your password.',
  'auth/email-already-in-use': 'There is already an account with this email. Sign in instead.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
  'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
  'auth/network-request-failed': "Can't reach Firebase. Check your connection.",
  'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups and try again.',
  'auth/account-exists-with-different-credential': 'This email already signs in another way. Use your password instead.',
  'auth/operation-not-allowed': 'This sign-in method is turned off in the Firebase project.',
  'auth/unauthorized-domain': "This site isn't on the Firebase project's list of authorized domains.",
  'auth/auth-domain-config-required': 'Google sign-in needs VITE_FIREBASE_AUTH_DOMAIN in .env.local.',
  'auth/requires-recent-login': 'For your security, sign out and sign in again, then delete your account.',
  'auth/invalid-api-key': 'The Firebase API key in .env.local is wrong.',
}
// The user closed the Google window themselves; nothing to report.
const SILENT = new Set(['auth/popup-closed-by-user', 'auth/cancelled-popup-request'])

export function authErrorMessage(err) {
  if (!err || SILENT.has(err.code)) return null
  return MESSAGES[err.code] ?? err.message ?? 'Something went wrong. Try again.'
}
