import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import {
  addMed, addScheduleItem, demoReset, caretakerToday, contacts, editMed, history, meds, removeScheduleItem, runNudges, saveHandoff, schedule,
  searchMeds, stopMed, type Contact, type DrugMatch, type History, type Med, type ScheduleItem, type ScoreRow,
} from '../../lib/api'
import { CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { call, register } from '../../lib/penny-call.js'
import Recorder from '../family/Recorder'
import PennyBird from '../tablet/PennyBird'
import { Avatar } from '../../ui/Avatar'
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Icon, Tabs } from '../../ui/Primitives'
import { useToasts } from '../../ui/useToasts'

type Today = {
  scores: ScoreRow[]
  calls?: { name: string; at: string }[]
  alerts?: { type: string; message: string }[]
  facecards?: { person_id: string; result: string }[]
  doses?: { schedule_item_id: number; label: string; status: string }[]
  topics?: { person_id: string; topic: string }[]
  // ignored_in_a_row and skipped_until: caretaker only (Tier 2 item 4); family and tablet never see them.
  nudges?: { person_id: string; status: string; window: string; ignored_in_a_row?: number; skipped_until?: string | null }[]
  mood?: string | null
  // Tier 2 item 7. next_change: HH:MM; handoff: null outside the hour after a shift change.
  shift?: { on_shift: string; name: string; next_change: string | null }
  handoff?: { from: string; to: string; at: string; summary: string[]; note: string | null } | null
}

const mock = import.meta.env.VITE_USE_MOCK === 'true'
const field = 'mt-1 w-full rounded-lg border border-[#d6c9ae] bg-penny-cream px-3 py-2'
const DISMISSED = 'penny-handoff-dismissed'  // sessionStorage: a dismissed handoff stays hidden for this browser session
const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` }

export default function CaretakerPage() {
  const [today, setToday] = useState<Today>()
  const [items, setItems] = useState<ScheduleItem[]>([])
  const [medications, setMedications] = useState<Med[]>([])
  const [people, setPeople] = useState<Contact[]>([])
  const [trend, setTrend] = useState<History>()
  const preview = useRef(false)  // true after "Preview handoff" until Dismiss; a ref so the 30-s refetch keeps it
  const [dismissed, setDismissed] = useState(() => sessionStorage.getItem(DISMISSED))
  const [signedIn, setSignedIn] = useState(mock)
  const [identity, setIdentity] = useState('lena')
  const { notify: setStatus, stack } = useToasts()
  const [tab, setTab] = useState<'today' | 'memory' | 'calendar' | 'meds' | 'phone'>('today')
  const [busy, setBusy] = useState(false)
  const [todayLabel] = useState(() => new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', weekday: 'long', month: 'long', day: 'numeric',
  }).format(new Date()))

  const load = useCallback(async () => {
    const [overview, plan, list, directory, strength] = await Promise.all([caretakerToday(preview.current), schedule(), meds(), contacts(), history(14)])
    setToday(overview)
    setTrend(strength)
    setItems(plan.items)
    setMedications(list)
    setPeople(directory.people)
    setSignedIn(true)
  }, [])

  useEffect(() => {
    const initial = window.setTimeout(() => {
      void load().catch((error: Error) => {
        if (!error.message.includes('401')) setStatus('The dashboard couldn’t load. Refresh to try again.')
      })
    }, 0)
    return () => window.clearTimeout(initial)
  }, [load, setStatus])

  useEffect(() => {
    if (mock || !signedIn) return
    const refresh = () => { void load().catch(() => setStatus('Couldn’t refresh the dashboard.', true)) }
    const live = new EventSource('/api/events?token=' + encodeURIComponent(identity))
    const timer = window.setInterval(refresh, 30_000)
    for (const event of ['score_updated', 'call_ended', 'recap_done', 'nudge']) live.addEventListener(event, refresh)
    live.addEventListener('alert', (event: MessageEvent<string>) => {
      const alert = JSON.parse(event.data) as { message?: string }
      if (alert.message) setStatus(alert.message, true)
      refresh()
    })
    return () => { live.close(); window.clearInterval(timer) }
  }, [identity, load, signedIn, setStatus])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    try {
      const response = await fetch('/api/caretaker/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: form.get('token'), pin: form.get('pin') }),
      })
      if (!response.ok) throw new Error()
      setIdentity(String(form.get('token')))
      await load()
    } catch { setStatus('Couldn’t sign in. Check the account and PIN.', true) }
    finally { setBusy(false) }
  }

  async function act(action: () => Promise<void>) {
    setBusy(true)
    try { await action() }
    catch { setStatus('That didn’t go through. Try again.', true) }
    finally { setBusy(false) }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    const item = { time: String(data.get('time')), label: String(data.get('label')), type: String(data.get('type')) }
    if (!item.label.trim()) return
    void act(async () => {
      await addScheduleItem(item)
      if (mock) {
        setItems((current) => [...current, { ...item, id: Math.max(-1, ...current.map((row) => row.id)) + 1 }]
          .sort((a, b) => a.time.localeCompare(b.time)))
      } else await load()
      form.reset()
    })
  }

  const checkIn = () => void act(async () => {
    if (mock || !await register(identity)) {
      setStatus('Live calling is unavailable.', true)
      return
    }
    await call('grandpa')
    setStatus('Calling Grandpa…')
  })
  const nudge = () => void act(async () => {
    const result = await runNudges()
    const person = people.find((entry) => entry.id === result.nudged)
    setStatus(result.nudged ? 'Nudge prepared for ' + (person?.name ?? result.nudged) + '.' : result.reason ?? 'No nudge is due.')
  })
  async function remindNow(id: number) {
    const response = await fetch('/api/tablet/remind/' + id, { method: 'POST' })
    if (response.status === 409) { setStatus('Open Penny on the tablet first.', true); return }
    if (!response.ok) throw new Error()
    setStatus('Reminder sent to the tablet.')
  }
  async function saveVoice(id: number, audio: Blob) {
    const body = new FormData()
    body.append('audio', audio)
    const response = await fetch('/api/schedule/' + id + '/recording', { method: 'POST', body })
    if (!response.ok) throw new Error()
    await load()
  }
  const resetDemo = () => {
    if (!window.confirm('Restore the demo story and clear this session’s changes?')) return
    void act(async () => { await demoReset(); await load(); setStatus('Demo story restored.') })
  }
  const previewHandoff = () => { preview.current = true; void act(load) }
  const dismissHandoff = (at: string) => { preview.current = false; sessionStorage.setItem(DISMISSED, at); setDismissed(at) }
  function saveNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const text = String(new FormData(form).get('note')).trim()
    if (!text) return
    void act(async () => { await saveHandoff(text); form.reset(); setStatus('Note saved for the next shift.'); await load() })
  }
  const nameOf = (id: string) => people.find((person) => person.id === id)?.name ?? id
  const handoff = today?.handoff && today.handoff.at !== dismissed ? today.handoff : null
  const remove = (id: number) => void act(async () => {
    await removeScheduleItem(id)
    if (mock) setItems((current) => current.filter((row) => row.id !== id))
    else await load()
  })
  const sections = [
    { id: 'today', label: <><Icon name="activity" />Today</> },
    { id: 'memory', label: <><Icon name="brain" />Memory</> },
    { id: 'calendar', label: <><Icon name="calendar" />Schedule</> },
    { id: 'meds', label: <><Icon name="pill" />Meds</> },
    { id: 'phone', label: <><Icon name="phone" />Phone line</> },
  ] as const
  const doses = today?.doses ?? []
  const alerts = today?.alerts ?? []
  const calls = today?.calls ?? []
  const results = today?.facecards ?? []
  const medsDone = doses.filter((dose) => dose.status === 'taken').length
  const scheduleRows = items.map((item) => <li key={item.id} className="flex items-center gap-3 py-1.5">
    <time className="w-12 shrink-0 tabular-nums text-stone-500">{item.time}</time><span className="flex-1">{item.label}</span>
    {item.type === 'med' && <Badge>{({ taken: 'Taken', missed: 'Missed' } as Record<string, string>)[doses.find((dose) => dose.schedule_item_id === item.id)?.status ?? ''] ?? 'Not yet'}</Badge>}
    {tab === 'today' && !mock && <Button variant="outline" disabled={busy} onClick={() => void act(() => remindNow(item.id))}>Now</Button>}
    {tab === 'calendar' && !mock && <details><summary className="cursor-pointer">Voice</summary>
      <Recorder label="Record reminder" seconds={8} onDone={(audio) => saveVoice(item.id, audio)} />
      {item.reminder_audio_url && <audio className="max-w-40" controls src={item.reminder_audio_url} />}
    </details>}
    {tab === 'calendar' && <button className="text-penny-rose" aria-label={'Remove ' + item.label} disabled={busy} onClick={() => remove(item.id)}>Remove</button>}
  </li>)
  return (
    <main className="min-h-dvh bg-penny-beige font-caretaker text-penny-ink">
      {stack}
      <header className="mx-auto max-w-6xl px-4 py-4 sm:px-6 sm:py-6">
        <div className="overflow-hidden rounded-[2rem] border border-penny-olive bg-penny-olive text-penny-cream shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-penny-cream/25 px-5 py-3 sm:px-8">
            <div className="flex items-center gap-3">
              <img src="/brand/logo-bold.png" alt="Penny" className="h-10 w-auto rounded-full bg-penny-cream px-3 py-1" />
              <span className="text-sm">Caretaker{signedIn ? ' · ' + (identity === 'rosa' ? 'Rosa' : 'Lena') : ''}</span>
            </div>
            {signedIn && <Button variant="outline" disabled={busy} onClick={resetDemo}>Demo reset</Button>}
            {signedIn && <Button variant="outline" disabled={busy} onClick={checkIn}><Icon name="phone" /> Check in on Grandpa</Button>}
          </div>
          <div className="grid items-center gap-4 px-5 py-7 sm:grid-cols-2 sm:gap-6 sm:px-8 md:py-9 lg:grid-cols-[1.1fr_0.9fr_1.2fr]">
            <div>
              <p className="mb-3 text-sm font-medium text-penny-cream/90">{todayLabel}</p>
              <h1 className="max-w-xs text-4xl font-semibold leading-[1.03] tracking-tight sm:text-5xl lg:text-6xl">{signedIn ? 'Grandpa’s day' : 'Caretaker dashboard'}</h1>
              {signedIn && <button onClick={() => setTab('calendar')} className="mt-5 inline-flex items-center gap-2 rounded-full border border-penny-cream/55 px-4 py-2 text-sm font-medium hover:bg-penny-cream/15 focus-visible:outline-2 focus-visible:outline-penny-cream"><Icon name="list" /> View today’s schedule</button>}
            </div>
            <div className="relative mx-auto grid aspect-square w-full max-w-40 place-items-center sm:max-w-48 lg:max-w-56">
              <div aria-hidden="true" className="absolute inset-0 rounded-full border border-penny-cream/25 bg-penny-sage/25" />
              <div aria-hidden="true" className="absolute inset-3 rounded-full border border-penny-cream/20" />
              <img src="/brand/mascot.png" alt="" className="relative h-[85%] w-[85%] object-contain drop-shadow-xl" />
            </div>
            {signedIn && <dl className="grid grid-cols-2 gap-2.5 sm:col-span-2 sm:grid-cols-4 lg:col-span-1 lg:grid-cols-2">
              <Stat label="Meds marked done" value={today ? medsDone : '—'} />
              <Stat label="Calls today" value={today ? calls.length : '—'} />
              <Stat label="Face cards" value={today ? results.length : '—'} />
              <Stat label="Open alerts" value={today ? alerts.length : '—'} alert={alerts.length > 0} />
            </dl>}
          </div>
        </div>
      </header>
      {signedIn && today?.shift && <p className="mx-auto -mt-2 max-w-6xl px-6 pb-2 text-sm text-stone-700">
        On shift now: <strong>{today.shift.name}</strong>{today.shift.next_change && ` until ${clock(today.shift.next_change)}`}</p>}
      {!signedIn ? <div className="mx-auto max-w-6xl px-6 py-6"><Card className="max-w-sm">
        <CardHeader><CardTitle>Caretaker sign-in</CardTitle></CardHeader>
        <CardContent><form className="grid gap-4" onSubmit={signIn}>
          <label className="grid gap-1">Account<select className={field} name="token"><option value="lena">Lena</option><option value="rosa">Rosa</option></select></label>
          <label className="grid gap-1">PIN<input className={field} name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" required /></label>
          <Button type="submit" disabled={busy}>Sign in</Button>
        </form></CardContent>
      </Card></div> : <Tabs items={sections} value={tab} onChange={setTab}>
        {tab === 'today' && <div className="space-y-5">
          {handoff && <Card className="border-2 border-penny-pink">
            <CardHeader><CardTitle>Shift handoff: {nameOf(handoff.from)} to {nameOf(handoff.to)}</CardTitle>
              <Button variant="outline" onClick={() => dismissHandoff(handoff.at)}>Dismiss</Button></CardHeader>
            <CardContent><ul className="list-disc space-y-1 pl-5 text-sm">{handoff.summary.map((line) => <li key={line}>{line}</li>)}</ul>
              {handoff.note && <blockquote className="mt-3 border-l-4 border-penny-sage pl-3 text-sm">“{handoff.note}” · {nameOf(handoff.from)}</blockquote>}
            </CardContent>
          </Card>}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold tracking-tight">Today’s overview</h2>
            <Badge>Mood · {today?.mood ?? '—'}</Badge>
          </div>
          <div className="grid items-start gap-5 md:grid-cols-[0.9fr_1.1fr]">
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="bell" />Alerts</CardTitle></CardHeader>
              <CardContent>{alerts.length ? <ul className="space-y-2">{alerts.map((alert, index) => <li className="rounded-lg border border-penny-pink bg-penny-blush px-3 py-2 text-sm" key={index}>{alert.message}</li>)}</ul> : <Empty>None yet.</Empty>}</CardContent>
            </Card>
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="activity" />Grandpa’s day</CardTitle></CardHeader>
              <CardContent><ul className="divide-y divide-[#e4d9c3] text-sm">{scheduleRows}</ul>
                <CardDescription className="mt-2">Reminders play on the tablet automatically.</CardDescription>
                {doses.map((dose) => <p className="mt-1 text-sm" key={dose.schedule_item_id}>{dose.label} · {dose.status === 'taken' ? 'Marked done' : dose.status}</p>)}
              </CardContent>
            </Card>
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="phone" />Calls today</CardTitle></CardHeader>
              <CardContent>{calls.length ? <ul className="space-y-1 text-sm">{calls.map((entry, index) => <li key={index}>{new Date(entry.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · {entry.name}</li>)}</ul> : <Empty>No calls yet.</Empty>}</CardContent>
            </Card>
            <Card><CardHeader><CardTitle>Leave a note for the next shift</CardTitle>
              {!mock && !handoff && <Button variant="outline" disabled={busy} onClick={previewHandoff}>Preview handoff</Button>}</CardHeader>
              <CardContent><form className="grid gap-2" onSubmit={saveNote}>
                <textarea className={field} name="note" rows={3} maxLength={500} required aria-label="Note for the next shift" placeholder="He napped late; dinner may run slow." />
                <Button type="submit" disabled={busy || mock} className="justify-self-start">Save</Button>
              </form></CardContent>
            </Card>
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="brain" />Face cards today</CardTitle></CardHeader>
              <CardContent>{results.length ? <ul className="space-y-1 text-sm">{results.map((result, index) => <li key={index}>{people.find((person) => person.id === result.person_id)?.name ?? result.person_id} · {result.result === 'free' ? 'Named' : result.result === 'cued' ? 'Named after a hint' : 'Missed'}</li>)}</ul> : <Empty>None yet.</Empty>}</CardContent>
            </Card>
          </div>
        </div>}
        {tab === 'memory' && <div className="space-y-5"><StrengthChart data={trend}
          next={today?.scores[0] && today.scores[0].priority > 0.5 ? today.scores[0].name : undefined} />
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Icon name="brain" />Who Grandpa remembers</CardTitle><Button disabled={busy} onClick={nudge}><Icon name="send" /> Send a nudge now</Button></CardHeader>
          <CardContent><div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="text-stone-500"><tr>{['Person', 'Half-life', 'Strength', 'Priority', 'Last call', 'Family sees'].map((title) => <th className="whitespace-nowrap px-2 py-2" key={title} scope="col">{title}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#e4d9c3]">{today?.scores.map((row, index) => <tr className={index === 0 ? 'bg-penny-blush/60' : ''} key={row.id}>
              <th scope="row" className="p-2 font-medium"><span className="flex items-center gap-2"><Avatar person={row} size={28} />{row.name}{index === 0 && row.priority > 0.5 && <Badge tone="low">Next to call</Badge>}</span></th>
              {/* Raw numbers exactly as penny_score.py computes them (docs/caretaker.md: caretaker only, never on tablet or family). */}
              <td className="p-2 tabular-nums">{row.half_life.toFixed(2)} d</td>
              <td className="p-2 tabular-nums">{row.strength.toFixed(2)}</td>
              <td className="p-2 tabular-nums">{row.priority.toFixed(2)}</td>
              <td className="p-2 tabular-nums">{row.days_since_call < 1 ? 'Today' : Math.round(row.days_since_call) + ' d ago'}</td>
              <td className="p-2"><Badge tone={row.label === 'Knows you well' ? 'good' : row.label === 'Could use a call' ? 'okay' : 'low'}>{row.label}</Badge></td>
            </tr>)}</tbody>
          </table></div>
          <CardDescription className="mt-4 space-y-1">
            <span className="block">Half-life h (days): after a face card h × 2 if named, × 1.2 after a hint, × 0.5 if missed; kept between 0.5 and 60.</span>
            <span className="block">Strength = 2^(−days since last call or face card ÷ h)</span>
            <span className="block">Priority = 0.6 × (1 − strength) + 0.4 × min(days since last call ÷ 14, 1)</span>
          </CardDescription>
            <h3 className="mt-5 font-semibold">Recent topics</h3>
            {today?.topics?.length ? <ul>{today.topics.map((entry, i) => <li key={i}>{people.find(p => p.id === entry.person_id)?.name} · {entry.topic}</li>)}</ul> : <p>No topics yet.</p>}
            <h3 className="mt-4 font-semibold">Nudge status</h3>
            {today?.nudges?.length ? <ul className="space-y-1">{today.nudges.map(n => { const name = people.find(p => p.id === n.person_id)?.name ?? n.person_id
              return <li key={n.person_id} className="flex flex-wrap items-center gap-2">{name} · {n.status} · {n.window}
                {n.skipped_until ? <Badge tone="low">{name} · skipped until {new Date(n.skipped_until).toLocaleDateString('en-US', { weekday: 'short' })}</Badge>
                  : n.ignored_in_a_row ? <Badge tone="okay">{name} · ignored {n.ignored_in_a_row} in a row</Badge> : null}</li> })}</ul> : <p>No nudges yet.</p>}
          </CardContent>
        </Card></div>}
        {tab === 'calendar' && <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
          <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="calendar" />Daily schedule</CardTitle></CardHeader>
            <CardContent><ul className="divide-y divide-[#e4d9c3] text-sm">{scheduleRows}</ul></CardContent></Card>
          <Card><CardHeader><CardTitle>Add to the schedule</CardTitle></CardHeader>
            <CardContent><form className="grid gap-3 text-sm" onSubmit={add}>
              <div className="grid grid-cols-2 gap-3">
                <label>Time<input className={field} name="time" type="time" required /></label>
                <label>Type<select className={field} name="type">{['meal', 'walk', 'appointment', 'rest', 'quiet', 'facecards'].map((type) => <option key={type}>{type}</option>)}</select></label>
              </div>
              <label>Label<input className={field} name="label" placeholder="Doctor visit" required maxLength={120} /></label>
              <Button type="submit" disabled={busy}>Add item</Button>
            </form></CardContent>
          </Card>
        </div>}
        {tab === 'meds' && <MedsTab medications={medications} busy={busy} act={act} reload={load} />}
        {tab === 'phone' && <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="list" />Approved contacts</CardTitle></CardHeader>
          <CardContent><ul className="divide-y divide-[#e4d9c3] text-sm">{people.map((person) => <li className="flex items-center gap-3 py-2" key={person.id}>
            <Avatar person={person} size={32} /><span className="font-medium">{person.name}</span><span className="text-stone-500">{person.relation ?? person.role}</span></li>)}</ul></CardContent>
        </Card>}
      </Tabs>}
    </main>
  )
}

// "08:00, 20:00" -> ['08:00', '20:00']; the backend rejects anything that isn't HH:MM.
const timesOf = (data: FormData) => String(data.get('times')).split(',').map((t) => t.trim()).filter(Boolean)

// Tier 2 item 6 (docs/caretaker.md): RxNorm search, add, edit dose/times/refill, stop. Dose history is not built.
function MedsTab({ medications, busy, act, reload }: {
  medications: Med[]; busy: boolean; act: (action: () => Promise<void>) => Promise<void>; reload: () => Promise<void>
}) {
  const [query, setQuery] = useState('')
  const [matches, setMatches] = useState<DrugMatch[]>([])
  const [picked, setPicked] = useState<DrugMatch | null>(null)  // null = no drug chosen yet
  const [editing, setEditing] = useState<string | null>(null)  // id of the med whose edit form is open

  useEffect(() => {
    if (query.trim().length < 3) return  // spec: search after 3 typed letters
    const timer = window.setTimeout(() => {
      searchMeds(query.trim()).then(setMatches).catch(() => setMatches([]))
    }, 300)  // wait for a pause in typing, so RxNorm isn't asked on every key
    return () => window.clearTimeout(timer)
  }, [query])

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!picked) return
    const form = event.currentTarget
    const data = new FormData(form)
    const pharmacy = String(data.get('pharmacy_name')).trim()
    void act(async () => {
      await addMed({
        rxcui: picked.rxcui, rxnorm_name: picked.name, short_name: String(data.get('short_name')),
        dose_text: String(data.get('dose_text')), times: timesOf(data), start_date: String(data.get('start_date')),
        ...(data.get('refill_days') ? { refill_days: Number(data.get('refill_days')) } : {}),
        ...(pharmacy ? { pharmacy: { name: pharmacy, phone: String(data.get('pharmacy_phone')) } } : {}),
      })
      form.reset()
      setPicked(null)
      setQuery('')
      await reload()
    })
  }

  function edit(event: FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    void act(async () => {
      await editMed(id, {
        dose_text: String(data.get('dose_text')), times: timesOf(data),
        ...(data.get('refill_days') ? { refill_days: Number(data.get('refill_days')) } : {}),
      })
      setEditing(null)
      await reload()
    })
  }

  const stop = (id: string) => void act(async () => { await stopMed(id); await reload() })
  const stopped = medications.filter((m) => !m.active)

  return <div className="grid gap-4 lg:grid-cols-2">
    <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="pill" />Current meds</CardTitle></CardHeader>
      <CardContent><ul className="divide-y divide-[#e4d9c3]">{medications.filter((m) => m.active).map((m) => <li className="space-y-2 py-3" key={m.id}>
        <div className="flex items-start justify-between gap-3">
          <div><p className="font-medium">{m.short_name}</p>
            <p className="text-sm text-stone-500">{m.dose_text} · {m.times.join(', ')}
              {m.refill_days != null && ` · refill in ${m.refill_days} days`}</p>
            {m.pharmacy && <p className="text-sm text-stone-500">{m.pharmacy.name} · {m.pharmacy.phone}</p>}</div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => setEditing(editing === m.id ? null : m.id)}>Edit</Button>
            <Button variant="danger" disabled={busy} onClick={() => stop(m.id)}>Stop this med</Button>
          </div>
        </div>
        {editing === m.id && <form className="grid gap-2 text-sm sm:grid-cols-3" onSubmit={(e) => edit(e, m.id)}>
          <label>Dose<input className={field} name="dose_text" defaultValue={m.dose_text} required maxLength={60} /></label>
          <label>Times<input className={field} name="times" defaultValue={m.times.join(', ')} required /></label>
          <label>Refill in (days)<input className={field} name="refill_days" type="number" min={0} max={365} defaultValue={m.refill_days ?? ''} /></label>
          <Button type="submit" disabled={busy}>Save</Button>
        </form>}
      </li>)}</ul>
      {stopped.length > 0 && <details className="mt-3 text-sm text-stone-500"><summary>Stopped meds ({stopped.length})</summary>
        <ul>{stopped.map((m) => <li key={m.id}>{m.short_name} · {m.dose_text}</li>)}</ul></details>}
      </CardContent>
    </Card>
    <Card><CardHeader><CardTitle>Add a med</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-stone-500">Penny reminds; it doesn't give medical advice. Follow the prescription label.</p>
        <label className="block">Search by name<input className={field} value={query} placeholder="Type 3 letters" onChange={(e) => { setQuery(e.target.value); setPicked(null) }} /></label>
        {!picked && query.trim().length >= 3 && <ul className="max-h-48 overflow-auto rounded-lg border border-[#d6c9ae]">
          {matches.map((d) => <li key={(d.rxcui ?? '') + d.name}>
            <button type="button" className="w-full px-3 py-2 text-left hover:bg-penny-beige" onClick={() => setPicked(d)}>{d.name}</button></li>)}
          {matches.length === 0 && <li className="px-3 py-2 text-stone-500">No matches yet.</li>}
        </ul>}
        {picked && <form key={picked.name} className="grid gap-3" onSubmit={add}>
          <p className="font-medium">{picked.name}</p>
          <div className="grid grid-cols-2 gap-3">
            <label>Short name<input className={field} name="short_name" defaultValue={picked.name.slice(0, 60)} required maxLength={60} /></label>
            <label>Dose<input className={field} name="dose_text" placeholder="1 tablet" required maxLength={60} /></label>
            <label>Daily times<input className={field} name="times" placeholder="08:00, 20:00" required /></label>
            <label>Start date<input className={field} name="start_date" type="date" required /></label>
            <label>Refill in (days)<input className={field} name="refill_days" type="number" min={0} max={365} /></label>
            <span />
            <label>Pharmacy<input className={field} name="pharmacy_name" maxLength={80} /></label>
            <label>Pharmacy phone<input className={field} name="pharmacy_phone" maxLength={30} /></label>
          </div>
          <Button type="submit" disabled={busy}>Add med</Button>
        </form>}
      </CardContent>
    </Card>
  </div>
}

const percent = (value: number) => `${Math.round(value * 100)}%`
const shortDate = (iso: string) => new Date(iso + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
const ink = { color: '#1F1A14' }  // recharts colors legend and tooltip text by line; mauve and pink are never text

// Tier 2 item 2: strength per family member, replayed by the backend from calls and face cards.
function StrengthChart({ data, next }: { data?: History; next?: string }) {
  if (!data?.points.length) return null
  const last = data.points[data.points.length - 1]
  const lowest = data.people.flatMap((p) => typeof last[p.name] === 'number' ? [{ name: p.name, value: last[p.name] as number }] : [])
    .sort((a, b) => a.value - b.value)[0]
  return <Card>
    <CardHeader><CardTitle className="flex items-center gap-2"><Icon name="activity" />Memory strength, last 2 weeks</CardTitle></CardHeader>
    <CardContent className="pt-1">
      <CardDescription>Chance Grandpa names each person without a hint. Calls and face cards push it back up.</CardDescription>
      <div className="mt-2 h-48">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data.points} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
            <CartesianGrid stroke="#e4d9c3" vertical={false} />
            <XAxis dataKey="date" tickFormatter={shortDate} interval={1} tick={{ fill: '#57534e', fontSize: 12 }} />
            <YAxis domain={[0, 1]} ticks={[0, 0.4, 0.7, 1]} tickFormatter={percent} tick={{ fill: '#57534e', fontSize: 12 }} />
            <ReferenceLine y={0.4} stroke="#FA9DA6" strokeWidth={2} strokeDasharray="6 4"
              label={{ value: 'needs a call', fill: '#8A4F47', fontSize: 12, position: 'insideBottomRight' }} />
            <Tooltip formatter={(value) => typeof value === 'number' ? percent(value) : '—'} labelFormatter={(label) => shortDate(String(label))}
              itemStyle={ink} contentStyle={{ background: '#FBF3E4', border: '1px solid #d6c9ae', borderRadius: 12 }} />
            <Legend iconType="circle" formatter={(name) => <span style={ink}>{name}</span>} />
            {data.people.map((p) => <Line key={p.name} dataKey={p.name} stroke={p.color ?? '#826e5b'} type="linear" dot={false}
              animationDuration={600} strokeWidth={p.name === next ? 3 : 2} connectNulls />)}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {lowest && <p className="sr-only">{lowest.name} is lowest at {percent(lowest.value)}.</p>}
    </CardContent>
  </Card>
}

function Stat({ label, value, alert = false }: { label: string; value: string | number; alert?: boolean }) {
  return <div className={'min-w-0 rounded-2xl border px-4 py-3 ' + (alert ? 'border-penny-pink bg-penny-blush text-penny-ink' : 'border-penny-cream/30 bg-penny-cream/10')}>
    <dt className="text-sm font-medium">{label}</dt>
    <dd className="mt-1 text-3xl font-semibold tabular-nums">{value}</dd>
  </div>
}

function Empty({ children }: { children: string }) {
  return <div className="flex items-center gap-3 text-sm text-stone-500"><PennyBird mood="sleepy" className="w-14 shrink-0" />{children}</div>
}
