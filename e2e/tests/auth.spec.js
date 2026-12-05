// Sign-up, email verification, sign-in, password reset, privacy between users,
// and account deletion, against the real backend and the Firebase emulator.
import { expect, test } from '@playwright/test'
import {
  PASSWORD, api, clickVerificationLink, deleteAccount, emailedLink, field, idToken, uniqueEmail,
} from './helpers.js'

test.describe.configure({ mode: 'serial' })

const EMAIL = uniqueEmail('nia')
let page

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage()
})
test.afterAll(async () => {
  await page.close()
})

test('signed-out visitors are sent to sign in, then back', async () => {
  await page.goto('/applications')
  await expect(page).toHaveURL(/\/login\?next=%2Fapplications/)
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
})

test('one-form sign-up creates the account and asks to verify', async () => {
  await page.goto('/signup')
  await field(page, 'Email').fill(EMAIL)
  await field(page, 'Password').fill(PASSWORD)
  await field(page, 'Confirm password').fill('something-else')
  await field(page, 'First name').fill('Nia')
  await field(page, 'Last name').fill('Okafor')
  await field(page, 'School').fill('Northeastern University')
  await field(page, 'Major').fill('Data Science')
  await field(page, 'Degree').selectOption("Bachelor's")
  await field(page, 'Graduation year').fill('2028')
  await field(page, 'Looking for').selectOption('Internship')
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByText("The passwords don't match.")).toBeVisible()

  await field(page, 'Confirm password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible()
  await expect(page.getByText(EMAIL)).toBeVisible()
})

test('the API refuses an unverified account', async ({ request }) => {
  const token = await idToken(request, EMAIL)
  const res = await api(request, '/me', token)
  expect(res.status()).toBe(403)
  expect((await res.json()).detail).toMatch(/Verify/)
})

test('"I\'ve verified" before opening the link says not yet', async () => {
  await page.getByRole('button', { name: "I've verified my email" }).click()
  await expect(page.getByText("isn't verified yet")).toBeVisible()
})

test('after the link, the profile and first search are created automatically', async ({ request }) => {
  await clickVerificationLink(request, EMAIL)
  await page.getByRole('button', { name: "I've verified my email" }).click()
  await expect(page.locator('.account', { hasText: 'Nia Okafor' })).toBeVisible()
  await expect(page.getByText('No applications in this search yet')).toBeVisible()
  await expect(page.locator('#search-switcher option')).toHaveText(['Co-op #1 · Active'])

  const token = await idToken(request, EMAIL)
  const me = await (await api(request, '/me', token)).json()
  expect(me).toMatchObject({ email: EMAIL, first_name: 'Nia', major: 'Data Science', graduation_year: 2028 })
  const searches = await (await api(request, `/users/${me.user_id}/searches`, token)).json()
  expect(searches.map((s) => s.search_type)).toEqual(['Internship'])
})

test("a user can't read anyone else's data", async ({ request }) => {
  const token = await idToken(request, EMAIL)
  expect((await api(request, '/users/1', token)).status()).toBe(403)
  expect((await api(request, '/searches/1/stats', token)).status()).toBe(404)
  expect(await (await api(request, '/applications', token)).json()).toEqual([])
})

test('missing or forged tokens are rejected', async ({ request }) => {
  expect((await api(request, '/me')).status()).toBe(401)
  expect((await api(request, '/me', 'abc.def.ghi')).status()).toBe(401)
})

test('sign out; a wrong password is refused; the right one works and survives reload', async () => {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible()
  await field(page, 'Email').fill(EMAIL)
  await field(page, 'Password').fill('wrong-password')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('Wrong email or password.')).toBeVisible()
  await field(page, 'Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.locator('.account', { hasText: 'Nia Okafor' })).toBeVisible()
  await page.reload()
  await expect(page.locator('.account', { hasText: 'Nia Okafor' })).toBeVisible()
})

test('password reset emails a link', async ({ request }) => {
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('link', { name: 'Forgot password?' }).click()
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible()
  await field(page, 'Email').fill(EMAIL)
  await page.getByRole('button', { name: 'Send reset link' }).click()
  await expect(page.getByText('a reset link is on its way')).toBeVisible()
  await emailedLink(request, EMAIL, 'PASSWORD_RESET')
})

test('deleting the account removes the profile and the sign-in', async ({ request }) => {
  await page.goto('/login')
  await field(page, 'Email').fill(EMAIL)
  await field(page, 'Password').fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.locator('.account', { hasText: 'Nia Okafor' })).toBeVisible()

  // Typing the wrong email cancels.
  await page.goto('/profile')
  page.once('dialog', (d) => d.accept('not-my-email@example.com'))
  await page.getByRole('button', { name: 'Delete my account' }).click()
  await expect(page.getByText("doesn't match your email")).toBeVisible()

  await deleteAccount(page, EMAIL)
  expect(await idToken(request, EMAIL)).toBeNull() // the Firebase account is gone too
})
