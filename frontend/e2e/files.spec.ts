import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'
import { createMeeting, loginAsNewUser } from './helpers.ts'

async function openFilesDialog(page: Page, title: string) {
  await page.getByRole('button', { name: `Files for ${title}` }).click()
  const dialog = page.getByRole('dialog', { name: 'Files' })
  await expect(dialog).toBeVisible()
  return dialog
}

test.describe('meeting files', () => {
  let title: string

  test.beforeEach(async ({ page }) => {
    await loginAsNewUser(page)
    title = `Files meeting ${Date.now()}`
    await createMeeting(page, title)
  })

  test('upload, download and delete a file', async ({ page }) => {
    const dialog = await openFilesDialog(page, title)
    await expect(dialog.getByText('No files yet.')).toBeVisible()

    await dialog.locator('input[type=file]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Agenda\n1. Hello\n'),
    })

    // The file is listed straight away and its background check moves it from Processing to Ready.
    await expect(dialog.getByRole('link', { name: 'Download notes.txt' })).toBeVisible()
    await expect(dialog.getByText('Ready', { exact: true })).toBeVisible({ timeout: 30_000 })

    const download = page.waitForEvent('download')
    await dialog.getByRole('link', { name: 'Download notes.txt' }).click()
    const saved = await download
    expect(saved.suggestedFilename()).toBe('notes.txt')
    expect(await readFile(await saved.path(), 'utf8')).toBe('Agenda\n1. Hello\n')

    await dialog.getByRole('button', { name: 'Delete notes.txt' }).click()
    await page.getByRole('alertdialog').getByRole('button', { name: 'Delete file' }).click()
    await expect(dialog.getByText('No files yet.')).toBeVisible()
  })

  test('the meeting row shows how many files it has', async ({ page }) => {
    const dialog = await openFilesDialog(page, title)
    await dialog.locator('input[type=file]').setInputFiles([
      { name: 'one.txt', mimeType: 'text/plain', buffer: Buffer.from('one') },
      { name: 'two.txt', mimeType: 'text/plain', buffer: Buffer.from('two') },
    ])
    await expect(dialog.getByRole('link', { name: 'Download two.txt' })).toBeVisible()
    await page.keyboard.press('Escape')

    await expect(page.getByText('· 2 files')).toBeVisible()
  })

  test('an unsupported file type is rejected with a reason and nothing is uploaded', async ({ page }) => {
    const dialog = await openFilesDialog(page, title)
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'script.exe',
      mimeType: 'application/octet-stream',
      buffer: Buffer.from('MZ'),
    })

    await expect(dialog.getByText("Didn't upload script.exe")).toBeVisible()
    await expect(dialog.getByText(/This type isn't supported/)).toBeVisible()
    await expect(dialog.getByText('No files yet.')).toBeVisible()
  })

  test('deleting a meeting with files warns about them', async ({ page }) => {
    const dialog = await openFilesDialog(page, title)
    await dialog.locator('input[type=file]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('hello'),
    })
    await expect(dialog.getByRole('link', { name: 'Download notes.txt' })).toBeVisible()
    await page.keyboard.press('Escape')

    await page.getByRole('button', { name: `Delete ${title}` }).click()
    const confirm = page.getByRole('alertdialog')
    await expect(confirm.getByText(/together with its file/)).toBeVisible()
    await confirm.getByRole('button', { name: 'Delete meeting' }).click()
    await expect(page.getByRole('heading', { name: title })).toHaveCount(0)
  })
})
