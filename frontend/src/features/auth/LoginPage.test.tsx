import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider, type InitialEntry } from 'react-router'
import { RequireAuth } from '@/app/RequireAuth'
import { getToken } from '@/api/token'
import { LoginPage } from './LoginPage'
import { RegisterPage } from './RegisterPage'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })
const token = () => ({ token: 'a.b.c', tokenType: 'Bearer', expiresAt: new Date(Date.now() + 3600_000).toISOString() })

function renderApp(initialEntry: InitialEntry = '/meetings', queryClient = new QueryClient()) {
  const router = createMemoryRouter(
    [
      { path: '/login', element: <LoginPage /> },
      { path: '/register', element: <RegisterPage /> },
      { element: <RequireAuth />, children: [{ path: '/meetings', element: <p>Meetings page</p> }] },
    ],
    { initialEntries: [initialEntry] },
  )
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

function fillAndSubmit(login: string, password: string) {
  fireEvent.change(screen.getByLabelText(/^Login/), { target: { value: login } })
  fireEvent.change(screen.getByLabelText(/^Password/), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Log in' }))
}

beforeEach(() => localStorage.clear())

test('redirects to login when not authenticated', async () => {
  renderApp('/meetings')

  expect(await screen.findByRole('heading', { name: 'Log in' })).toBeInTheDocument()
})

test('logs in, stores the token and returns to the requested page', async () => {
  const fetchMock = vi.fn().mockResolvedValue(json(token()))
  vi.stubGlobal('fetch', fetchMock)
  renderApp('/meetings')

  fillAndSubmit('  alice ', 'correct-horse-battery')

  expect(await screen.findByText('Meetings page')).toBeInTheDocument()
  expect(getToken()).toBe('a.b.c')
  expect(fetchMock).toHaveBeenCalledWith('/api/auth/login', expect.objectContaining({ method: 'POST' }))
  expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ login: 'alice', password: 'correct-horse-battery' })
})

test('drops what the previous user left in the cache', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json(token())))
  const queryClient = new QueryClient()
  queryClient.setQueryData(['auth', 'me'], { login: 'bob' })
  renderApp('/login', queryClient)

  fillAndSubmit('alice', 'correct-horse-battery')

  await waitFor(() => expect(getToken()).toBe('a.b.c'))
  expect(queryClient.getQueryCache().getAll()).toHaveLength(0)
})

test('shows the backend error for bad credentials', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({ status: 401, detail: 'Invalid login or password' }, 401)))
  renderApp('/login')

  fillAndSubmit('alice', 'wrong-password')

  expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login or password')
  expect(getToken()).toBeNull()
})

test('shows a connection message when the server is unreachable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
  renderApp('/login')

  fillAndSubmit('alice', 'correct-horse-battery')

  expect(await screen.findByRole('alert')).toHaveTextContent('Could not reach the server')
})

test('lets the user reveal the password', async () => {
  renderApp('/login')
  const password = await screen.findByLabelText(/^Password/)
  expect(password).toHaveAttribute('type', 'password')

  fireEvent.click(screen.getByRole('button', { name: 'Show password' }))

  expect(password).toHaveAttribute('type', 'text')
  expect(screen.getByRole('button', { name: 'Hide password' })).toBeInTheDocument()
})

test('shows a notice and prefills the login passed in router state', async () => {
  renderApp({ pathname: '/login', state: { notice: 'Your account was created.', login: 'bob' } })

  expect(await screen.findByRole('status')).toHaveTextContent('Your account was created.')
  expect(screen.getByLabelText(/^Login/)).toHaveValue('bob')
})

test('links to the registration page', async () => {
  renderApp('/login')

  fireEvent.click(await screen.findByRole('link', { name: 'Create one' }))

  expect(await screen.findByRole('heading', { name: 'Create account' })).toBeInTheDocument()
})
