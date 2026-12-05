import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  addScheduleItem, caretakerToday, contacts, meds, removeScheduleItem, runNudges, schedule,
  type Contact, type Med, type ScheduleItem, type ScoreRow,
} from '../../lib/api'
import { call, register } from '../../lib/penny-call.js'
import PennyBird from '../tablet/PennyBird'

type Today = {
  scores: ScoreRow[]
  calls?: { name: string; at: string }[]
  alerts?: { type: string; message: string }[]
  facecards?: { person_id: string; result: string }[]
  doses?: { schedule_item_id: number; label: string; status: string }[]
  mood?: string | null
}

const mock = import.meta.env.VITE_USE_MOCK === 'true'
const panel = 'rounded-3xl border border-penny-ink/20 bg-penny-cream p-6'
const field = 'rounded-xl border border-penny-ink/60 bg-penny-cream px-3 py-2'
const button = 'rounded-xl bg-penny-olive px-4 py-2 font-semibold text-white disabled:opacity-50'

export default function CaretakerPage() {
  const [today, setToday] = useState<Today>()
  const [items, setItems] = useState<ScheduleItem[]>([])
  const [medications, setMedications] = useState<Med[]>([])
  const [people, setPeople] = useState<Contact[]>([])
  const [signedIn, setSignedIn] = useState(mock)
  const [identity, setIdentity] = useState('lena')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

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
  }, [load])

  useEffect(() => {
    if (mock || !signedIn) return
    function refresh() { void load().catch(() => setStatus('Couldn’t refresh the dashboard.')) }
    const live = new EventSource('/api/events?token=lena')
    const timer = window.setInterval(refresh, 30_000)
    for (const event of ['score_updated', 'call_ended', 'recap_done', 'alert', 'nudge']) live.addEventListener(event, refresh)
    return () => { live.close(); window.clearInterval(timer) }
  }, [load, signedIn])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setBusy(true)
    setStatus('')
    try {
      const response = await fetch('/api/caretaker/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: form.get('token'), pin: form.get('pin') }),
      })
      if (!response.ok) throw new Error()
      setIdentity(String(form.get('token')))
      await load()
    } catch { setStatus('Couldn’t sign in. Check the account and PIN.') }
    finally { setBusy(false) }
  }

  async function act(action: () => Promise<void>) {
    setBusy(true)
    setStatus('')
    try { await action() }
    catch { setStatus('That didn’t go through. Try again.') }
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

  return (
    <main className="min-h-dvh p-5 font-caretaker sm:p-10">
      <div className="mx-auto max-w-6xl space-y-6">
        <header><img className="mb-3 h-12 w-auto object-contain" src="/brand/logo-bold.png" alt="Penny" /><h1 className="text-4xl font-bold">Caretaker dashboard</h1></header>
        {status && <p role="status" className="rounded-xl bg-penny-blush px-4 py-2">{status}</p>}
        {!signedIn ? <form className={panel + ' grid max-w-sm gap-4'} onSubmit={signIn}>
          <label className="grid gap-1">Account<select className={field} name="token"><option value="lena">Lena</option><option value="rosa">Rosa</option></select></label>
          <label className="grid gap-1">PIN<input className={field} name="pin" type="password" inputMode="numeric" pattern="[0-9]{4}" required /></label>
          <button className={button} disabled={busy}>Sign in</button>
        </form> : <>
          <section className={panel}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-bold">Memory scores</h2>
              <button className={button} disabled={busy} onClick={() => void act(async () => {
                const result = await runNudges()
                setStatus(result.nudged ? `Nudge prepared for ${people.find((person) => person.id === result.nudged)?.name ?? result.nudged}.` : 'No nudge is due.')
              })}>Run nudges</button>
            </div>
            <div className="overflow-auto"><table className="w-full text-left">
              <thead className="bg-penny-beige"><tr>{['Person', 'Half-life', 'Strength', 'Priority', 'Family sees'].map((title) => <th className="p-2" key={title} scope="col">{title}</th>)}</tr></thead>
              <tbody>{today?.scores.map((row) => <tr className="border-b border-penny-ink/10" key={row.id}>
                <th scope="row" className="p-2">{row.name}</th>
                <td className="p-2 tabular-nums">{row.half_life.toFixed(2)}</td>
                <td className="p-2 tabular-nums">{row.strength.toFixed(2)}</td>
                <td className="p-2 tabular-nums">{row.priority.toFixed(2)}</td>
                <td className="p-2"><span className={'inline-block rounded-lg px-2 py-1 ' + (row.label === 'Knows you well' ? 'bg-penny-sage' : row.label === 'Could use a call' ? 'bg-penny-butter' : 'bg-penny-beige')}>{row.label}</span></td>
              </tr>)}</tbody>
            </table></div>
            <p className="mt-4 text-sm">Strength = 2 raised to −days since exposure ÷ half-life. Priority = 0.6 × (1 − strength) + 0.4 × min(days since call ÷ 14, 1).</p>
          </section>
          <div className="grid gap-6 lg:grid-cols-2">
            <section className={panel + ' space-y-3'}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-2xl font-bold">Today</h2>
                <button className={button} disabled={busy} onClick={() => void act(async () => {
                  if (mock || !await register(identity)) {
                    setStatus('Live calling is unavailable.')
                    return
                  }
                  await call('grandpa')
                  setStatus('Calling Grandpa…')
                })}>Check in on Grandpa</button>
              </div>
              {today?.calls?.length ? <p>{today.calls.map((call) => call.name).join(', ')}</p> : <div className="flex items-center gap-2">
                <PennyBird mood="sleepy" className="w-20 shrink-0" />
                <p>No calls yet</p>
              </div>}
              <p>{today?.facecards?.length ?? 0} face card results today</p>
              {today?.mood && <p>Mood · {today.mood}</p>}
              {today?.doses?.map((dose) => <p key={dose.schedule_item_id}>{dose.label} · {dose.status === 'taken' ? 'Marked done' : dose.status}</p>)}
              <h3 className="text-lg font-semibold">Alerts</h3>
              {today?.alerts?.length ? today.alerts.map((alert, index) => <p className="rounded-xl bg-penny-blush p-3" key={index}>{alert.message}</p>) : <div className="flex items-center gap-2">
                <PennyBird mood="sleepy" className="w-20 shrink-0" />
                <p>None yet</p>
              </div>}
            </section>
            <section className={panel + ' space-y-3'}>
              <h2 className="text-2xl font-bold">Medication reminders</h2>
              <ul className="space-y-2">{medications.filter((item) => item.active).map((item) => <li key={item.id}><strong>{item.short_name}</strong> · {item.dose_text} · {item.times.join(', ')}</li>)}</ul>
            </section>
          </div>
          <section className={panel + ' space-y-4'}>
            <h2 className="text-2xl font-bold">Daily schedule</h2>
            <ul className="divide-y divide-penny-ink/15">{items.map((item) => <li className="flex items-center justify-between gap-3 py-2" key={item.id}>
              <span><time>{item.time}</time> · {item.label}</span>
              <button className="font-semibold text-penny-rose" aria-label={`Remove ${item.label}`} disabled={busy} onClick={() => void act(async () => {
                await removeScheduleItem(item.id)
                if (mock) setItems((current) => current.filter((row) => row.id !== item.id))
                else await load()
              })}>Remove</button>
            </li>)}</ul>
            <form className="flex flex-wrap items-end gap-3" onSubmit={add}>
              <label className="grid gap-1">Time<input className={field} name="time" type="time" required /></label>
              <label className="grid gap-1">Label<input className={field} name="label" required maxLength={120} /></label>
              <label className="grid gap-1">Type<select className={field} name="type">
                {['meal', 'walk', 'appointment', 'rest', 'quiet', 'facecards'].map((type) => <option key={type}>{type}</option>)}
              </select></label>
              <button className={button} disabled={busy}>Add item</button>
            </form>
          </section>
          <section className={panel}>
            <h2 className="mb-3 text-2xl font-bold">Approved contacts</h2>
            <ul className="grid gap-2 sm:grid-cols-2">{people.map((person) => <li key={person.id}>{person.name} · {person.relation ?? person.role}</li>)}</ul>
          </section>
        </>}
      </div>
    </main>
  )
}
