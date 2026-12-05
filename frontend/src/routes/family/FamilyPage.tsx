// Family phone (Coder A). Placeholder: proves the route and the API load. Words only, never numbers.
// Call Grandpa (11:00 block): no PIN here, the personal link already proves who's calling (docs/family.md).
import { useEffect, useState } from 'react'
import { familyCircle, setToken } from '../../lib/api'
import { answer, call, hangUp, onIncoming, register } from '../../lib/penny-call.js'
import { useLoad } from '../../lib/useLoad'

// off = no live calling (mock mode, no Twilio keys, or setup failed); the page still works without it.
// ringing = Grandpa (or the caretaker) is calling this phone from the tablet.
type CallState = 'idle' | 'calling' | 'ringing' | 'live' | 'off'

export default function FamilyPage({ token }: { token: string }) {
  setToken(token)
  const { data, error } = useLoad(familyCircle)
  const mock = import.meta.env.VITE_USE_MOCK === 'true'
  const [callState, setCallState] = useState<CallState>(mock ? 'off' : 'idle')
  const [caller, setCaller] = useState('Grandpa')  // who is ringing this phone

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
    const accepted = () => setCallState('live')
    const ended = () => setCallState('idle')
    window.addEventListener('penny-call:accepted', accepted)
    window.addEventListener('penny-call:ended', ended)
    return () => {
      stop()
      window.removeEventListener('penny-call:accepted', accepted)
      window.removeEventListener('penny-call:ended', ended)
    }
  }, [token, mock])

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
    <main className="min-h-screen p-6">
      <h1 className="text-3xl font-bold">Family · {token}</h1>
      {error && <p className="text-red-800">{error}</p>}
      <section className="mt-4 space-y-2">
        {callState === 'off' ? <p>Live calling isn't set up yet.</p>
          : callState === 'idle' ? <button className="min-h-14 rounded-2xl bg-penny-blush px-6 text-xl font-semibold ring-2 ring-penny-outline" onClick={() => void callGrandpa()}>Call Grandpa</button>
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
      </section>
      <h2 className="mt-4 text-xl font-semibold">Grandpa's circle</h2>
      <ul className="mt-2 space-y-1">
        {data?.people.map((p) => <li key={p.id}>{p.name}, {p.relation}: {p.status_label}</li>)}
      </ul>
    </main>
  )
}
