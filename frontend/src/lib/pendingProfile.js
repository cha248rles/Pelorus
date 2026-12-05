// The sign-up form collects profile details before the email is verified, but
// the backend only creates a profile for a verified account. The details wait
// here (keyed by email) and are submitted on the first signed-in visit.
const KEY = 'application-tracker:pending-profile'

export function savePendingProfile(email, profile) {
  localStorage.setItem(KEY, JSON.stringify({ email: email.trim().toLowerCase(), profile }))
}

export function discardPendingProfile() {
  localStorage.removeItem(KEY)
}

/** The saved details for this email, if any. */
export function readPendingProfile(email) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY))
    return saved && saved.email === String(email).toLowerCase() ? saved.profile : null
  } catch {
    return null
  }
}
