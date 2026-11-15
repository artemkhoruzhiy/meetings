import { useMeetings } from '@/api/meetings'
import { CreateMeetingForm } from './CreateMeetingForm'

const fmt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })

export function MeetingsPage() {
  const { data: meetings, isPending, error } = useMeetings()

  return (
    <div className="grid gap-8 md:grid-cols-[1fr_320px]">
      <section>
        <h1 className="mb-4 text-xl font-semibold">Upcoming meetings</h1>
        {isPending && <p className="text-slate-500">Loading…</p>}
        {error && <p className="text-red-600">Could not load meetings: {error.message}</p>}
        {meetings?.length === 0 && <p className="text-slate-500">No meetings scheduled.</p>}
        <ul className="space-y-2">
          {meetings?.map((m) => (
            <li key={m.id} className="rounded-lg border bg-white p-4">
              <div className="font-medium">{m.title}</div>
              <div className="text-sm text-slate-500">
                {fmt.format(new Date(m.startsAt))} – {fmt.format(new Date(m.endsAt))}
              </div>
            </li>
          ))}
        </ul>
      </section>
      <CreateMeetingForm />
    </div>
  )
}
