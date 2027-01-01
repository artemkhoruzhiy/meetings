import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { getToken, setToken } from '@/api/token'
import { stubPictures } from '@/test/pictures'
import { inAnHour } from '@/test/token'
import { Layout } from './Layout'

function renderLayout(displayName: string | null, avatarId: string | null = null) {
  const user = { id: 'u1', login: 'alice', displayName, avatarId, createdAt: '2026-01-01T00:00:00Z' }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => (url.endsWith('/avatar') ? new Response('picture') : Response.json(user))),
  )
  const router = createMemoryRouter([
    {
      element: <Layout />,
      children: [
        { index: true, element: <p>Home page</p> },
        { path: 'profile', element: <p>Profile page</p> },
      ],
    },
  ])
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  localStorage.clear()
  setToken('a.b.c', inAnHour())
})

test('links to the profile under the login when there is no display name', async () => {
  renderLayout(null)

  fireEvent.click(await screen.findByRole('link', { name: 'alice' }))

  expect(await screen.findByText('Profile page')).toBeInTheDocument()
})

test('shows the display name with the initials of its first two words', async () => {
  renderLayout('ada king lovelace')

  expect(await screen.findByRole('link', { name: 'ada king lovelace' })).toHaveAttribute('href', '/profile')
  expect(screen.getByText('AK')).toBeInTheDocument()
})

test('keeps an initial outside the basic multilingual plane whole', async () => {
  renderLayout('𝒜da')

  expect(await screen.findByText('𝒜')).toBeInTheDocument()
})

test('shows the avatar instead of the initials, and keeps the link named after the user', async () => {
  stubPictures({ width: 1, height: 1 })
  renderLayout('Ada Lovelace', 'avatar-1')

  const link = await screen.findByRole('link', { name: 'Ada Lovelace' })
  await waitFor(() => expect(link.querySelector('img')).toHaveAttribute('src', expect.stringMatching(/^data:/)))
  expect(screen.queryByText('AL')).not.toBeInTheDocument()
  expect(link).toHaveAccessibleName('Ada Lovelace')
})

test('drops the token on log out', async () => {
  renderLayout(null)

  fireEvent.click(screen.getByRole('button', { name: 'Log out' }))

  expect(getToken()).toBeNull()
})
