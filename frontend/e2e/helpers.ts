import { expect, type Page } from '@playwright/test'

export const PASSWORD = 'correct-horse-battery'

/** The localStorage key and shape of the stored token; keep in step with src/api/token.ts. */
const TOKEN_KEY = 'meetings.auth'

/** A login no other test (or earlier run) has used, so tests never share data. */
export function uniqueLogin(): string {
  return `e2e-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

/** Creates an account through the registration form and waits until the app logs in and shows the home page. */
export async function registerThroughUi(page: Page) {
  const login = uniqueLogin()
  await page.goto('/register')
  await page.getByLabel(/^Login/).fill(login)
  await page.getByLabel(/^Password/).fill(PASSWORD)
  await page.getByRole('button', { name: 'Create account' }).click()
  await expect(page.getByRole('heading', { name: login })).toBeVisible()
  return login
}

/** Fills in and submits the login form that is on screen. It doesn't wait for the result. */
export async function submitLoginForm(page: Page, login: string, password = PASSWORD) {
  await page.getByLabel(/^Login/).fill(login)
  await page.getByLabel(/^Password/).fill(password)
  await page.getByRole('button', { name: 'Log in' }).click()
}

/** A fresh user who is already logged in, via the API instead of the forms, so tests start fast. */
export async function loginAsNewUser(page: Page) {
  const { login, token, expiresAt } = await createUser(page)
  await storeToken(page, token, expiresAt)
  return login
}

/**
 * Like `loginAsNewUser`, for a user who has chosen a time zone and format. The browser takes the token as valid for
 * good, so the test may move the page's clock. Returns the token, for API calls.
 */
export async function loginWithTimeSettings(
  page: Page,
  settings: { timeZone: string | null; timeFormat: 'TWENTY_FOUR_HOUR' | 'TWELVE_HOUR' },
) {
  const { token } = await createUser(page)
  const response = await page.request.put('/api/profile/preferences', { headers: bearer(token), data: settings })
  expect(response.ok()).toBe(true)
  await storeToken(page, token, '9999-12-31T00:00:00Z')
  return token
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

async function createUser(page: Page) {
  const login = uniqueLogin()
  const register = await page.request.post('/api/auth/register', { data: { login, password: PASSWORD } })
  expect(register.status()).toBe(201)
  const response = await page.request.post('/api/auth/login', { data: { login, password: PASSWORD } })
  expect(response.ok()).toBe(true)
  const { token, expiresAt } = (await response.json()) as { token: string; expiresAt: string }
  return { login, token, expiresAt }
}

/** Puts a token in localStorage before any page script runs, as if the user had logged in earlier. */
export async function storeToken(page: Page, token: string, expiresAt: string) {
  await page.addInitScript(
    ([key, value]) => localStorage.setItem(key, value),
    [TOKEN_KEY, JSON.stringify({ token, expiresAt })],
  )
}

/** The logged-in user's token, for API calls a test makes itself. The app must be open in the page. */
export function storedToken(page: Page): Promise<string> {
  return page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).token, TOKEN_KEY)
}

/** Creates a meeting through the form on /meetings, starting at the first free slot. */
export async function createMeeting(page: Page, title: string) {
  await page.goto('/meetings')
  await page.getByLabel(/^Title/).fill(title)
  await page.getByRole('button', { name: /Starts/ }).click()
  await page.getByRole('option').first().click()
  await page.getByRole('button', { name: 'Create meeting' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
}
