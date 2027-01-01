import { expect, test, type Page } from '@playwright/test'
import { bearer, loginWithTimeSettings } from './helpers.ts'

// The device is in New York and the account is set to Tokyo, 14 hours ahead.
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
