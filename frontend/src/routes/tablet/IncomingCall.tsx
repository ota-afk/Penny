// Tablet's incoming call (Coder A, docs/tablet.md): registers as grandpa, shows and says who is calling
// for 5 seconds, then answers by itself. Mounted by TabletPage once "Start Penny" is tapped (sound is allowed).
// shortcut: name only; the full primer (big photo, relation, topic line, the caller's own greeting) is next.
import { useEffect, useState } from 'react'
import { answer, hangUp, onIncoming, register } from '../../lib/penny-call.js'

const PRIMER_MS = 5000  // docs/tablet.md: primer for 5 seconds, then answer

export default function IncomingCall() {
  const [caller, setCaller] = useState<string | null>(null)  // null = no call ringing or live
  const [live, setLive] = useState(false)

  useEffect(() => {
    if (import.meta.env.VITE_USE_MOCK === 'true') return  // mock mode: no Twilio, nothing can ring
    let timer = 0
    const stop = onIncoming(({ identity }) => {
      const name = identity.charAt(0).toUpperCase() + identity.slice(1)
      setCaller(name)
      // Sound and text together (design rule 9).
      if ('speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(`${name} is calling`))
      timer = window.setTimeout(answer, PRIMER_MS)
    })
    const accepted = () => setLive(true)
    // Caller gave up or someone hung up: clear the screen and the pending auto-answer.
    const ended = () => { window.clearTimeout(timer); setCaller(null); setLive(false) }
    window.addEventListener('penny-call:accepted', accepted)
    window.addEventListener('penny-call:ended', ended)
    register('grandpa')
      .then((ok) => { if (!ok) console.warn('penny-call: no Twilio keys on the server, incoming calls are off') })
      .catch((e) => console.warn('penny-call: tablet could not register', e))
    return () => {
      stop()
      window.clearTimeout(timer)
      window.removeEventListener('penny-call:accepted', accepted)
      window.removeEventListener('penny-call:ended', ended)
    }
  }, [])

  if (!caller) return null
  // Covers only the middle: the date, the help button and the bottom bar stay visible (design rules 4, 5, 10).
  return (
    <div role="dialog" aria-live="assertive" aria-label={`${caller} is calling`}
      className="fixed inset-x-0 bottom-28 top-24 z-40 grid place-items-center bg-penny-blush px-5 text-center">
      <div className="space-y-6">
        <p className="text-4xl">{live ? 'You are talking with' : 'Calling you now'}</p>
        <h1 className="text-7xl font-bold">{caller}</h1>
        {live && <button className="min-h-20 rounded-2xl bg-white px-8 py-3 text-[28px] font-semibold shadow-sm ring-2 ring-penny-outline focus-visible:outline-4 focus-visible:outline-penny-ink"
          onClick={hangUp}>Hang up</button>}
      </div>
    </div>
  )
}
