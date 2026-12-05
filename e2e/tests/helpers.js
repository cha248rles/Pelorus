import { expect } from '@playwright/test'

// The emulator is reached through the web server (nginx forwards its paths),
// so tests only need BASE_URL.
const PROJECT = process.env.FIREBASE_PROJECT_ID ?? 'demo-application-tracker'
const API_KEY = process.env.FIREBASE_API_KEY ?? 'demo-api-key'
export const PASSWORD = 'correct-horse-9'

let counter = 0
/** A fresh address per test run, so runs never collide. */
export function uniqueEmail(prefix) {
  return `${prefix}.${Date.now().toString(36)}${(counter++).toString(36)}@e2e.example.com`
}

/** A form input by its visible label (labels may also show a required "*"). */
export function field(page, label, scope = page) {
  return scope
    .locator('label.field', { has: page.locator(`xpath=./span[1][normalize-space(text())="${label}"]`) })
    .locator('input,select,textarea')
}

/** The newest link of one kind ("VERIFY_EMAIL", "PASSWORD_RESET") the emulator "emailed". */
export async function emailedLink(request, email, type) {
  const res = await request.get(`/emulator/v1/projects/${PROJECT}/oobCodes`)
  expect(res.ok()).toBeTruthy()
  const codes = (await res.json()).oobCodes.filter((c) => c.email === email && c.requestType === type)
  expect(codes.length, `no ${type} email for ${email}`).toBeGreaterThan(0)
  return codes.at(-1).oobLink
}

/** Open the verification link the way a user clicking it in their inbox would. */
export async function clickVerificationLink(request, email) {
  const link = new URL(await emailedLink(request, email, 'VERIFY_EMAIL'))
  // The emulator writes links with its own host; send the request through BASE_URL instead.
  const res = await request.get(link.pathname + link.search)
  expect(res.ok()).toBeTruthy()
}

/** A Firebase ID token straight from the emulator's REST API (for API-level checks). */
export async function idToken(request, email, password = PASSWORD) {
  const res = await request.post(`/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${API_KEY}`, {
    data: { email, password, returnSecureToken: true },
  })
  const body = await res.json()
  return body.idToken ?? null
}

export async function api(request, path, token, options = {}) {
  return request.fetch(`/api${path}`, {
    ...options,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
  })
}

/** Sign up through the one-form sign-up page and verify, ending on the dashboard. */
export async function signUp(page, request, { email, first = 'Test', last = 'Student', lookingFor = 'Co-op', major } = {}) {
  await page.goto('/signup')
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible()
  await field(page, 'Email').fill(email)
  await field(page, 'Password').fill(PASSWORD)
  await field(page, 'Confirm password').fill(PASSWORD)
  await field(page, 'First name').fill(first)
  await field(page, 'Last name').fill(last)
  if (major) await field(page, 'Major').fill(major)
  await field(page, 'Looking for').selectOption(lookingFor)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible()
  await clickVerificationLink(request, email)
  await page.getByRole('button', { name: "I've verified my email" }).click()
  await expect(page.locator('.account', { hasText: `${first} ${last}` })).toBeVisible()
}

/** Delete the signed-in account from the Profile page (types the email to confirm). */
export async function deleteAccount(page, email) {
  await page.goto('/profile')
  page.once('dialog', (d) => d.accept(email))
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
}
