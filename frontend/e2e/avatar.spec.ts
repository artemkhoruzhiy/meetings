import { expect, test, type Page } from '@playwright/test'
import { loginAsNewUser, storedToken } from './helpers.ts'

/** A small landscape picture, drawn by the browser so the repository needs no binary fixture. */
async function pngFile(page: Page) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 600
    const context = canvas.getContext('2d')!
    context.fillStyle = '#c0392b'
    context.fillRect(0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/png')
  })
  return { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') }
}

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' })

const pageAvatar = (page: Page) => page.getByRole('img', { name: 'Your avatar' })

/** The header's picture is decorative (the link is named after the user), so it has no role to select it by. */
const headerAvatar = (page: Page) => mainNav(page).locator('img')

const isAvatarUrl = (url: string) => url.endsWith('/api/profile/avatar')

/** Gives the user an avatar through the API, for tests about what happens to an existing one. */
async function startWithAvatar(page: Page) {
  const response = await page.request.put('/api/profile/avatar', {
    headers: { Authorization: `Bearer ${await storedToken(page)}` },
    multipart: { file: await pngFile(page) },
  })
  expect(response.ok()).toBe(true)
  await page.reload()
  await expect(pageAvatar(page)).toBeVisible()
  await expect(headerAvatar(page)).toBeVisible()
}

// Each test was seen failing before the avatar UI existed. Turn .fixme off with the issue that makes the test pass:
// upload in #68, rejected files in #67, removal in #69.
test.describe('avatar', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsNewUser(page)
    await page.goto('/profile')
    await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
  })

  test.fixme('a cropped picture appears on the page and in the header without a reload', async ({ page }) => {
    // A reload would drop this marker.
    await page.evaluate(() => document.body.setAttribute('data-same-document', ''))

    await page.locator('input[type=file]').setInputFiles(await pngFile(page))
    const dialog = page.getByRole('dialog', { name: 'Crop your photo' })
    await dialog.getByRole('button', { name: 'Save' }).click()

    await expect(dialog).toBeHidden()
    await expect(pageAvatar(page)).toBeVisible()
    await expect(headerAvatar(page)).toBeVisible()
    await expect(page.locator('body[data-same-document]')).toBeAttached()
    // The picture is landscape, so a square one was cropped. NaN until it has loaded.
    await expect
      .poll(() => pageAvatar(page).evaluate((image: HTMLImageElement) => image.naturalWidth / image.naturalHeight))
      .toBe(1)
    await page.reload()
    await expect(pageAvatar(page)).toBeVisible()
    await expect(headerAvatar(page)).toBeVisible()
  })

  const rejected = [
    {
      title: 'a file over 5 MB',
      file: { name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(5 * 1024 * 1024 + 1) },
      message: /5 MB/,
    },
    {
      title: 'a file of another type',
      file: { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('not a picture') },
      message: /JPEG, PNG (or|and) WebP/,
    },
  ]

  for (const { title, file, message } of rejected) {
    test.fixme(`${title} is rejected without being uploaded and the avatar stays`, async ({ page }) => {
      await startWithAvatar(page)
      let uploads = 0
      page.on('request', (request) => {
        if (request.method() === 'PUT' && isAvatarUrl(request.url())) uploads++
      })

      await page.locator('input[type=file]').setInputFiles(file)

      await expect(page.getByRole('alert')).toContainText(message)
      await expect(page.getByRole('dialog')).toBeHidden()
      await expect(pageAvatar(page)).toBeVisible()
      await expect(headerAvatar(page)).toBeVisible()
      expect(uploads).toBe(0)
    })
  }

  test.fixme('removing the avatar after a confirmation brings back the initials', async ({ page }) => {
    await startWithAvatar(page)
    const removal = page.waitForResponse(
      (response) => response.request().method() === 'DELETE' && isAvatarUrl(response.url()),
    )

    await page.getByRole('button', { name: 'Remove' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Remove' }).click()

    expect((await removal).status()).toBe(204)
    await expect(pageAvatar(page)).toBeHidden()
    await expect(headerAvatar(page)).toBeHidden()
    // loginAsNewUser logs in as "e2e-…", so the initials are "E".
    await expect(page.getByRole('main').getByText('E', { exact: true })).toBeVisible()
    await expect(mainNav(page).getByText('E', { exact: true })).toBeVisible()
  })
})
