import { expect, test, type Page } from '@playwright/test'
import { loginAsNewUser, registerThroughUi, submitLoginForm } from './helpers.ts'

/** The header link to the profile; its name is the display name, or the login without one. */
function profileLink(page: Page, name: string) {
  return page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name })
}

async function saveDisplayName(page: Page, name: string) {
  await page.getByLabel(/^Display name/).fill(name)
  await page.getByRole('button', { name: 'Save' }).click()
}

test.describe('profile page', () => {
  test('shows a read-only login and keeps a saved display name', async ({ page }) => {
    const login = await loginAsNewUser(page)
    await page.goto('/profile')
    await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
    await expect(page.getByLabel(/^Login/)).toHaveValue(login)
    await expect(page.getByLabel(/^Login/)).not.toBeEditable()

    await saveDisplayName(page, '  Ada Lovelace  ')

    await expect(page.getByText('Display name saved.')).toBeVisible()
    await expect(page.getByLabel(/^Display name/)).toHaveValue('Ada Lovelace')
    await page.reload()
    await expect(page.getByLabel(/^Display name/)).toHaveValue('Ada Lovelace')
  })

  test('rejects a display name over 50 characters under the field', async ({ page }) => {
    await loginAsNewUser(page)
    await page.goto('/profile')

    await saveDisplayName(page, 'a'.repeat(51))

    await expect(page.getByLabel(/^Display name/)).toHaveAccessibleDescription(
      /Display name must be at most 50 characters/,
    )
  })

  test('keeps the display name read-only while it is being saved', async ({ page }) => {
    await loginAsNewUser(page)
    const { promise: held, resolve: release } = Promise.withResolvers<void>()
    await page.route('**/api/profile', async (route) => {
      await held
      await route.continue()
    })
    await page.goto('/profile')

    await saveDisplayName(page, 'Ada Lovelace')

    await expect(page.getByLabel(/^Display name/)).not.toBeEditable()
    release()
    await expect(page.getByText('Display name saved.')).toBeVisible()
    await expect(page.getByLabel(/^Display name/)).toBeEditable()
  })

  test('sends a visitor without a token to the login page', async ({ page }) => {
    await page.goto('/profile')
    await expect(page).toHaveURL(/\/login$/)
  })
})

test.describe('profile header link', () => {
  test('the header link opens the profile with a read-only login', async ({ page }) => {
    const login = await loginAsNewUser(page)
    await page.goto('/')

    await profileLink(page, login).click()

    await expect(page).toHaveURL(/\/profile$/)
    await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
    await expect(page.getByLabel(/^Login/)).toHaveValue(login)
    await expect(page.getByLabel(/^Login/)).not.toBeEditable()
  })

  test('a saved display name is shown without a reload and after signing in again', async ({ page }) => {
    // Through the form: loginAsNewUser would put its token back on every page load, also after logging out.
    const login = await registerThroughUi(page)
    await profileLink(page, login).click()

    // A reload would drop this marker.
    await page.evaluate(() => document.body.setAttribute('data-same-document', ''))
    await saveDisplayName(page, 'Ada Lovelace')

    await expect(profileLink(page, 'Ada Lovelace')).toBeVisible()
    await expect(page.locator('body[data-same-document]')).toBeAttached()
    await page.getByRole('button', { name: 'Log out' }).click()
    await submitLoginForm(page, login)
    await expect(profileLink(page, 'Ada Lovelace')).toBeVisible()
  })

  // Change back to `test` once the home greeting shows the display name (#58).
  test.fixme('the home page greets the user by the display name', async ({ page }) => {
    await loginAsNewUser(page)
    await page.goto('/profile')
    await saveDisplayName(page, 'Ada Lovelace')
    await expect(profileLink(page, 'Ada Lovelace')).toBeVisible()

    await page.getByRole('link', { name: 'Home' }).click()

    await expect(page.getByRole('heading', { name: 'Ada Lovelace' })).toBeVisible()
  })

  test('clearing the display name brings back the login', async ({ page }) => {
    const login = await loginAsNewUser(page)
    await page.goto('/profile')
    await saveDisplayName(page, 'Ada Lovelace')
    await expect(profileLink(page, 'Ada Lovelace')).toBeVisible()

    await saveDisplayName(page, '   ')

    await expect(profileLink(page, login)).toBeVisible()
    await expect(page.getByLabel(/^Display name/)).toHaveValue('')
  })

  test('a display name over 50 characters is rejected under the field', async ({ page }) => {
    const login = await loginAsNewUser(page)
    await page.goto('/profile')

    await saveDisplayName(page, 'a'.repeat(51))

    await expect(page.getByLabel(/^Display name/)).toHaveAccessibleDescription(
      /Display name must be at most 50 characters/,
    )
    await expect(profileLink(page, login)).toBeVisible()
  })

  test('the profile is reachable from the header on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    const login = await loginAsNewUser(page)
    await page.goto('/')

    await profileLink(page, login).click()

    await expect(page).toHaveURL(/\/profile$/)
  })

  test('a long display name does not widen the page', async ({ page }) => {
    await loginAsNewUser(page)
    const name = 'W'.repeat(50)
    await page.goto('/profile')
    await saveDisplayName(page, name)

    for (const width of [375, 640, 1280]) {
      await page.setViewportSize({ width, height: 800 })
      await expect(profileLink(page, name)).toBeInViewport({ ratio: 1 })
      await expect(page.getByRole('button', { name: 'Log out' })).toBeInViewport({ ratio: 1 })
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    }
  })
})
