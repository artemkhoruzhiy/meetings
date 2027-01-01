import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { clearToken, getToken, setToken } from '@/api/token'
import { inAnHour } from '@/test/token'
import { PasswordForm } from './PasswordForm'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const renewed = () => json({ token: 'new.token.value', tokenType: 'Bearer', expiresAt: inAnHour() })
const refused = (errors: Record<string, string>) => json({ detail: 'Some fields are invalid', errors }, 400)

function stubFetch(...responses: Response[]) {
  const fetch = vi.fn()
  for (const response of responses) fetch.mockResolvedValueOnce(response)
  vi.stubGlobal('fetch', fetch)
  return fetch
}

function renderForm() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PasswordForm login="alice" />
    </QueryClientProvider>,
  )
}

const currentField = () => screen.getByLabelText(/^Current password/)
const newField = () => screen.getByLabelText(/^New password/)
const repeatField = () => screen.getByLabelText(/^Repeat new password/)

/** Types a value and leaves the field, as a user would: the browser fires `change` on the way out. */
function fill(field: HTMLElement, value: string) {
  fireEvent.input(field, { target: { value } })
  fireEvent(field, new Event('change', { bubbles: true }))
}

function fillAll(current: string, next: string, repeat = next) {
  fill(currentField(), current)
  fill(newField(), next)
  fill(repeatField(), repeat)
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Change password' }))

const describedBy = (message: string) => expect.stringContaining(message)

beforeEach(() => {
  localStorage.clear()
  setToken('old.token.value', inAnHour())
})

test('changes the password, stores the returned token and clears the fields', async () => {
  const fetch = stubFetch(renewed())
  renderForm()

  fillAll('correct-horse-battery', 'battery-staple-horse')
  submit()

  expect(await screen.findByText('Password changed.')).toBeInTheDocument()
  expect(fetch).toHaveBeenCalledExactlyOnceWith(
    '/api/profile/password',
    expect.objectContaining({
      method: 'PUT',
      body: JSON.stringify({ currentPassword: 'correct-horse-battery', newPassword: 'battery-staple-horse' }),
    }),
  )
  expect(getToken()).toBe('new.token.value')
  for (const field of [currentField(), newField(), repeatField()]) {
    expect(field).toHaveValue('')
    expect(field).not.toHaveAttribute('aria-invalid')
  }
})

test.each([
  ['logged out', clearToken, null],
  ['logged in as somebody else', () => setToken('other.token.value', inAnHour()), 'other.token.value'],
])('ignores the returned token when the user has %s meanwhile', async (_, meanwhile, expected) => {
  let respond!: (response: Response) => void
  vi.stubGlobal(
    'fetch',
    vi.fn(() => new Promise<Response>((resolve) => (respond = resolve))),
  )
  renderForm()
  fillAll('correct-horse-battery', 'battery-staple-horse')
  submit()
  expect(await screen.findByText('Changing…')).toBeInTheDocument()

  meanwhile()
  respond(renewed())

  expect(await screen.findByText('Password changed.')).toBeInTheDocument()
  expect(getToken()).toBe(expected)
})

test.each([
  ['types again', () => fireEvent.input(currentField(), { target: { value: 'b' } })],
  ['submits the cleared form', submit],
])('takes the success message away when the user %s', async (_, next) => {
  stubFetch(renewed())
  renderForm()
  fillAll('correct-horse-battery', 'battery-staple-horse')
  submit()
  expect(await screen.findByText('Password changed.')).toBeInTheDocument()

  next()

  await waitFor(() => expect(screen.queryByText('Password changed.')).not.toBeInTheDocument())
})

test('fails at once without a connection, instead of changing the password later', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  onlineManager.setOnline(false)
  try {
    renderForm()
    fillAll('correct-horse-battery', 'battery-staple-horse')
    submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
  } finally {
    onlineManager.setOnline(true)
  }
})

test('shows a wrong current password under its field and stays logged in', async () => {
  stubFetch(refused({ currentPassword: 'Current password is incorrect' }))
  renderForm()

  fillAll('not-the-password', 'battery-staple-horse')
  submit()

  await waitFor(() => expect(currentField()).toHaveAccessibleDescription(describedBy('Current password is incorrect')))
  expect(getToken()).toBe('old.token.value')
  expect(newField()).toHaveValue('battery-staple-horse')
  expect(screen.queryByText('Password changed.')).not.toBeInTheDocument()
})

test("shows the backend's message about the new password under its field", async () => {
  stubFetch(refused({ newPassword: 'New password must differ from the current one' }))
  renderForm()

  fillAll('correct-horse-battery', 'correct-horse-battery')
  submit()

  await waitFor(() =>
    expect(newField()).toHaveAccessibleDescription(describedBy('New password must differ from the current one')),
  )
})

test.each([
  ['short', 'Password must be at least 8 characters'],
  ['a'.repeat(73), 'Password must be at most 72 characters'],
])('rejects a new password of the wrong length without asking the backend', async (password, message) => {
  const fetch = stubFetch()
  renderForm()

  fillAll('correct-horse-battery', password)
  submit()

  await waitFor(() => expect(newField()).toHaveAccessibleDescription(describedBy(message)))
  expect(fetch).not.toHaveBeenCalled()
})

test('asks for every field that was left empty', async () => {
  const fetch = stubFetch()
  renderForm()

  submit()

  await waitFor(() => expect(currentField()).toHaveAccessibleDescription(describedBy('Enter your current password')))
  expect(newField()).toHaveAccessibleDescription(describedBy('Enter a new password'))
  expect(repeatField()).toHaveAccessibleDescription(describedBy('Repeat the new password'))
  expect(fetch).not.toHaveBeenCalled()
})

test('a mismatch is reported, and goes away when either field is corrected', async () => {
  const fetch = stubFetch(renewed())
  renderForm()

  fillAll('correct-horse-battery', 'battery-staple-house', 'battery-staple-horse')
  submit()

  await waitFor(() => expect(repeatField()).toHaveAccessibleDescription(describedBy("Passwords don't match")))
  expect(fetch).not.toHaveBeenCalled()

  fill(newField(), 'battery-staple-horse')
  await waitFor(() => expect(repeatField()).not.toHaveAttribute('aria-invalid'))

  // Nor does it come back with the cleared fields.
  submit()
  expect(await screen.findByText('Password changed.')).toBeInTheDocument()
  expect(repeatField()).toHaveValue('')
  expect(repeatField()).not.toHaveAttribute('aria-invalid')
})

test('shows other failures for the whole form and keeps what was typed', async () => {
  stubFetch(json({ detail: 'Database is down' }, 500))
  renderForm()

  fillAll('correct-horse-battery', 'battery-staple-horse')
  submit()

  expect(await screen.findByRole('alert')).toHaveTextContent('Database is down')
  expect(currentField()).toHaveValue('correct-horse-battery')
})

test('each password can be shown on its own', () => {
  renderForm()

  fireEvent.click(screen.getByRole('button', { name: 'Show new password' }))

  expect(newField()).toHaveAttribute('type', 'text')
  expect(currentField()).toHaveAttribute('type', 'password')
  expect(screen.getByRole('button', { name: 'Hide new password' })).toBeInTheDocument()
})

test('tells password managers whose password it is', () => {
  renderForm()

  expect(document.querySelector('input[autocomplete="username"]')).toHaveValue('alice')
  expect(currentField()).toHaveAttribute('autocomplete', 'current-password')
  expect(newField()).toHaveAttribute('autocomplete', 'new-password')
  expect(repeatField()).toHaveAttribute('autocomplete', 'new-password')
})
