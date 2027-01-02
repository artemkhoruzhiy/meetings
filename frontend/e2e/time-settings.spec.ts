import { expect, test, type Page } from '@playwright/test'
import { bearer, loginWithTimeSettings, submitLoginForm } from './helpers.ts'

// The device is in New York. The accounts are set to Tokyo, 14 hours ahead, or change to or from it.
test.use({ timezoneId: 'America/New_York' })

// 01:05 on 16 January in Tokyo, while it is still 11:05 on 15 January in New York.
const NOW = '2030-01-15T16:05:00Z'

test.beforeEach(({ page }) => page.clock.setFixedTime(NOW))

async function addMeeting(page: Page, token: string, title: string, startsAt: string, endsAt: string) {
  const response = await page.request.post('/api/meetings', {
    headers: bearer(token),
    data: { title, startsAt, endsAt },
  })
  expect(response.status()).toBe(201)
}

for (const { timeFormat, range } of [
  { timeFormat: 'TWENTY_FOUR_HOUR', range: ['21:00', '22:30'] },
  { timeFormat: 'TWELVE_HOUR', range: ['9:00 pm', '10:30 pm'] },
] as const) {
  test(`meetings are shown in the zone of the account (${timeFormat})`, async ({ page }) => {
    const token = await loginWithTimeSettings(page, { timeZone: 'Asia/Tokyo', timeFormat })
    // In New York this is 07:00 tomorrow.
    await addMeeting(page, token, 'Review', '2030-01-16T12:00:00Z', '2030-01-16T13:30:00Z')
    // Still 16 January in New York.
    await addMeeting(page, token, 'Night shift', '2030-01-16T16:00:00Z', '2030-01-16T17:00:00Z')

    await page.goto('/meetings')
    const today = page.getByRole('region', { name: 'Today 16 January' })
    await expect(today.getByText(range.join('–'), { exact: true })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Tomorrow 17 January' }).getByText('Night shift')).toBeVisible()

    await page.goto('/')
    const nextUp = page.getByRole('list', { name: 'Next up' })
    await expect(nextUp.getByText(`Today, ${range.join(' – ')}`)).toBeVisible()
  })
}

test('a meeting is created in the zone and format of the account', async ({ page }) => {
  await loginWithTimeSettings(page, { timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' })
  await page.goto('/meetings')

  // The calendar opens on Tokyo's today. The 15th, today in New York, is already in the past.
  await page.getByRole('button', { name: /Open calendar/ }).click()
  await expect(page.getByRole('button', { name: /^Today, Wednesday,? 16 January 2030/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /15 January 2030/ })).toBeDisabled()
  await page.keyboard.press('Escape')

  await page.getByLabel(/^Title/).fill('Planning')
  await page.getByRole('button', { name: /Starts/ }).click()
  await expect(page.getByRole('option').first()).toHaveText('1:15 am')
  await page.getByRole('option', { name: '10:00 am', exact: true }).click()
  await expect(page.getByRole('button', { name: /Ends/ })).toContainText('11:00 am')

  const request = page.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/api/meetings'))
  await page.getByRole('button', { name: 'Create meeting' }).click()
  expect((await request).postDataJSON()).toMatchObject({
    startsAt: '2030-01-16T01:00:00.000Z',
    endsAt: '2030-01-16T02:00:00.000Z',
  })
  await expect(page.getByRole('region', { name: 'Today 16 January' }).getByText('10:00 am–11:00 am')).toBeVisible()
})

/** Opens the profile through the header, without a reload. */
async function openProfile(page: Page) {
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: /^e2e-/ }).click()
  await expect(page.getByRole('heading', { name: 'Date and time' })).toBeVisible()
}

/** Finds a time zone by typing part of its name, and picks it. */
async function pickTimeZone(page: Page, search: string, name: string) {
  await page.getByRole('button', { name: /Time zone/ }).click()
  await page.getByRole('searchbox', { name: 'Search time zones' }).fill(search)
  await page.getByRole('option', { name, exact: true }).click()
}

async function saveTimeSettings(page: Page) {
  await page.getByRole('button', { name: 'Save time settings' }).click()
  await expect(page.getByText('Time settings saved.')).toBeVisible()
}

test('a zone and format chosen in the profile apply at once, and in another browser', async ({ page, browser }) => {
  const token = await loginWithTimeSettings(page, { timeZone: null, timeFormat: 'TWENTY_FOUR_HOUR' })
  await addMeeting(page, token, 'Review', '2030-01-16T12:00:00Z', '2030-01-16T13:30:00Z')
  await page.goto('/')
  const nextUp = page.getByRole('list', { name: 'Next up' })
  await expect(nextUp.getByText('Tomorrow, 07:00 – 08:30')).toBeVisible()

  // A reload would drop this marker.
  await page.evaluate(() => document.body.setAttribute('data-same-document', ''))
  await openProfile(page)
  const login = await page.getByLabel(/^Login/).inputValue()
  await pickTimeZone(page, 'tokyo', 'Asia/Tokyo')
  // By its text: the radio itself is hidden under a drawn one.
  await page.getByText('12-hour (9:00 pm)').click()
  await saveTimeSettings(page)

  // The pages load the user again when they open. Without that, only what the save has left can change the times.
  await page.route('**/api/auth/me', (route) => route.abort())
  await page.getByRole('link', { name: 'Home' }).click()
  await expect(nextUp.getByText('Today, 9:00 pm – 10:30 pm')).toBeVisible()
  await page.getByRole('link', { name: 'Schedule' }).click()
  const today = page.getByRole('region', { name: 'Today 16 January' })
  await expect(today.getByText('9:00 pm–10:30 pm', { exact: true })).toBeVisible()
  await expect(page.locator('body[data-same-document]')).toBeAttached()

  // Its clock isn't fixed, so the day is a date there.
  const otherContext = await browser.newContext({ timezoneId: 'Europe/Warsaw' })
  const other = await otherContext.newPage()
  await other.goto('/login')
  await submitLoginForm(other, login)
  const otherNextUp = other.getByRole('list', { name: 'Next up' })
  await expect(otherNextUp.getByText('Wed 16 Jan, 9:00 pm – 10:30 pm')).toBeVisible()
  await openProfile(other)
  await expect(other.getByRole('button', { name: /Time zone/ })).toContainText('Asia/Tokyo')
  await expect(other.getByRole('radio', { name: /^12-hour/ })).toBeChecked()
  await otherContext.close()
})

test('a zone is found by its IANA id and by the region it belongs to now', async ({ page }) => {
  await loginWithTimeSettings(page, { timeZone: null, timeFormat: 'TWENTY_FOUR_HOUR' })
  await page.goto('/profile')
  await page.getByRole('button', { name: /Time zone/ }).click()
  const search = page.getByRole('searchbox', { name: 'Search time zones' })

  await search.fill('America/New_York')
  await expect(page.getByRole('option')).toHaveText(['Automatic (America/New York)', 'America/New York'])
  // Chromium lists it as America/Buenos_Aires. Phone keyboards add the space at the end.
  await search.fill('argentina/buenos ')
  await expect(page.getByRole('option')).toHaveText(['America/Argentina/Buenos Aires'])
})

test('"Automatic" is the first zone and brings back the zone of the device', async ({ page }) => {
  const token = await loginWithTimeSettings(page, { timeZone: 'Asia/Tokyo', timeFormat: 'TWENTY_FOUR_HOUR' })
  await addMeeting(page, token, 'Review', '2030-01-16T12:00:00Z', '2030-01-16T13:30:00Z')
  await page.goto('/profile')

  await page.getByRole('button', { name: /Time zone/ }).click()
  await expect(page.getByRole('option').first()).toHaveText('Automatic (America/New York)')
  await page.getByRole('option').first().click()
  await saveTimeSettings(page)

  await page.getByRole('link', { name: 'Home' }).click()
  await expect(page.getByRole('list', { name: 'Next up' }).getByText('Tomorrow, 07:00 – 08:30')).toBeVisible()
})
