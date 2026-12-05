// Family phone (Coder A): PIN once, Call Grandpa, nudge and brief, greeting and recap, Grandpa's circle.
// Words only, never numbers. Calls through the app need no PIN of their own (docs/family.md).
import { useEffect, useEffectEvent, useState } from 'react'
import {
  checkPin, familyCircle, familyNudge, familyVisit, sendRecap, setToken, uploadGreeting, type CircleRow, type Nudge,
} from '../../lib/api'
import { answer, call, hangUp, onIncoming, register } from '../../lib/penny-call.js'
import { Avatar } from '../../ui/Avatar'
import PennyBird from '../tablet/PennyBird'
import Recorder from './Recorder'

const mock = import.meta.env.VITE_USE_MOCK === 'true'
const input = 'min-h-14 w-full max-w-xs rounded-2xl bg-white px-4 text-xl ring-2 ring-penny-outline'
const button = 'min-h-14 rounded-2xl bg-penny-blush px-6 text-xl font-semibold ring-2 ring-penny-outline'
const lastCall = (days: number) => days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`

// off = no live calling (mock mode, no Twilio keys, or setup failed); the page still works without it.
// ringing = Grandpa (or the caretaker) is calling this phone from the tablet.
type CallState = 'idle' | 'calling' | 'ringing' | 'live' | 'off'

export default function FamilyPage({ token }: { token: string }) {
  setToken(token)
  const key = `penny-pin-${token}`  // remembered on this phone
  const [ready, setReady] = useState(() => localStorage.getItem(key) === 'ok')
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')

  if (ready) return <Family token={token} />
  return (
    <main className="mx-auto min-h-screen max-w-xl space-y-4 bg-penny-beige px-4 py-6 font-caretaker text-penny-ink sm:px-8">
      <h1 className="text-3xl font-bold">Welcome to Penny</h1>
      <form className="mt-4 space-y-3" onSubmit={(e) => {
        e.preventDefault()
        setError('')
        checkPin(token, pin)
          .then(() => { localStorage.setItem(key, 'ok'); setReady(true) })
          .catch(() => setError('That PIN doesn’t match this link.'))
      }}>
        <label className="block text-xl">Your 4-digit PIN
          <input className={input + ' mt-2 block'} type="password" inputMode="numeric" maxLength={4}
            value={pin} onChange={(e) => setPin(e.target.value)} />
        </label>
        <button className={button} disabled={pin.length !== 4}>Open</button>
        {error && <p role="alert" className="text-red-800">{error}</p>}
      </form>
    </main>
  )
}

function Family({ token }: { token: string }) {
  const [people, setPeople] = useState<CircleRow[]>([])
  const [me, setMe] = useState<CircleRow | null>(null)  // null = not loaded yet, so no "Your card"
  const [nudge, setNudge] = useState<Nudge | null>(null)  // null = no brief yet; window null = brief only
  const [error, setError] = useState('')
  const draftKey = `penny-recap-${token}`
  const [submission, setSubmission] = useState(() => sessionStorage.getItem(draftKey) ?? '')
  const [typed, setTyped] = useState(() => sessionStorage.getItem(draftKey + '-text') ?? '')
  const [sending, setSending] = useState(false)
  const [recording, setRecording] = useState(false)
  const [saved, setSaved] = useState('')
  const [visitNote, setVisitNote] = useState('')  // '' = no visit tapped yet
  const [callState, setCallState] = useState<CallState>(mock ? 'off' : 'idle')
  const [elapsed, setElapsed] = useState(0)
  const [caller, setCaller] = useState('Grandpa')  // who is ringing this phone

  const load = useEffectEvent(() => {
    Promise.all([familyCircle(), familyNudge()])
      .then(([circle, next]) => { setPeople(circle.people); setMe(circle.me); setNudge(next); setError('') })
      .catch((e: Error) => setError(e.message))
  })

  useEffect(() => {
    load()
    if (mock) return
    const feed = new EventSource(`/api/events?token=${encodeURIComponent(token)}`)
    const refresh = () => load()
    for (const name of ['open', 'nudge', 'score_updated']) feed.addEventListener(name, refresh)
    feed.addEventListener('call_ended', (event) => {
      const ended = JSON.parse(event.data)
      if (ended.talked && ended.person_id === token && sessionStorage.getItem(draftKey)
          && !sessionStorage.getItem(draftKey + '-call')) sessionStorage.setItem(draftKey + '-call', ended.call_id)
    })
    return () => feed.close()
  }, [token, draftKey])

  async function saveRecap(content: string | Blob) {
    setSending(true)
    setSaved('')
    try {
      await sendRecap(content, sessionStorage.getItem(draftKey + '-call') ?? '', submission)
      sessionStorage.removeItem(draftKey)
      sessionStorage.removeItem(draftKey + '-text')
      sessionStorage.removeItem(draftKey + '-call')
      setTyped('')
      setSubmission('')
      setSaved('Saved. Thank you!')
    } catch {
      if (typeof content !== 'string') throw new Error('Recap upload failed')
      setSaved('That didn’t go through. Try again.')
    } finally {
      setSending(false)
    }
  }

  useEffect(() => {
    if (mock) return
    // Register on load, so the tap below only has to connect (iPhone wants the mic prompt from a tap).
    register(token)
      .then((ok) => { if (!ok) setCallState('off') })
      .catch((e) => { console.warn('penny-call: family page could not register', e); setCallState('off') })
    const stop = onIncoming(({ identity }) => {
      setCaller(identity === 'grandpa' ? 'Grandpa' : identity.charAt(0).toUpperCase() + identity.slice(1))
      setCallState('ringing')
    })
    const accepted = () => {
      const id = sessionStorage.getItem(draftKey) ?? crypto.randomUUID()
      sessionStorage.setItem(draftKey, id)
      setSubmission(id)
      setSaved('')
      setElapsed(0)
      setCallState('live')
    }
    const ended = () => setCallState('idle')
    window.addEventListener('penny-call:accepted', accepted)
    window.addEventListener('penny-call:ended', ended)
    return () => {
      stop()
      window.removeEventListener('penny-call:accepted', accepted)
      window.removeEventListener('penny-call:ended', ended)
    }
  }, [token, draftKey])

  async function callGrandpa() {
    setCaller('Grandpa')
    setCallState('calling')
    try {
      await call('grandpa')
    } catch (e) {
      console.warn('penny-call: call failed', e)
      setCallState('idle')
      setError('The call didn’t connect. Try again.')
    }
  }

  const member = people.find((person) => person.id === token)
  const name = member?.name ?? token.charAt(0).toUpperCase() + token.slice(1)

  useEffect(() => {
    if (callState !== 'live') return
    const started = Date.now()
    const timer = window.setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000)
    return () => window.clearInterval(timer)
  }, [callState])

  if (['ringing', 'calling', 'live'].includes(callState)) {
    const ringing = callState === 'ringing'
    const live = callState === 'live'
    return <main className="grid min-h-dvh place-items-center bg-penny-cream px-5 text-center text-penny-ink">
      <div className="grid justify-items-center gap-5" role="region" aria-label="Phone call">
        <PennyBird mood={live ? 'happy' : 'wave'} className="w-40" />
        <h1 className="text-4xl font-bold">{ringing ? caller + ' is calling' : live ? 'On the phone with ' + caller : 'Calling Grandpa…'}</h1>
        {live && <p className="text-xl tabular-nums" aria-label="Call duration">{Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</p>}
        {ringing && <button className={button} onClick={answer}>Answer</button>}
        <button className={button} onClick={hangUp}>{ringing ? 'Not now' : 'End call'}</button>
      </div>
    </main>
  }

  return (
    <main className="mx-auto min-h-screen max-w-xl space-y-5 bg-penny-beige px-4 py-6 font-caretaker text-penny-ink sm:px-8">
      <header className="flex items-center gap-4">
        <Avatar person={member ?? { id: token, name }} size={68} ring hideName />
        <h1 className="font-hand text-5xl font-bold leading-tight">Welcome, {name}</h1>
      </header>
      {error && <p role="alert" className="text-red-800">{error}</p>}
      <section className="space-y-2 rounded-3xl border border-[#d6c9ae] bg-penny-cream p-5 shadow-sm" aria-label="Call suggestion">
        <h2 className="text-2xl font-bold">{nudge || member?.status_label === 'Needs a call soon' ? 'Grandpa would love to hear from you' : member?.status_label === 'Could use a call' ? 'A good time to catch up' : 'Stay in touch with Grandpa'}</h2>
        {nudge ? <>{nudge.window && <p className="font-semibold text-penny-olive">Call between {nudge.window}.</p>}<p>{nudge.brief}</p></> : <p>Penny will show a suggested call time here when one is available.</p>}
      </section>
      <section className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-3xl bg-penny-cream p-4 sm:p-6">
        <div className="space-y-3"><h2 className="text-xl font-bold">Record a five-second hello</h2>
          <p>Grandpa hears your voice before the call connects.</p>
          <Recorder label="Record" seconds={5} onDone={async (audio) => {
            const { greeting_url } = await uploadGreeting(audio)
            if (!greeting_url) return 'Demo recording complete. Record again in backend mode to save your hello.'
          }} />
        </div>
        <button className="grid max-w-28 justify-items-center gap-1 rounded-3xl border border-[#d6c9ae] bg-penny-beige px-2 py-3 font-semibold disabled:opacity-60" disabled={callState === 'off'} onClick={() => void callGrandpa()}>
          <PennyBird mood="wave" className="w-20" />
          <span aria-hidden="true">☎</span> Call Grandpa
        </button>
        {callState === 'off' && <p className="col-span-2 text-sm">Live calling is unavailable.</p>}
        {/* Tier 2 item 4: a visit counts like a call; the score_updated event refreshes the circle. */}
        <div className="col-span-2 space-y-2">
          <button className={button} onClick={() => void familyVisit()
            .then(() => setVisitNote('Thanks for visiting Grandpa!'))
            .catch(() => setVisitNote('That didn’t go through. Try again.'))}>I visited</button>
          {visitNote && <p role="status">{visitNote}</p>}
        </div>
      </section>
      {submission && <section className="space-y-3 rounded-3xl border border-[#d6c9ae] bg-penny-cream p-5">
        <h2 className="text-xl font-semibold">What did you talk about?</h2>
        <Recorder label="Record a recap" seconds={10}
          disabled={sending} onBusyChange={setRecording} onDone={saveRecap} />
        <label className="block">Or type it
          <input className={input + ' mt-1 block'} value={typed} maxLength={500} disabled={sending} onChange={(e) => {
            setTyped(e.target.value)
            sessionStorage.setItem(draftKey + '-text', e.target.value)
          }} />
        </label>
        <button className={button} disabled={sending || recording || !typed.trim()} onClick={() => void saveRecap(typed)}>Send</button>
      </section>}
      {saved && <p role="status">{saved}</p>}
      <section className="overflow-hidden rounded-3xl border border-[#d6c9ae] bg-penny-cream">
        <h2 className="border-b border-[#d6c9ae] px-4 py-3 font-hand text-4xl font-bold">Call history</h2>
        <ul className="divide-y divide-[#e4d9c3] px-4">
          {people.map((p) => <li key={p.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 py-3">
            <Avatar person={p} size={44} hideName />
            <div><strong>{p.name}</strong> · {p.relation}<p className="text-sm">Last called {p.last_call_days === 0 ? 'today' : p.last_call_days === 1 ? 'yesterday' : p.last_call_days + ' days ago'}</p>
              <p className="text-sm text-penny-olive">{p.status_label}{p.called_this_week && ' · Called this week'}</p></div>
            <span aria-hidden="true" className={'size-5 rounded-md border border-penny-ink/40 ' + (p.status_label === 'Knows you well' ? 'bg-penny-sage' : p.status_label === 'Could use a call' ? 'bg-penny-butter' : 'bg-penny-pink')} />
          </li>)}
        </ul>
      </section>
      <h2 className="mt-4 text-xl font-semibold">Grandpa's circle</h2>
      <p className="flex flex-wrap items-center gap-2">
        <span className="font-semibold">This week</span>
        {people.filter((p) => p.called_this_week).map((p) =>
          <span className="rounded-full bg-penny-butter px-3 py-1" key={p.id}>{p.name}</span>)}
      </p>
      <ul className="divide-y divide-[#e4d9c3] rounded-3xl border border-[#d6c9ae] bg-penny-cream px-4">
        {people.filter((p) => p.id !== me?.id).map((p) => <li className="flex items-center gap-3 py-3" key={p.id}>
          <Avatar person={p} size={44} hideName />
          <div><strong>{p.name}</strong> · {p.relation}<p>{p.status_label} · last call {lastCall(p.last_call_days)}</p></div>
        </li>)}
      </ul>
    </main>
  )
}
