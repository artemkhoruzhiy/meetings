import { useState, type FormEvent } from 'react'
import { useCreateMeeting } from '@/api/meetings'

export function CreateMeetingForm() {
  const createMeeting = useCreateMeeting()
  const [title, setTitle] = useState('')
  const [startsAt, setStartsAt] = useState('')
  const [endsAt, setEndsAt] = useState('')

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    createMeeting.mutate(
      {
        title,
        // <input type="datetime-local"> gives local time without zone; send ISO instants to the backend.
        startsAt: new Date(startsAt).toISOString(),
        endsAt: new Date(endsAt).toISOString(),
      },
      { onSuccess: () => setTitle('') },
    )
  }

  const input = 'w-full rounded border px-2 py-1'

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border bg-white p-4">
      <h2 className="font-semibold">New meeting</h2>
      <label className="block text-sm">
        Title
        <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} required />
      </label>
      <label className="block text-sm">
        Starts
        <input
          className={input}
          type="datetime-local"
          value={startsAt}
          onChange={(e) => setStartsAt(e.target.value)}
          required
        />
      </label>
      <label className="block text-sm">
        Ends
        <input
          className={input}
          type="datetime-local"
          value={endsAt}
          onChange={(e) => setEndsAt(e.target.value)}
          required
        />
      </label>
      {createMeeting.error && <p className="text-sm text-red-600">{createMeeting.error.message}</p>}
      <button
        type="submit"
        disabled={createMeeting.isPending}
        className="w-full rounded bg-slate-900 py-1.5 text-white disabled:opacity-50"
      >
        {createMeeting.isPending ? 'Creating…' : 'Create'}
      </button>
    </form>
  )
}
