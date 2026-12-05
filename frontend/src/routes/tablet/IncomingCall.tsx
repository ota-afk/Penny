// Tablet's incoming call (Coder A, docs/tablet.md): registers as grandpa, shows and says who is calling
// for 5 seconds, then answers by itself. Mounted by TabletPage once "Start Penny" is tapped (sound is allowed).
// The primer: big photo, name, relation, last topic, and the caller's own recorded hello.
import { useEffect, useState } from 'react'
import { Avatar } from '../../ui/Avatar'
import { personPage, type PersonPage } from '../../lib/api'
import { answer, hangUp, onIncoming, register } from '../../lib/penny-call.js'

const PRIMER_MS = 5000  // docs/tablet.md: primer for 5 seconds, then answer

export default function IncomingCall() {
  const [caller, setCaller] = useState<string | null>(null)  // null = no call ringing or live
  const [live, setLive] = useState(false)
  const [profile, setProfile] = useState<PersonPage | null>(null)  // null = not loaded, show the name only

  useEffect(() => {
    if (import.meta.env.VITE_USE_MOCK === 'true') return  // mock mode: no Twilio, nothing can ring
    let timer = 0
    let hello: HTMLAudioElement | null = null  // the caller's recorded greeting, while it plays
    let ringing = ''  // who is ringing now; '' = nobody, so a late profile is ignored
    const say = (text: string) => {  // sound and text together (design rule 9)
      if ('speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance(text))
    }
    const stop = onIncoming(({ identity }) => {
      const name = identity.charAt(0).toUpperCase() + identity.slice(1)
      ringing = identity
      setCaller(name)
      setProfile(null)
      timer = window.setTimeout(answer, PRIMER_MS)
      personPage(identity)
        .then((p) => {
          if (ringing !== identity) return
          setProfile(p)
          if (!p.greeting_url) return say(`${name} is calling`)
          hello = new Audio(p.greeting_url)
          hello.play().catch(() => say(`${name} is calling`))
        })
        .catch(() => { if (ringing === identity) say(`${name} is calling`) })
    })
    const accepted = () => { hello?.pause(); setLive(true) }
    // Caller gave up or someone hung up: clear the screen and the pending auto-answer.
    const ended = () => { window.clearTimeout(timer); ringing = ''; hello?.pause(); setCaller(null); setLive(false) }
    window.addEventListener('penny-call:accepted', accepted)
    window.addEventListener('penny-call:ended', ended)
    register('grandpa')
      .then((ok) => { if (!ok) console.warn('penny-call: no Twilio keys on the server, incoming calls are off') })
      .catch((e) => console.warn('penny-call: tablet could not register', e))
    return () => {
      stop()
      window.clearTimeout(timer)
      ringing = ''
      hello?.pause()
      window.removeEventListener('penny-call:accepted', accepted)
      window.removeEventListener('penny-call:ended', ended)
    }
  }, [])

  if (!caller) return null
  // Covers only the middle: the date, the help button and the bottom bar stay visible (design rules 4, 5, 10).
  return (
    <div role="dialog" aria-live="assertive" aria-label={`${caller} is calling`}
      className="fixed inset-x-0 bottom-28 top-24 z-40 grid place-items-center bg-penny-cream px-5 text-center">
      <div className="space-y-6">
        <p className="text-4xl">{live ? 'You are talking with' : 'Calling you now'}</p>
        <Avatar person={profile ?? { id: caller.toLowerCase(), name: caller }} size={176} ring hideName />
        <h1 className="text-7xl font-bold">{caller}</h1>
        {profile?.relation && <p className="text-4xl">{profile.relation}</p>}
        {profile?.topics[0] && <p className="text-3xl">You talked about {profile.topics[0]}.</p>}
        {live && <button className="min-h-20 rounded-2xl bg-white px-8 py-3 text-[28px] font-semibold shadow-sm ring-2 ring-penny-outline focus-visible:outline-4 focus-visible:outline-penny-ink"
          onClick={hangUp}>Hang up</button>}
      </div>
    </div>
  )
}
