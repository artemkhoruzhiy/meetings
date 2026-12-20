import { stubBlobDownload } from '@/test/download'
import { saveFile } from './saveFile'

test('saves the blob under the given name and leaves no link behind', () => {
  const saved = stubBlobDownload()

  saveFile(new Blob(['abc']), 'Отчёт за квартал.pdf')

  expect(saved).toEqual([{ name: 'Отчёт за квартал.pdf', href: 'blob:stub' }])
  expect(document.querySelector('a[download]')).toBeNull()
})
