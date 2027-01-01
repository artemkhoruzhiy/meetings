import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { I18nProvider } from '@heroui/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { CalendarDate } from '@internationalized/date'
import { setToken } from '@/api/token'
import { LOCALE } from '@/app/locale'
import { inAnHour } from '@/test/token'
import { testUser } from '@/test/user'
import { CreateMeetingForm } from './CreateMeetingForm'
import { DURATION_OPTIONS, formatDuration, nextSlot, startOptions, toDate } from './meetingTime'

// 15 Jan 2030, 09:07 local time: the next free slot is 09:15.
const NOW = new Date(2030, 0, 15, 9, 7)
const timeFmt = new Intl.DateTimeFormat(LOCALE, { timeStyle: 'short' })
const at = (h: number, m: number, day = 15) => new Date(2030, 0, day, h, m)

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
})
afterEach(() => vi.useRealTimers())

function renderForm() {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ id: '1' }), { status: 201 }))
  vi.stubGlobal('fetch', fetchMock)
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CreateMeetingForm />
    </QueryClientProvider>,
  )
  return fetchMock
}

const trigger = (label: RegExp) => screen.getByRole('button', { name: label })

async function pickStart(h: number, m: number) {
  fireEvent.click(trigger(/Starts/))
  const listbox = await screen.findByRole('listbox')
  fireEvent.click(within(listbox).getByRole('option', { name: timeFmt.format(at(h, m)) }))
}

describe('meetingTime', () => {
  test('nextSlot rounds up to the next quarter hour', () => {
    expect(nextSlot(at(9, 7)).minutes).toBe(9 * 60 + 15)
    expect(nextSlot(at(9, 15)).minutes).toBe(9 * 60 + 15)
  })

  test('nextSlot rolls over to tomorrow just before midnight', () => {
    const slot = nextSlot(at(23, 50))
    expect(slot.minutes).toBe(0)
    expect(slot.date.toString()).toBe('2030-01-16')
  })

  test('start options are on a 15-minute grid and skip the past today', () => {
    const today = startOptions(new CalendarDate(2030, 1, 15), NOW)
    expect(today[0]).toBe(9 * 60 + 15)
    expect(today.every((m) => m % 15 === 0)).toBe(true)

    expect(startOptions(new CalendarDate(2030, 1, 14), NOW)).toEqual([])

    const tomorrow = startOptions(new CalendarDate(2030, 1, 16), NOW)
    expect(tomorrow).toHaveLength(96)
    expect(tomorrow[0]).toBe(0)
  })

  test('durations run from 15 minutes to 8 hours', () => {
    expect(DURATION_OPTIONS[0]).toBe(15)
    expect(DURATION_OPTIONS.at(-1)).toBe(480)
    expect(formatDuration(90)).toBe('1 h 30 min')
    expect(formatDuration(45)).toBe('45 min')
  })

  test('toDate rolls minutes past midnight into the next day', () => {
    expect(toDate(new CalendarDate(2030, 1, 15), 24 * 60 + 30)).toEqual(at(0, 30, 16))
  })
})

test('starts with no times picked and the end disabled until a start is chosen', () => {
  renderForm()

  expect(trigger(/Starts/)).toHaveTextContent('Select time')
  expect(trigger(/Ends/)).toHaveTextContent('Select time')
  expect(trigger(/Ends/)).toBeDisabled()
  expect(screen.queryByText(/(h|min) meeting$/)).not.toBeInTheDocument()
})

test('picking a start sets the end one hour later', async () => {
  renderForm()

  await pickStart(9, 15)

  expect(trigger(/Starts/)).toHaveTextContent(timeFmt.format(at(9, 15)))
  expect(trigger(/Ends/)).toHaveTextContent(timeFmt.format(at(10, 15)))
  expect(trigger(/Ends/)).toBeEnabled()
  expect(screen.getByText('1 h meeting')).toBeInTheDocument()
})

test('creates a meeting with a title and a start time', async () => {
  const fetchMock = renderForm()

  fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: '  Planning ' } })
  await pickStart(9, 15)
  fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }))

  await vi.waitFor(() => expect(fetchMock).toHaveBeenCalled())
  const [url, init] = fetchMock.mock.calls[0]
  expect(url).toBe('/api/meetings')
  expect(JSON.parse(init.body)).toEqual({
    title: 'Planning',
    startsAt: at(9, 15).toISOString(),
    endsAt: at(10, 15).toISOString(),
  })
})

test('moving the start moves the end with it', async () => {
  renderForm()

  await pickStart(9, 15)
  await pickStart(14, 30)

  expect(trigger(/Starts/)).toHaveTextContent(timeFmt.format(at(14, 30)))
  expect(trigger(/Ends/)).toHaveTextContent(timeFmt.format(at(15, 30)))
})

test('offers only quarter-hour start times from now on', async () => {
  renderForm()

  fireEvent.click(trigger(/Starts/))
  const options = within(await screen.findByRole('listbox')).getAllByRole('option')

  expect(options[0]).toHaveTextContent(timeFmt.format(at(9, 15)))
  expect(options[1]).toHaveTextContent(timeFmt.format(at(9, 30)))
  expect(options).toHaveLength(96 - 37)
})

test('requires a title and a start time', async () => {
  const fetchMock = renderForm()

  fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }))

  expect(await screen.findByText('Enter a title')).toBeInTheDocument()
  expect(screen.getByText('Pick a start time')).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

test('a picked start that passes while the form is open is cleared everywhere', async () => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date', 'setInterval', 'clearInterval'] })
  const fetchMock = renderForm()
  fireEvent.change(screen.getByLabelText(/^Title/), { target: { value: 'Planning' } })
  await pickStart(9, 15)
  expect(screen.getByText('1 h meeting')).toBeInTheDocument()

  // 09:16: the 09:15 slot has started, and the clock ticks once a minute.
  vi.setSystemTime(new Date(2030, 0, 15, 9, 16))
  await act(() => vi.advanceTimersByTime(60_000))

  expect(trigger(/Starts/)).toHaveTextContent('Select time')
  expect(trigger(/Ends/)).toBeDisabled()
  expect(screen.queryByText('1 h meeting')).not.toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }))
  expect(await screen.findByText('Pick a start time')).toBeInTheDocument()
  expect(fetchMock).not.toHaveBeenCalled()
})

describe('with Tokyo and a 12-hour clock chosen in the account', () => {
  beforeEach(() => {
    // 01:05 on 16 January in Tokyo, and still 15 January in UTC and to the west of it.
    vi.setSystemTime('2030-01-15T16:05:00Z')
    localStorage.clear()
    setToken('a.b.c', inAnHour())
  })
  afterEach(() => localStorage.clear())

  async function renderInTokyo() {
    const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
      url.endsWith('/auth/me')
        ? Response.json(testUser({ timeZone: 'Asia/Tokyo', timeFormat: 'TWELVE_HOUR' }))
        : Response.json({ id: '1' }, { status: 201 }),
    )
    vi.stubGlobal('fetch', fetchMock)
    render(
      <QueryClientProvider client={new QueryClient()}>
        <I18nProvider locale={LOCALE}>
          <CreateMeetingForm />
        </I18nProvider>
      </QueryClientProvider>,
    )
    fireEvent.change(await screen.findByLabelText(/^Title/), { target: { value: 'Planning' } })
    return async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Create meeting' }))
      // The form resets once the meeting is created.
      await waitFor(() => expect(screen.getByLabelText(/^Title/)).toHaveValue(''))
      const [, init] = fetchMock.mock.calls.find(([, init]) => init?.method === 'POST')!
      return JSON.parse(init!.body as string)
    }
  }

  async function pick(label: RegExp, option: string) {
    fireEvent.click(trigger(label))
    fireEvent.click(within(await screen.findByRole('listbox')).getByRole('option', { name: option }))
  }

  test('10:00 am is saved as 01:00 UTC', async () => {
    const submit = await renderInTokyo()

    await pick(/Starts/, '10:00 am')

    expect(trigger(/Ends/)).toHaveTextContent('11:00 am')
    expect(await submit()).toEqual({
      title: 'Planning',
      startsAt: '2030-01-16T01:00:00.000Z',
      endsAt: '2030-01-16T02:00:00.000Z',
    })
  })

  test('slots start from the time it is in Tokyo, and the end says when it is on the next day', async () => {
    await renderInTokyo()

    fireEvent.click(trigger(/Starts/))
    const options = within(await screen.findByRole('listbox')).getAllByRole('option')
    expect(options[0]).toHaveTextContent('1:15 am')
    fireEvent.click(options.at(-4)!)

    expect(trigger(/Starts/)).toHaveTextContent('11:00 pm')
    expect(trigger(/Ends/)).toHaveTextContent('12:00 am (next day)')
  })

  test('the calendar takes the 16th as today and the 15th as past', async () => {
    const submit = await renderInTokyo()
    await pick(/Starts/, '10:00 am')

    fireEvent.click(screen.getByRole('button', { name: /Open calendar/ }))

    expect(await screen.findByRole('button', { name: /^Today, Wednesday,? 16 January 2030/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /15 January 2030/ })).toHaveAttribute('aria-disabled', 'true')
    fireEvent.click(screen.getByRole('button', { name: /17 January 2030/ }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    expect(await submit()).toMatchObject({ startsAt: '2030-01-17T01:00:00.000Z', endsAt: '2030-01-17T02:00:00.000Z' })
  })
})
