import { expect, test, type Locator, type Page } from '@playwright/test'
import { loginAsNewUser, storedToken } from './helpers.ts'

/**
 * A landscape picture with a colour in each quarter: red and green above, blue and white below. Black strips mark its
 * left and right edges. It is drawn by the browser so the repository needs no binary fixture.
 */
async function pngFile(page: Page) {
  const dataUrl = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 800
    canvas.height = 600
    const context = canvas.getContext('2d')!
    for (const [colour, x, y] of [
      ['#f00', 0, 0],
      ['#0f0', 400, 0],
      ['#00f', 0, 300],
      ['#fff', 400, 300],
    ] as const) {
      context.fillStyle = colour
      context.fillRect(x, y, 400, 300)
    }
    context.fillStyle = '#000'
    context.fillRect(0, 0, 40, 600)
    context.fillRect(760, 0, 40, 600)
    return canvas.toDataURL('image/png')
  })
  return { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from(dataUrl.split(',')[1], 'base64') }
}

const mainNav = (page: Page) => page.getByRole('navigation', { name: 'Main' })

const pageAvatar = (page: Page) => page.getByRole('img', { name: 'Your avatar' })

/** The header's picture is decorative (the link is named after the user), so it has no role to select it by. */
const headerAvatar = (page: Page) => mainNav(page).locator('img')

/** The colours in the avatar's corners: top left, top right, bottom left, bottom right. */
function avatarColours(page: Page) {
  return pageAvatar(page).evaluate((image: HTMLImageElement) => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 16
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0, 16, 16)
    return [
      [0, 0],
      [15, 0],
      [0, 15],
      [15, 15],
    ].map(([x, y]) => {
      const [red, green, blue] = context.getImageData(x, y, 1, 1).data.map((channel) => Math.round(channel / 255))
      const names: Record<string, string> = {
        '000': 'black',
        '100': 'red',
        '010': 'green',
        '001': 'blue',
        '111': 'white',
      }
      return names[`${red}${green}${blue}`]
    })
  })
}

const cropDialog = (page: Page) => page.getByRole('dialog', { name: 'Crop your photo' })

const cropArea = (page: Page) => cropDialog(page).getByRole('application', { name: 'Photo' })

const zoom = (page: Page) => cropDialog(page).getByRole('slider', { name: 'Zoom' })

async function choosePhoto(page: Page) {
  await page.locator('input[type=file]').setInputFiles(await pngFile(page))
  await expect(cropArea(page)).toBeVisible()
  // The dialog scales while it opens, so wait until the crop area stays put before measuring it.
  await cropArea(page).click({ trial: true })
}

async function savePhoto(page: Page) {
  await cropDialog(page).getByRole('button', { name: 'Save' }).click()
  await expect(cropDialog(page)).toBeHidden()
}

async function centreOf(locator: Locator) {
  const box = (await locator.boundingBox())!
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, size: box.width }
}

/** Presses Tab until the element has the focus. */
async function tabTo(page: Page, locator: Locator) {
  for (let presses = 0; presses < 10; presses++) {
    await page.keyboard.press('Tab')
    if (await locator.evaluate((element) => element === document.activeElement)) return
  }
  throw new Error('Tab never reached the element')
}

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

test.describe('avatar', () => {
  test.beforeEach(async ({ page }) => {
    await loginAsNewUser(page)
    await page.goto('/profile')
    await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible()
  })

  test('a cropped picture appears on the page and in the header without a reload', async ({ page }) => {
    // A reload would drop this marker.
    await page.evaluate(() => document.body.setAttribute('data-same-document', ''))

    await choosePhoto(page)
    await savePhoto(page)

    await expect(pageAvatar(page)).toBeVisible()
    await expect(headerAvatar(page)).toBeVisible()
    await expect(page.locator('body[data-same-document]')).toBeAttached()
    // Untouched, the crop is the largest square in the middle of the picture. The black edges are outside it.
    expect(await avatarColours(page)).toEqual(['red', 'green', 'blue', 'white'])
    await page.reload()
    await expect(pageAvatar(page)).toBeVisible()
    await expect(headerAvatar(page)).toBeVisible()
  })

  // Each of these zooms in and moves the picture down and to the right, which leaves only its top left corner in the
  // crop: the black edge and some of the red quarter.
  const TOP_LEFT_CORNER = ['black', 'red', 'black', 'red']

  test('the photo can be chosen, moved, zoomed and saved with the keyboard alone', async ({ page }) => {
    const photo = await pngFile(page)
    await tabTo(page, page.getByRole('button', { name: 'Upload photo' }))
    const fileChooser = page.waitForEvent('filechooser')
    await page.keyboard.press('Enter')
    await (await fileChooser).setFiles(photo)
    await expect(cropDialog(page)).toBeVisible()

    await tabTo(page, zoom(page))
    await page.keyboard.press('End')
    await page.keyboard.press('Shift+Tab')
    await expect(cropArea(page)).toBeFocused()
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowDown')
    }
    await tabTo(page, cropDialog(page).getByRole('button', { name: 'Save' }))
    await page.keyboard.press('Enter')

    await expect(cropDialog(page)).toBeHidden()
    await expect(page.getByRole('button', { name: 'Replace photo' })).toBeFocused()
    await expect(pageAvatar(page)).toBeVisible()
    expect(await avatarColours(page)).toEqual(TOP_LEFT_CORNER)
  })

  test('a photo moved and zoomed with the mouse replaces the avatar', async ({ page }) => {
    await startWithAvatar(page)
    await choosePhoto(page)

    // The thumb of the slider starts at the left end; dragging it past the right end zooms in all the way.
    const thumb = await centreOf(zoom(page).locator('xpath=ancestor::*[@data-slot="slider-thumb"]'))
    await page.mouse.move(thumb.x, thumb.y)
    await page.mouse.down()
    await page.mouse.move(thumb.x + 600, thumb.y, { steps: 5 })
    await page.mouse.up()
    const area = await centreOf(cropArea(page))
    for (let i = 0; i < 4; i++) {
      await page.mouse.move(area.x - area.size * 0.4, area.y - area.size * 0.4)
      await page.mouse.down()
      await page.mouse.move(area.x + area.size * 0.4, area.y + area.size * 0.4, { steps: 5 })
      await page.mouse.up()
    }
    await savePhoto(page)

    await expect.poll(() => avatarColours(page)).toEqual(TOP_LEFT_CORNER)
    await expect(headerAvatar(page)).toHaveAttribute('src', (await pageAvatar(page).getAttribute('src'))!)
  })

  test.describe('on a phone', () => {
    test.use({ viewport: { width: 375, height: 667 }, hasTouch: true })

    test('a photo can be moved and zoomed by touch', async ({ page }) => {
      await choosePhoto(page)
      const { x, y, size } = await centreOf(cropArea(page))
      // Playwright can only tap; gestures need the browser's own protocol.
      const browser = await page.context().newCDPSession(page)
      const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: { x: number; y: number }[]) =>
        browser.send('Input.dispatchTouchEvent', { type, touchPoints: touchPoints.map((p, id) => ({ ...p, id })) })

      // Two fingers spreading from an eighth of the crop area to half of it: four times the zoom.
      await touch('touchStart', { x: x - size / 16, y }, { x: x + size / 16, y })
      for (let step = 1; step <= 8; step++) {
        const distance = size / 16 + ((size / 4 - size / 16) * step) / 8
        await touch('touchMove', { x: x - distance, y }, { x: x + distance, y })
      }
      await touch('touchEnd')
      await expect(zoom(page)).toHaveValue('4')
      for (let i = 0; i < 4; i++) {
        await touch('touchStart', { x: x - size * 0.4, y: y - size * 0.4 })
        for (let step = 1; step <= 8; step++) {
          const moved = size * (-0.4 + step / 10)
          await touch('touchMove', { x: x + moved, y: y + moved })
        }
        await touch('touchEnd')
      }
      await savePhoto(page)

      await expect(pageAvatar(page)).toBeVisible()
      expect(await avatarColours(page)).toEqual(TOP_LEFT_CORNER)
    })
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
      message: /JPEG, PNG or WebP/,
    },
    {
      title: 'a file that only claims to be a picture',
      file: { name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a picture') },
      message: /JPEG, PNG or WebP/,
    },
  ]

  for (const { title, file, message } of rejected) {
    test(`${title} is rejected without being uploaded and the avatar stays`, async ({ page }) => {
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

  test('removing the avatar after a confirmation brings back the initials', async ({ page }) => {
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
    // The button that had the focus is gone; without help the focus would be lost.
    await expect(page.getByRole('button', { name: 'Upload photo' })).toBeFocused()
  })
})
