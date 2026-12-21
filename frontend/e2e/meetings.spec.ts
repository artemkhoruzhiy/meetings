import { expect, test } from '@playwright/test'
import { createMeeting, loginAsNewUser } from './helpers.ts'

test.describe('meetings', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsNewUser(page)
  })

  test('a new user has an empty schedule', async ({ page }) => {
    await page.goto('/meetings')
    await expect(page.getByText('No upcoming meetings. Use the form to schedule one.')).toBeVisible()

    await page.goto('/')
    await expect(page.getByText('None scheduled')).toBeVisible()
    await expect(page.getByText('Your schedule is clear')).toBeVisible()
  })

  test('creating a meeting adds it to the schedule and the home page', async ({ page }) => {
    const title = `Weekly sync ${Date.now()}`
    await createMeeting(page, title)

    await expect(page.getByText('1 hour meeting')).toHaveCount(0) // the form resets after a successful create
    await expect(page.getByRole('button', { name: `Files for ${title}` })).toBeVisible()

    await page.goto('/')
    await expect(page.getByRole('heading', { name: title })).toBeVisible()
    await expect(page.getByText('Upcoming meetings').locator('..').getByText('1', { exact: true })).toBeVisible()
  })

  test('the home page "New meeting" link focuses the title field', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('link', { name: 'New meeting' }).click()
    await expect(page).toHaveURL(/\/meetings#new-meeting$/)
    await expect(page.getByLabel(/^Title/)).toBeFocused()
  })

  test('the form asks for a title and a start time', async ({ page }) => {
    await page.goto('/meetings')
    await page.getByRole('button', { name: 'Create meeting' }).click()
    await expect(page.getByText('Enter a title')).toBeVisible()
    await expect(page.getByText('Pick a start time')).toBeVisible()
  })

  test('deleting a meeting asks first, then removes it', async ({ page }) => {
    const title = `Throwaway ${Date.now()}`
    await createMeeting(page, title)

    await page.getByRole('button', { name: `Delete ${title}` }).click()
    const dialog = page.getByRole('alertdialog')
    await expect(dialog.getByText('Delete this meeting?')).toBeVisible()

    // Cancelling keeps the meeting.
    await dialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.getByRole('heading', { name: title })).toBeVisible()

    await page.getByRole('button', { name: `Delete ${title}` }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete meeting' }).click()
    await expect(page.getByRole('heading', { name: title })).toHaveCount(0)
    await expect(page.getByText('No upcoming meetings. Use the form to schedule one.')).toBeVisible()
  })

  test("another user's meetings are not visible", async ({ page, browser }) => {
    const title = `Private ${Date.now()}`
    await createMeeting(page, title)

    const other = await browser.newContext()
    const otherPage = await other.newPage()
    await loginAsNewUser(otherPage)
    await otherPage.goto('/meetings')
    await expect(otherPage.getByText('No upcoming meetings. Use the form to schedule one.')).toBeVisible()
    await expect(otherPage.getByRole('heading', { name: title })).toHaveCount(0)
    await other.close()
  })
})
