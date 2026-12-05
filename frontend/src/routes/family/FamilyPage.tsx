// Family phone (Coder A): PIN once, Call Grandpa, nudge and brief, greeting and recap, Grandpa's circle.
// Words only, never numbers. Calls through the app need no PIN of their own (docs/family.md).
import { useEffect, useEffectEvent, useState } from 'react'
import {
  checkPin, familyCircle, familyNudge, familyVisit, sendRecap, setToken, uploadGreeting, type CircleRow, type Nudge,
} from '../../lib/api'
import { answer, call, hangUp, onIncoming, register } from '../../lib/penny-call.js'
import { Avatar } from '../../ui/Avatar'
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
  const [talked, setTalked] = useState(false)  // true after a real call, to ask for the recap
  const [typed, setTyped] = useState('')
  const [saved, setSaved] = useState('')
  const [visitNote, setVisitNote] = useState('')  // '' = no visit tapped yet
  const [callState, setCallState] = useState<CallState>(mock ? 'off' : 'idle')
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
    for (const name of ['nudge', 'score_updated']) feed.addEventListener(name, refresh)
    return () => feed.close()
  }, [token])

  async function sendTyped() {
    const form = new FormData()
    form.append('text', typed)
    const r = await fetch('/api/recap', { method: 'POST', headers: { 'X-Penny-Token': token }, body: form })
    if (!r.ok) { setSaved('That didn’t go through. Try again.'); return }
    setSaved('Saved. Thank you!')
    setTyped('')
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
    let live = false  // only ask for a recap after a call that connected
    const accepted = () => { live = true; setCallState('live') }
    const ended = () => { if (live) { setTalked(true); setSaved('') } live = false; setCallState('idle') }
    window.addEventListener('penny-call:accepted', accepted)
    window.addEventListener('penny-call:ended', ended)
    return () => {
      stop()
      window.removeEventListener('penny-call:accepted', accepted)
      window.removeEventListener('penny-call:ended', ended)
    }
  }, [token])

  async function callGrandpa() {
    setCallState('calling')
    try {
      await call('grandpa')
    } catch (e) {
      console.warn('penny-call: call failed', e)
      setCallState('idle')
    }
  }

  return (
    <main className="mx-auto min-h-screen max-w-xl space-y-4 bg-penny-beige px-4 py-6 font-caretaker text-penny-ink sm:px-8">
      <header className="flex items-center gap-4 rounded-3xl bg-penny-olive p-5 text-white">
        <Avatar person={me ?? { id: token, name: token }} size={72} ring hideName />
        <div>
          <h1 className="text-3xl font-bold">Welcome, {me?.name ?? token}</h1>
          {me && <p>{me.status_label} · Last call: {lastCall(me.last_call_days)}</p>}
        </div>
      </header>
      {error && <p className="text-red-800">{error}</p>}
      {nudge?.window && <section className="mt-4 rounded-2xl bg-penny-butter p-4">
        <p className="text-xl font-semibold">Grandpa would love to hear from you</p>
        <p>Call between {nudge.window}, he’s free and alert then.</p>
        <p>{nudge.brief}</p>
      </section>}
      {nudge && !nudge.window && <p className="text-xl">Next time you call: {nudge.brief}</p>}
      <section className="space-y-3 rounded-3xl border border-[#d6c9ae] bg-penny-cream p-5">
        {callState === 'off' ? <p>Live calling isn't set up yet.</p>
          : callState === 'idle' ? <button className="min-h-14 rounded-2xl bg-penny-olive px-6 text-xl font-semibold text-white" onClick={() => void callGrandpa()}>Call Grandpa</button>
          : callState === 'ringing' ? <>
            <p className="text-xl">{caller} is calling you</p>
            <div className="flex gap-3">
              <button className="min-h-14 rounded-2xl bg-penny-blush px-6 text-xl font-semibold ring-2 ring-penny-outline" onClick={answer}>Answer</button>
              <button className="min-h-14 rounded-2xl bg-white px-6 text-xl font-semibold ring-2 ring-penny-outline" onClick={hangUp}>Not now</button>
            </div>
          </>
          : <>
            <p className="text-xl">{callState === 'live' ? "You're talking with Grandpa" : 'Calling Grandpa…'}</p>
            <button className="min-h-14 rounded-2xl bg-white px-6 text-xl font-semibold ring-2 ring-penny-outline" onClick={hangUp}>Hang up</button>
          </>}
        {/* Tier 2 item 4: a visit counts like a call; the score_updated event refreshes the circle. */}
        <button className={button} onClick={() => void familyVisit()
          .then(() => setVisitNote('Thanks for visiting Grandpa!'))
          .catch(() => setVisitNote('That didn’t go through. Try again.'))}>I visited</button>
        {visitNote && <p role="status">{visitNote}</p>}
      </section>
      {talked && <section className="space-y-3 rounded-3xl border border-[#d6c9ae] bg-penny-cream p-5">
        <h2 className="text-xl font-semibold">What did you talk about?</h2>
        <Recorder label="Record a recap" seconds={10}
          onDone={async (audio) => { await sendRecap(audio, '') }} />
        <label className="block">Or type it
          <input className={input + ' mt-1 block'} value={typed} maxLength={500} onChange={(e) => setTyped(e.target.value)} />
        </label>
        <button className={button} disabled={!typed.trim()} onClick={() => void sendTyped()}>Send</button>
        {saved && <p role="status">{saved}</p>}
      </section>}
      <section className="space-y-3 rounded-3xl border border-[#d6c9ae] bg-penny-cream p-5">
        <h2 className="text-xl font-semibold">Your hello</h2>
        <p>Grandpa hears this before your call.</p>
        <Recorder label="Record a hello" seconds={5} onDone={async (audio) => { await uploadGreeting(audio) }} />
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
