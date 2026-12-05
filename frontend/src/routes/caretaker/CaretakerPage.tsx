import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  addScheduleItem, caretakerToday, contacts, meds, removeScheduleItem, runNudges, schedule,
  type Contact, type Med, type ScheduleItem, type ScoreRow,
} from '../../lib/api'
import { call, register } from '../../lib/penny-call.js'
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
  mood?: string | null
}

const mock = import.meta.env.VITE_USE_MOCK === 'true'
const field = 'mt-1 w-full rounded-lg border border-[#d6c9ae] bg-penny-cream px-3 py-2'

export default function CaretakerPage() {
  const [today, setToday] = useState<Today>()
  const [items, setItems] = useState<ScheduleItem[]>([])
  const [medications, setMedications] = useState<Med[]>([])
  const [people, setPeople] = useState<Contact[]>([])
  const [signedIn, setSignedIn] = useState(mock)
  const [identity, setIdentity] = useState('lena')
  const { notify: setStatus, stack } = useToasts()
  const [tab, setTab] = useState<'today' | 'memory' | 'calendar' | 'meds' | 'phone'>('today')
  const [busy, setBusy] = useState(false)
  const [todayLabel] = useState(() => new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Los_Angeles', weekday: 'long', month: 'long', day: 'numeric',
  }).format(new Date()))

  const load = useCallback(async () => {
    const [overview, plan, list, directory] = await Promise.all([caretakerToday(), schedule(), meds(), contacts()])
    setToday(overview)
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
    setStatus(result.nudged ? 'Nudge prepared for ' + (person?.name ?? result.nudged) + '.' : 'No nudge is due.')
  })
  const remove = (id: number) => void act(async () => {
    await removeScheduleItem(id)
    if (mock) setItems((current) => current.filter((row) => row.id !== id))
    else await load()
  })
  const sections = [
    { id: 'today', label: <><Icon name="activity" />Today</> },
    { id: 'memory', label: <><Icon name="brain" />Memory</> },
    { id: 'calendar', label: <><Icon name="calendar" />Calendar</> },
    { id: 'meds', label: <><Icon name="pill" />Meds</> },
    { id: 'phone', label: <><Icon name="phone" />Phone</> },
  ] as const
  const doses = today?.doses ?? []
  const alerts = today?.alerts ?? []
  const calls = today?.calls ?? []
  const results = today?.facecards ?? []
  const medsDone = doses.filter((dose) => dose.status === 'taken').length
  const scheduleRows = items.map((item) => <li key={item.id} className="flex items-center gap-3 py-1.5">
    <time className="w-12 shrink-0 tabular-nums text-stone-500">{item.time}</time><span className="flex-1">{item.label}</span>
    {doses.some((dose) => dose.schedule_item_id === item.id && dose.status === 'taken') && <Badge tone="good">Done</Badge>}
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
            {signedIn && <Button variant="outline" disabled={busy} onClick={checkIn}><Icon name="phone" /> Check in on Grandpa</Button>}
          </div>
          <div className="grid items-center gap-4 px-5 py-7 sm:grid-cols-2 sm:gap-6 sm:px-8 md:py-9 lg:grid-cols-[1.1fr_0.9fr_1.2fr]">
            <div>
              <p className="mb-3 text-sm font-medium text-penny-cream/90">{todayLabel}</p>
              <h1 className="max-w-xs text-4xl font-semibold leading-[1.03] tracking-tight sm:text-5xl lg:text-6xl">{signedIn ? 'Grandpa’s day' : 'Caretaker dashboard'}</h1>
              {signedIn && <button onClick={() => setTab('today')} className="mt-5 inline-flex items-center gap-2 rounded-full border border-penny-cream/55 px-4 py-2 text-sm font-medium hover:bg-penny-cream/15 focus-visible:outline-2 focus-visible:outline-penny-cream"><Icon name="list" /> View today’s schedule</button>}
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
      {!signedIn ? <div className="mx-auto max-w-6xl px-6 py-6"><Card className="max-w-sm">
        <CardHeader><CardTitle>Caretaker sign-in</CardTitle></CardHeader>
        <CardContent><form className="grid gap-4" onSubmit={signIn}>
          <label className="grid gap-1">Account<select className={field} name="token"><option value="lena">Lena</option><option value="rosa">Rosa</option></select></label>
          <label className="grid gap-1">PIN<input className={field} name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" required /></label>
          <Button type="submit" disabled={busy}>Sign in</Button>
        </form></CardContent>
      </Card></div> : <Tabs items={sections} value={tab} onChange={setTab}>
        {tab === 'today' && <div className="space-y-5">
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
            <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="brain" />Face cards today</CardTitle></CardHeader>
              <CardContent>{results.length ? <ul className="space-y-1 text-sm">{results.map((result, index) => <li key={index}>{people.find((person) => person.id === result.person_id)?.name ?? result.person_id} · {result.result === 'free' ? 'Named' : result.result === 'cued' ? 'Named after a hint' : 'Missed'}</li>)}</ul> : <Empty>None yet.</Empty>}</CardContent>
            </Card>
          </div>
        </div>}
        {tab === 'memory' && <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Icon name="brain" />Who Grandpa remembers</CardTitle><Button disabled={busy} onClick={nudge}><Icon name="send" /> Send a nudge now</Button></CardHeader>
          <CardContent><div className="overflow-x-auto"><table className="w-full text-left text-sm">
            <thead className="text-stone-500"><tr>{['Person', 'Estimated strength', 'Last call', 'Family sees'].map((title) => <th className="whitespace-nowrap px-2 py-2" key={title} scope="col">{title}</th>)}</tr></thead>
            <tbody className="divide-y divide-[#e4d9c3]">{today?.scores.map((row, index) => <tr className={index === 0 ? 'bg-penny-blush/60' : ''} key={row.id}>
              <th scope="row" className="p-2 font-medium"><span className="flex items-center gap-2"><Avatar person={row} size={28} />{row.name}{index === 0 && row.priority > 0.5 && <Badge tone="low">Next to call</Badge>}</span></th>
              <td className="p-2 tabular-nums">{Math.round(row.strength * 100)}%</td>
              <td className="p-2 tabular-nums">{row.days_since_call < 1 ? 'Today' : Math.round(row.days_since_call) + ' d ago'}</td>
              <td className="p-2"><Badge tone={row.label === 'Knows you well' ? 'good' : row.label === 'Could use a call' ? 'okay' : 'low'}>{row.label}</Badge></td>
            </tr>)}</tbody>
          </table></div>
          <CardDescription className="mt-4">Estimated strength reflects recent contact and face cards. Next to call also considers time since the last call.</CardDescription></CardContent>
        </Card>}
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
        {tab === 'meds' && <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="pill" />Current meds</CardTitle></CardHeader>
          <CardContent><ul className="divide-y divide-[#e4d9c3]">{medications.filter((item) => item.active).map((item) => <li className="py-3" key={item.id}>
            <p className="font-medium">{item.short_name}</p><p className="text-sm text-stone-500">{item.dose_text} · {item.times.join(', ')}</p></li>)}</ul></CardContent>
        </Card>}
        {tab === 'phone' && <Card><CardHeader><CardTitle className="flex items-center gap-2"><Icon name="list" />Approved contacts</CardTitle></CardHeader>
          <CardContent><ul className="divide-y divide-[#e4d9c3] text-sm">{people.map((person) => <li className="flex items-center gap-3 py-2" key={person.id}>
            <Avatar person={person} size={32} /><span className="font-medium">{person.name}</span><span className="text-stone-500">{person.relation ?? person.role}</span></li>)}</ul></CardContent>
        </Card>}
      </Tabs>}
    </main>
  )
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
