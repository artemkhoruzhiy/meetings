import { fireEvent, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { RequireAuth } from '@/app/RequireAuth'
import { getToken } from '@/api/token'
import { LoginPage } from './LoginPage'
import { RegisterPage } from './RegisterPage'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const token = () => ({ token: 'a.b.c', tokenType: 'Bearer', expiresAt: new Date(Date.now() + 3600_000).toISOString() })
const user = { id: '1', login: 'bob', displayName: null, createdAt: '2030-01-01T00:00:00Z' }

function renderRegister() {
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { element: <RequireAuth />, children: [{ path: '/', element: <p>Home page</p> }] },
    ],
    { initialEntries: ['/register'] },
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

async function fillAndSubmit(login: string, password: string) {
  fireEvent.change(await screen.findByLabelText(/^Login/), { target: { value: login } })
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }))
}

beforeEach(() => localStorage.clear())

test('states the password rule before the user submits', async () => {
  renderRegister()

  expect(await screen.findByLabelText(/^Password/)).toHaveAccessibleDescription('At least 8 characters.')
})

test('explains that a password is too long instead of cutting it off', async () => {
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  renderRegister()

  await fillAndSubmit('bob', 'a'.repeat(73))

  expect(await screen.findByText('Password must be at most 72 characters')).toBeInTheDocument()
  expect(screen.getByLabelText(/^Password/)).toHaveValue('a'.repeat(73))
  expect(fetchMock).not.toHaveBeenCalled()
})

test('registers a new account and logs straight in', async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(json(user, 201)).mockResolvedValueOnce(json(token()))
  vi.stubGlobal('fetch', fetchMock)
  renderRegister()

  await fillAndSubmit('bob', 'correct-horse-battery')

  expect(await screen.findByText('Home page')).toBeInTheDocument()
  expect(getToken()).toBe('a.b.c')
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/auth/register', '/api/auth/login'])
})

test('shows a taken login under the login field', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ status: 409, detail: "Login 'bob' is already taken" }, 409)))
  renderRegister()

  await fillAndSubmit('bob', 'correct-horse-battery')

  const login = screen.getByLabelText(/^Login/)
  expect(await screen.findByText("Login 'bob' is already taken")).toBeInTheDocument()
  expect(login).toHaveAttribute('aria-invalid', 'true')
  expect(login).toHaveAccessibleDescription(expect.stringContaining("Login 'bob' is already taken"))
})

test('shows backend validation errors next to their fields', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      json(
        {
          status: 400,
          detail: 'Some fields are invalid',
          errors: { password: 'Password must be 8 to 72 characters' },
        },
        400,
      ),
    ),
  )
  renderRegister()

  await fillAndSubmit('bob', 'correct-horse-battery')

  expect(await screen.findByText('Password must be 8 to 72 characters')).toBeInTheDocument()
  expect(screen.getByLabelText(/^Password/)).toHaveAttribute('aria-invalid', 'true')
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

test('sends the user to log in when the account was created but the login failed', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValueOnce(json(user, 201))
      .mockResolvedValueOnce(json({ status: 500, detail: 'Internal Server Error' }, 500)),
  )
  renderRegister()

  await fillAndSubmit('bob', 'correct-horse-battery')

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
  expect(screen.getByRole('status')).toHaveTextContent('Your account was created. Log in to continue.')
  expect(screen.getByLabelText(/^Login/)).toHaveValue('bob')
})
