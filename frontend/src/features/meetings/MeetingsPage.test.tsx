import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MeetingsPage } from './MeetingsPage'

test('renders meetings returned by the API', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify([
          {
            id: '1',
            title: 'Standup',
            description: null,
            startsAt: '2030-01-01T09:00:00Z',
            endsAt: '2030-01-01T09:15:00Z',
            createdAt: '2029-12-31T00:00:00Z',
          },
        ]),
        { status: 200 },
      ),
    ),
  )

  render(
    <QueryClientProvider client={new QueryClient()}>
      <MeetingsPage />
    </QueryClientProvider>,
  )

  expect(await screen.findByText('Standup')).toBeInTheDocument()
})
