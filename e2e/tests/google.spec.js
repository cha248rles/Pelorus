// "Continue with Google" through the emulator's fake Google account picker.
import { expect, test } from '@playwright/test'
import { deleteAccount, field, uniqueEmail } from './helpers.js'

test('Google sign-in asks for the profile once, then opens the app', async ({ page }) => {
  const email = uniqueEmail('sam').replace('@e2e.example.com', '@gmail.com')
  await page.goto('/login')
  const [popup] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('button', { name: 'Continue with Google' }).click(),
  ])
  // The emulator's account picker loads its scripts from a CDN; click until its form opens.
  await expect(async () => {
    await popup.getByText('Add new account').click()
    await expect(popup.locator('#email-input')).toBeVisible({ timeout: 1500 })
  }).toPass({ timeout: 30_000 })
  await popup.locator('#email-input').fill(email)
  await popup.locator('#display-name-input').fill('Sam Lee')
  await popup.getByRole('button', { name: /Sign in with Google/ }).click()

  // Google accounts are already verified, so there's no email step.
  await expect(page.getByRole('heading', { name: 'Set up your profile' })).toBeVisible()
  await expect(field(page, 'First name')).toHaveValue('Sam')
  await expect(field(page, 'Last name')).toHaveValue('Lee')
  await field(page, 'Looking for').selectOption('Internship')
  await page.getByRole('button', { name: 'Continue' }).click()
  await expect(page.locator('.account', { hasText: 'Sam Lee' })).toBeVisible()
  await expect(page.getByText('No applications in this search yet')).toBeVisible()

  await deleteAccount(page, email)
})
