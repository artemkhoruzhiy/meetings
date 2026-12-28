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

// Written before the profile page (#55), where every test here failed. Change `describe.fixme` back to `describe`
// when implementing the page (#56) and the header link (#57).
test.describe.fixme('profile', () => {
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
    const login = await registerThroughUi(page)
    await profileLink(page, login).click()

    await saveDisplayName(page, 'Ada Lovelace')

    await expect(profileLink(page, 'Ada Lovelace')).toBeVisible()
    await page.getByRole('link', { name: 'Home' }).click()
    await expect(page.getByRole('heading', { name: 'Ada Lovelace' })).toBeVisible()

    await page.getByRole('button', { name: 'Log out' }).click()
    await submitLoginForm(page, login)
    await expect(profileLink(page, 'Ada Lovelace')).toBeVisible()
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

    await expect(page.getByText('Display name must be at most 50 characters')).toBeVisible()
    await expect(profileLink(page, login)).toBeVisible()
  })

  test('the profile is reachable from the header on a narrow screen', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 })
    const login = await loginAsNewUser(page)
    await page.goto('/')

    await profileLink(page, login).click()

    await expect(page).toHaveURL(/\/profile$/)
  })

  test('a visitor without a token is sent to the login page', async ({ page }) => {
    await page.goto('/profile')
    await expect(page).toHaveURL(/\/login$/)
  })
})
