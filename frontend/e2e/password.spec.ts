import { expect, test, type Page } from '@playwright/test'
import { loginAsNewUser, PASSWORD, registerThroughUi, storedToken, submitLoginForm } from './helpers.ts'

const NEW_PASSWORD = 'battery-staple-horse'

const currentField = (page: Page) => page.getByLabel(/^Current password/)
const newField = (page: Page) => page.getByLabel(/^New password/)
const repeatField = (page: Page) => page.getByLabel(/^Repeat new password/)

async function fillPasswords(page: Page, current: string, next: string, repeat = next) {
  await currentField(page).fill(current)
  await newField(page).fill(next)
  await repeatField(page).fill(repeat)
}

const submit = (page: Page) => page.getByRole('button', { name: 'Change password' }).click()

test.describe('password change', () => {
  test('keeps this browser logged in and logs out the other one', async ({ page, browser }) => {
    // Through the form: loginAsNewUser would put its token, by then revoked, back on every page load.
    const login = await registerThroughUi(page)
    const otherContext = await browser.newContext()
    const other = await otherContext.newPage()
    await other.goto('/login')
    await submitLoginForm(other, login)
    await expect(other.getByRole('heading', { name: login })).toBeVisible()

    await page.goto('/profile')
    const oldToken = await storedToken(page)
    await fillPasswords(page, PASSWORD, NEW_PASSWORD)
    await submit(page)

    await expect(page.getByText('Password changed.')).toBeVisible()
    for (const field of [currentField(page), newField(page), repeatField(page)]) await expect(field).toHaveValue('')

    // This browser keeps working. After the reload nothing is cached, so both texts come from authorised responses.
    await page.getByRole('link', { name: 'Schedule' }).click()
    await page.reload()
    await expect(page.getByText('No upcoming meetings. Use the form to schedule one.')).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: login })).toBeVisible()

    // The other one is sent to the login page by its next request, and a copy of the old token is worthless.
    await other.getByRole('link', { name: 'Schedule' }).click()
    await expect(other).toHaveURL(/\/login$/)
    const response = await page.request.get('/api/auth/me', { headers: { Authorization: `Bearer ${oldToken}` } })
    expect(response.status()).toBe(401)

    await submitLoginForm(other, login, PASSWORD)
    await expect(other.getByRole('alert')).toBeVisible()
    await submitLoginForm(other, login, NEW_PASSWORD)
    await expect(other.getByRole('heading', { name: 'New meeting' })).toBeVisible()
    await otherContext.close()
  })

  test('a wrong current password is reported under its field and changes nothing', async ({ page }) => {
    await loginAsNewUser(page)
    await page.goto('/profile')

    await fillPasswords(page, 'not-the-password', NEW_PASSWORD)
    await submit(page)

    await expect(currentField(page)).toHaveAccessibleDescription(/Current password is incorrect/)
    await expect(page).toHaveURL(/\/profile$/)

    // The original password is still the current one. Enter submits as well as the button.
    await currentField(page).fill(PASSWORD)
    await currentField(page).press('Enter')
    await expect(page.getByText('Password changed.')).toBeVisible()
  })

  test('a new password that breaks a rule is reported under its field', async ({ page }) => {
    await loginAsNewUser(page)
    await page.goto('/profile')

    await fillPasswords(page, PASSWORD, 'short')
    await submit(page)
    await expect(newField(page)).toHaveAccessibleDescription(/Password must be at least 8 characters/)

    await fillPasswords(page, PASSWORD, 'a'.repeat(73))
    await submit(page)
    await expect(newField(page)).toHaveAccessibleDescription(/Password must be at most 72 characters/)

    await fillPasswords(page, PASSWORD, PASSWORD)
    await submit(page)
    await expect(newField(page)).toHaveAccessibleDescription(/New password must differ from the current one/)

    await fillPasswords(page, PASSWORD, NEW_PASSWORD, 'battery-staple-house')
    await submit(page)
    await expect(repeatField(page)).toHaveAccessibleDescription(/Passwords don't match/)
    await expect(page.getByText('Password changed.')).toBeHidden()
  })

  test('the form fits a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    await loginAsNewUser(page)
    await page.goto('/profile')
    await submit(page)

    await expect(currentField(page)).toHaveAccessibleDescription(/Enter your current password/)
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375)
  })
})
