import { expect, test } from '@playwright/test'
import { PASSWORD, registerThroughUi, storeToken, submitLoginForm, uniqueLogin } from './helpers.ts'

test.describe('authentication', () => {
  test('a visitor without a token is sent to the login page', async ({ page }) => {
    await page.goto('/meetings')
    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible()
  })

  test('registering logs the user in; logging out and back in works', async ({ page }) => {
    const login = await registerThroughUi(page)
    await expect(page).toHaveURL('/')
    await expect(page.getByText('Welcome back')).toBeVisible()

    await page.getByRole('button', { name: 'Log out' }).click()
    await expect(page).toHaveURL(/\/login$/)

    await submitLoginForm(page, login)
    await expect(page.getByRole('heading', { name: login })).toBeVisible()
  })

  test('the session survives a reload', async ({ page }) => {
    const login = await registerThroughUi(page)
    await page.reload()
    await expect(page.getByRole('heading', { name: login })).toBeVisible()
  })

  test('a token the backend rejects sends the user back to the login page', async ({ page }) => {
    await storeToken(page, 'not-a-real-token', new Date(Date.now() + 3_600_000).toISOString())
    await page.goto('/')
    await expect(page).toHaveURL(/\/login$/)
    expect(await page.evaluate(() => localStorage.getItem('meetings.auth'))).toBeNull()
  })

  test('a wrong password shows an error and stays on the login page', async ({ page }) => {
    const login = await registerThroughUi(page)
    await page.getByRole('button', { name: 'Log out' }).click()

    await submitLoginForm(page, login, 'not-the-password')

    await expect(page.getByRole('alert')).toBeVisible()
    await expect(page).toHaveURL(/\/login$/)
  })

  test('a taken login is reported on the registration form', async ({ page }) => {
    const login = await registerThroughUi(page)
    await page.getByRole('button', { name: 'Log out' }).click()

    await page.goto('/register')
    await page.getByLabel(/^Login/).fill(login)
    await page.getByLabel(/^Password/).fill(PASSWORD)
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page.getByText(/taken|exists/i)).toBeVisible()
    await expect(page).toHaveURL(/\/register$/)
  })

  test('a short password is rejected before anything is sent', async ({ page }) => {
    await page.goto('/register')
    await page.getByLabel(/^Login/).fill(uniqueLogin())
    await page.getByLabel(/^Password/).fill('short')
    await page.getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByText('Password must be at least 8 characters')).toBeVisible()
  })

  test('if the login after registering fails, the user lands on the login page with a notice', async ({ page }) => {
    await page.route('**/api/auth/login', (route) =>
      route.fulfill({ status: 500, contentType: 'application/problem+json', body: '{"detail":"Down"}' }),
    )
    const login = uniqueLogin()
    await page.goto('/register')
    await page.getByLabel(/^Login/).fill(login)
    await page.getByLabel(/^Password/).fill(PASSWORD)
    await page.getByRole('button', { name: 'Create account' }).click()

    await expect(page).toHaveURL(/\/login$/)
    await expect(page.getByText('Your account was created. Log in to continue.')).toBeVisible()
    await expect(page.getByLabel(/^Login/)).toHaveValue(login)
  })
})
