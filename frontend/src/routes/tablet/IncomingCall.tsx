// Tablet's incoming call (Coder A, docs/tablet.md): registers as grandpa, shows and says who is calling
// for 5 seconds, then answers by itself. Mounted by TabletPage once "Start Penny" is tapped (sound is allowed).
// The primer: big photo, name, relation, last topic, and the caller's own recorded hello.
import { useEffect, useState } from 'react'
import PennyBird from './PennyBird'
import { Avatar } from '../../ui/Avatar'
import { personPage, type PersonPage } from '../../lib/api'
import { answer, hangUp, onIncoming, register, setCallMuted } from '../../lib/penny-call.js'

const PRIMER_MS = 5000  // docs/tablet.md: primer for 5 seconds, then answer

export default function IncomingCall() {
  const [caller, setCaller] = useState<string | null>(null)  // null = no call ringing or live
  const [live, setLive] = useState(false)
  const [outgoing, setOutgoing] = useState(false)
  const [muted, setMuted] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [speaking, setSpeaking] = useState(false)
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
      setOutgoing(false)
      ringing = identity
      setMuted(false); setSeconds(0); setSpeaking(false)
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
    const dial = (event: Event) => {
      const person = (event as CustomEvent<PersonPage>).detail
      setOutgoing(true)
      setProfile(person)
      setCaller(person.name)
      setMuted(false)
      setSeconds(0)
      setSpeaking(false)
    }
    window.addEventListener('tablet:outgoing', dial)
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
      window.removeEventListener('tablet:outgoing', dial)
      window.removeEventListener('penny-call:accepted', accepted)
      window.removeEventListener('penny-call:ended', ended)
    }
  }, [])

  useEffect(() => {
    if (!live) return
    const start = Date.now()
    const tick = window.setInterval(() => setSeconds(Math.floor((Date.now() - start) / 1000)), 1000)
    const voice = (event: Event) => setSpeaking((event as CustomEvent<boolean>).detail)
    window.addEventListener('penny-call:voice', voice)
    return () => { window.clearInterval(tick); window.removeEventListener('penny-call:voice', voice) }
  }, [live])

  if (!caller) return null
  // Covers only the middle: the date, the help button and the bottom bar stay visible (design rules 4, 5, 10).
  return (
    <div role="dialog" aria-live="assertive" aria-label={`${caller} is calling`}
      className="fixed inset-x-0 bottom-28 top-24 z-40 grid place-items-center bg-penny-cream px-5 text-center">
      <div className="grid justify-items-center gap-2">
        <p className="text-4xl">{live ? 'You are talking with' : outgoing ? 'Calling' : 'Calling you now'}</p>
        <div className="flex items-center gap-4"><PennyBird mood={live ? 'talk' : 'wave'} talking={live && speaking} className="w-24 sm:w-36" />
        <Avatar person={profile ?? { id: caller.toLowerCase(), name: caller }} size={100} ring hideName /></div>
        <h1 className="text-5xl font-bold">{caller}</h1>
        {profile?.relation && <p className="text-4xl">{profile.relation}</p>}
        {profile?.topics[0] && <p className="text-3xl">You talked about {profile.topics[0]}.</p>}
        {live && <p className="tabular-nums text-2xl">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</p>}
        {(live || outgoing) && <div className="flex gap-4">{live && <button className="rounded-2xl border-2 bg-penny-cream px-6" aria-pressed={muted} onClick={() => { setCallMuted(!muted); setMuted(!muted) }}>{muted ? 'Unmute' : 'Mute'}</button>}<button className="min-h-20 rounded-2xl bg-white px-8 py-3 text-[28px] font-semibold shadow-sm ring-2 ring-penny-outline focus-visible:outline-4 focus-visible:outline-penny-ink"
          onClick={hangUp}>End call</button></div>}
      </div>
    </div>
  )
}
