// The main app for a brand-new user: track postings, move applications through
// stages, record interviews / events / offers, and check the pages that
// summarize them. Uses existing job postings only, and deletes the account at
// the end, so nothing is left behind in the database.
import { expect, test } from '@playwright/test'
import { deleteAccount, field, signUp, uniqueEmail } from './helpers.js'

test.describe.configure({ mode: 'serial' })

const EMAIL = uniqueEmail('app')
let page
const tracked = [] // job titles of the postings this user tracks

test.beforeAll(async ({ browser, request }) => {
  page = await browser.newPage()
  await signUp(page, request, { email: EMAIL, first: 'Avery', last: 'Chen', major: 'Computer Science' })
})
test.afterAll(async () => {
  await deleteAccount(page, EMAIL)
  await page.close()
})

const row = (title) => page.locator('tbody tr', { hasText: title })
// Title cells whose text is exactly `title`.
const titleCells = (title) => page.locator('tbody tr .cell-title')
  .filter({ hasText: new RegExp(`^\\s*${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) })

test('a new user starts with an empty dashboard', async () => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hi, Avery' })).toBeVisible()
  await expect(page.getByText('No applications in this search yet')).toBeVisible()
})

test('track two postings from Job postings', async () => {
  await page.goto('/postings')
  await expect(page.locator('tbody tr').first()).toBeVisible()
  for (let i = 0; i < 2; i++) {
    // Several postings can share a job title. Later steps find the two applications
    // by title, so pick a title unrelated to the one already tracked.
    const titles = (await page.locator('tbody tr .cell-title').allTextContents()).map((t) => t.trim())
    const index = titles.findIndex((t) => tracked.every((prev) => !t.includes(prev) && !prev.includes(t)))
    expect(index, 'a posting with a different title').toBeGreaterThanOrEqual(0)
    const title = titles[index]
    const sameTitle = titles.filter((t) => t === title).length
    await page.locator('tbody tr').nth(index).getByRole('button', { name: 'Track', exact: true }).click()
    await expect(page.locator('.toast', { hasText: title })).toBeVisible()
    await expect(titleCells(title)).toHaveCount(sameTitle - 1) // tracked postings leave the "Not tracked" list
    tracked.push(title)
  }
  await page.getByRole('button', { name: 'Tracked', exact: true }).click()
  await expect(page.locator('tbody tr')).toHaveCount(2)
})

test('applications table: inline status change, filters, search', async () => {
  await page.goto('/applications')
  await expect(page.locator('tbody tr')).toHaveCount(2)
  await row(tracked[0]).locator('select').selectOption('Online Assessment')
  await expect(page.locator('.toast', { hasText: 'moved to Online Assessment' })).toBeVisible()

  await page.getByRole('button', { name: 'Online Assessment', exact: true }).click()
  await expect(page).toHaveURL(/status=Online(\+|%20)Assessment/)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByRole('button', { name: /Clear/ }).click()
  await expect(page.locator('tbody tr')).toHaveCount(2)

  await page.getByRole('searchbox', { name: 'Search company or position' }).fill(tracked[1])
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.getByRole('searchbox', { name: 'Search company or position' }).fill('')
})

test('board: drag a card to Interviewing', async () => {
  await page.getByRole('button', { name: 'Board' }).click()
  const card = page.locator('.board-card', { hasText: tracked[0] })
  // React's drag and drop listens for HTML5 drag events; send them directly.
  await card.evaluate((c) => {
    const col = document.querySelector('section[aria-label="Interviewing column"]')
    const dt = new DataTransfer()
    c.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: dt }))
    return new Promise((done) => setTimeout(() => {
      col.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }))
      col.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }))
      c.dispatchEvent(new DragEvent('dragend', { bubbles: true, dataTransfer: dt }))
      done()
    }, 50))
  })
  await expect(page.locator('section[aria-label="Interviewing column"] .board-card', { hasText: tracked[0] })).toBeVisible()
})

test('detail page: interview, follow-up, offer and history', async () => {
  await page.locator('.board-card', { hasText: tracked[0] }).click()
  await expect(page.getByRole('heading', { level: 1, name: tracked[0] })).toBeVisible()

  const inTwoDays = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10)
  await page.getByRole('button', { name: 'Add interview' }).click()
  let dialog = page.locator('dialog[open]')
  await field(page, 'Date', dialog).fill(inTwoDays)
  await field(page, 'Notes', dialog).fill('Prep system design')
  await dialog.getByRole('button', { name: 'Add' }).click()
  await expect(page.getByText('Prep system design')).toBeVisible()

  await page.getByRole('button', { name: 'Add', exact: true }).first().click()
  dialog = page.locator('dialog[open]')
  await field(page, 'Notes', dialog).fill('Email the recruiter')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByText('Email the recruiter')).toBeVisible()

  await page.getByRole('button', { name: 'Record an offer' }).click()
  dialog = page.locator('dialog[open]')
  await field(page, 'Decision deadline', dialog).fill(`${inTwoDays}T17:00`)
  await field(page, 'Start date', dialog).fill('2027-01-11')
  await field(page, 'End date', dialog).fill('2027-06-25')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Offer' })).toBeVisible()
  // Applied → Online Assessment → Interviewing, plus the records above.
  expect(await page.locator('.timeline li').count()).toBeGreaterThanOrEqual(4)
})

test('upcoming and dashboard reflect the new records', async () => {
  await page.goto('/upcoming')
  await expect(page.getByText('Prep system design').or(page.getByText(tracked[0])).first()).toBeVisible()
  await page.goto('/')
  await expect(page.locator('.tile-value').first()).toHaveText('2')
})

test('profile: add a skill and edit details', async () => {
  await page.goto('/profile')
  await page.getByPlaceholder('e.g. TypeScript').fill('Python')
  await page.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('td', { hasText: 'Python' })).toBeVisible()
  await field(page, 'Major').fill('Data Science')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByText('Profile saved')).toBeVisible()
  await expect(field(page, 'Email')).toHaveValue(EMAIL)
  await expect(field(page, 'Email')).not.toBeEditable()
})

test('a second co-op search starts empty', async () => {
  await page.getByRole('button', { name: 'New search' }).click()
  await page.locator('dialog[open]').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('#search-switcher')).toHaveValue(/\d+/)
  await page.goto('/')
  await expect(page.getByText('No applications in this search yet')).toBeVisible()
  await page.locator('#search-switcher').selectOption({ label: 'Co-op #1 · Active' })
  await expect(page.locator('.tile-value').first()).toHaveText('2')
})

test('delete an application; unknown ids show not found', async () => {
  await page.goto('/applications')
  await row(tracked[1]).locator('a').click()
  page.once('dialog', (d) => d.accept())
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page).toHaveURL(/\/applications$/)
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await page.goto('/applications/999999')
  await expect(page.getByText('Application not found')).toBeVisible()
})
