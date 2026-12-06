import './tablet-home.css'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import {
  alertHelp, faceCardResult, faceCardsNext, faceCardVoice, markDone, notepad, personPage, recall, setToken, tabletToday, tree, visits,
  type FaceCard, type FaceResult, type NotepadEntry, type PersonPage, type RecallResult, type TreePerson, type VisitEntry,
} from '../../lib/api'
import { call, register } from '../../lib/penny-call.js'
import IncomingCall from './IncomingCall'
import PennyBird from './PennyBird'
import { Avatar } from '../../ui/Avatar'
import VoiceClue from './VoiceClue'
import Recorder from '../family/Recorder'

const control = 'min-h-20 rounded-2xl border-2 border-penny-ink px-6 py-3 font-bold focus-visible:outline-4 focus-visible:outline-offset-2 focus-visible:outline-penny-ink'
const button = control + ' bg-penny-cream'
const primary = control + ' border-penny-ink bg-penny-olive text-white'
const help = control + ' border-4 bg-penny-pink text-penny-ink'

type Reminder = {
  schedule_item_id: number
  label: string
  type: string
  reminder_audio_url: string | null
  text: string
}
function speaking(active: boolean) {
  window.dispatchEvent(new CustomEvent('penny-speaking', { detail: active }))
}

// Fake face-card hints for the demo people: a clue that points to the person without saying the name.
// shortcut: hardcoded here so seed.json and the facecards contract stay untouched; move into seed.json once both coders agree.
const HINTS: Record<string, string> = {
  lena: 'She lives with you and makes your morning coffee.',
  sam: 'He is your boy. He phones you every couple of days.',
  maya: 'She is your granddaughter. She was just in her school play.',
  theo: 'He is your grandson. You two love to go fishing.',
  rosa: 'She comes in the evenings to help you at home.',
}

// Today's high in °F and WMO weather code. Null = no location set or the fetch failed; the header then shows only the date.
type Weather = { high: number; code: number }

// WMO weather code (Open-Meteo `weather_code`) in one plain word.
function condition(code: number) {
  return code === 0 ? 'Sunny' : code <= 2 ? 'Partly cloudy' : code === 3 ? 'Cloudy' : code <= 48 ? 'Foggy'
    : code <= 67 || (code >= 80 && code <= 82) ? 'Rainy' : code <= 86 ? 'Snowy' : 'Stormy'
}

// A plain clothing tip, because people with dementia often dress the same whatever the weather.
function dressTip(high: number) {
  return high >= 80 ? 'Hot day. Wear light clothes.' : high <= 50 ? 'Cold day. Wear a warm coat.' : 'Mild day. Bring a light jacket.'
}

function displayTime(time: string) {
  const [hour, minute] = time.split(':').map(Number)
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`
}

export default function TabletPage() {
  const [data, setData] = useState<Awaited<ReturnType<typeof tabletToday>>>()
  const [error, setError] = useState(false)
  const [intro, setIntro] = useState(true)
  const [greetingPlaying, setGreetingPlaying] = useState(false)
  const [greetingNeedsTap, setGreetingNeedsTap] = useState(false)
  const greeting = useRef<HTMLAudioElement | null>(null)
  const [tab, setTab] = useState<'Today' | 'Calls today' | 'My family'>('Today')
  const [now, setNow] = useState(() => new Date())
  const [entries, setEntries] = useState<NotepadEntry[]>([])
  const [people, setPeople] = useState<TreePerson[]>([])
  const [person, setPerson] = useState<PersonPage | null>(null)
  const [cards, setCards] = useState<FaceCard[]>([])
  const [stage, setStage] = useState<'ask' | 'free' | 'cued' | 'reveal'>('ask')
  const [dismissed, setDismissed] = useState<number[]>([])
  const [feedback, setFeedback] = useState('')
  const [busy, setBusy] = useState(false)
  const [voiceBusy, setVoiceBusy] = useState(false)
  const [lastRecall, setLastRecall] = useState<{ date: string; title: string; text: string } | null>(null)
  const recallReply = lastRecall?.date === now.toDateString() ? lastRecall : null
  // Tier 2 item 4: after "Who called you today?", the same screen asks "Who visited today?" if anyone visited.
  const [visitors, setVisitors] = useState<VisitEntry[]>([])
  const [recallKind, setRecallKind] = useState<'call' | 'visit'>('call')
  const [lastVisit, setLastVisit] = useState<{ date: string; title: string; text: string } | null>(null)
  const visitReply = lastVisit?.date === now.toDateString() ? lastVisit : null
  const shownReply = recallKind === 'visit' ? visitReply : recallReply
  // Mock mode gets a fixed cold day so the demo shows the tip without network.
  const [weather, setWeather] = useState<Weather | null>(() => import.meta.env.VITE_USE_MOCK === 'true' ? { high: 34, code: 3 } : null)
  const [finishedPictures, setFinishedPictures] = useState(false)
  const [recallDay, setRecallDay] = useState<string | null>(null)
  const recalling = recallDay === now.toDateString()
  const card = cards[0]
  const [reminders, setReminders] = useState<Reminder[]>([])
  const activeReminder = reminders[0]

  function playGreeting() {
    const audio = greeting.current
    if (!audio) return
    void audio.play().catch(() => {
      if (greeting.current === audio) setGreetingNeedsTap(true)
    })
  }

  useEffect(() => {
    const audio = new Audio('/penny-hello.wav')
    audio.preload = 'auto'
    greeting.current = audio
    const played = () => { setGreetingPlaying(true); setGreetingNeedsTap(false) }
    const ended = () => setGreetingPlaying(false)
    audio.addEventListener('playing', played)
    audio.addEventListener('ended', ended)
    audio.addEventListener('pause', ended)
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const helloTimer = window.setTimeout(playGreeting, reducedMotion ? 0 : 550)
    const introTimer = window.setTimeout(() => setIntro(false), reducedMotion ? 1700 : 2800)
    return () => {
      greeting.current = null
      window.clearTimeout(helloTimer)
      window.clearTimeout(introTimer)
      audio.removeEventListener('playing', played)
      audio.removeEventListener('ended', ended)
      audio.removeEventListener('pause', ended)
      audio.pause()
    }
  }, [])

  // shortcut: fetched once when the page opens, so a tablet left on past midnight keeps yesterday's weather; refetch on date change if that matters.
  useEffect(() => {
    const { VITE_USE_MOCK, VITE_WEATHER_LAT: lat, VITE_WEATHER_LON: lon } = import.meta.env
    if (VITE_USE_MOCK === 'true' || !lat || !lon) return
    const request = new AbortController()  // cleanup cancels the fetch, so nothing updates a closed screen
    // Open-Meteo: free, no API key. Coordinates come from .env so the real location stays out of Git.
    fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,weather_code&temperature_unit=fahrenheit&timezone=auto&forecast_days=1`, { signal: request.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error(`weather ${response.status}`)))
      .then((body) => setWeather({ high: Math.round(body.daily.temperature_2m_max[0]), code: body.daily.weather_code[0] }))
      // Weather is extra: on failure the header just shows the date, but leave a trace for whoever debugs it.
      .catch((error) => { if (!request.signal.aborted) console.warn('Weather unavailable', error) })
    return () => request.abort()
  }, [])

  async function refreshSchedule() {
    try {
      setData(await tabletToday())
      setError(false)
    } catch { setError(true) }
  }

  async function openPictures() {
    if (finishedPictures || cards.length) return
    setCards((await faceCardsNext()).cards)
    setStage('ask')
    setPerson(null)
    setRecallDay(null)
    setTab('Today')
  }

  async function openRecall() {
    const openedAt = new Date()
    if (lastRecall?.date === openedAt.toDateString()) return
    const [calls, family, seen] = await Promise.all([notepad(), tree(), visits()])
    setEntries(calls.entries)
    setPeople(family.people)
    setVisitors(seen.entries)
    setRecallKind('call')
    setCards([])
    setPerson(null)
    setNow(openedAt)
    setRecallDay(openedAt.toDateString())
    setTab('Today')
  }

  const onReminder = useEffectEvent((event: MessageEvent<string>) => {
    const reminder = JSON.parse(event.data) as Reminder
    void refreshSchedule()
    if (reminder.type === 'facecards' || reminder.type === 'recall') {
      void (reminder.type === 'facecards' ? openPictures() : openRecall())
        .catch(() => setFeedback('That activity couldn’t open. Try again from Today.'))
      return
    }
    setReminders((current) => current.some((item) => item.schedule_item_id === reminder.schedule_item_id)
      ? current : [...current, reminder])
  })

  const onScoreUpdated = useEffectEvent(async () => {
    try {
      if (person) {
        const updated = await personPage(person.id)
        setPerson((current) => current?.id === updated.id ? updated : current)
      } else if (recalling || tab === 'Calls today') {
        setEntries((await notepad()).entries)
        if (recalling) { setPeople((await tree()).people); setVisitors((await visits()).entries) }
      } else if (tab === 'My family') {
        setPeople((await tree()).people)
      } else {
        setEntries((await notepad()).entries)
        await refreshSchedule()
      }
    } catch { setFeedback('Couldn’t refresh this screen.') }
  })

  useEffect(() => {
    if (intro) return
    setToken('tablet')
    if (import.meta.env.VITE_USE_MOCK === 'true') {
      const initial = window.setTimeout(() => void onScoreUpdated(), 0)
      const timer = window.setInterval(() => setNow(new Date()), 30_000)
      return () => { window.clearTimeout(initial); window.clearInterval(timer) }
    }
    const feed = new EventSource('/api/events?token=tablet')
    const refresh = () => { void onScoreUpdated() }
    // Demo reset sends {reset: true}: start over, so face cards and the recall can run again (contracts §3).
    const scores = (event: MessageEvent<string>) => { if (JSON.parse(event.data).reset) window.location.reload(); else refresh() }
    const reminder = (event: MessageEvent<string>) => onReminder(event)
    feed.addEventListener('open', refresh)
    feed.addEventListener('reminder', reminder)
    feed.addEventListener('score_updated', scores)
    const timer = window.setInterval(() => {
      setNow(new Date())
      void fetch('/api/health').catch(() => {})
    }, 30_000)
    return () => {
      window.clearInterval(timer)
      feed.removeEventListener('open', refresh)
      feed.removeEventListener('reminder', reminder)
      feed.removeEventListener('score_updated', scores)
      feed.close()
    }
  }, [intro])

  useEffect(() => {
    if (!activeReminder) return
    let disposed = false
    let utterance: SpeechSynthesisUtterance | undefined
    const audio = activeReminder.reminder_audio_url ? new Audio(activeReminder.reminder_audio_url) : undefined
    const start = () => speaking(true)
    const stop = () => speaking(false)
    function speak() {
      if (disposed || utterance || !('speechSynthesis' in window) || !activeReminder) return
      utterance = new SpeechSynthesisUtterance(activeReminder.text)
      utterance.onstart = start
      utterance.onend = stop
      utterance.onerror = stop
      window.speechSynthesis.speak(utterance)
    }
    if (audio) {
      audio.addEventListener('playing', start)
      audio.addEventListener('pause', stop)
      audio.addEventListener('ended', stop)
      audio.addEventListener('error', speak)
      void audio.play().catch(speak)
    } else speak()
    return () => {
      disposed = true
      if (audio) {
        audio.removeEventListener('playing', start)
        audio.removeEventListener('pause', stop)
        audio.removeEventListener('ended', stop)
        audio.removeEventListener('error', speak)
        audio.pause()
      }
      if (utterance) {
        utterance.onstart = utterance.onend = utterance.onerror = null
        window.speechSynthesis.cancel()
      }
      stop()
    }
  }, [activeReminder])

  // Each recall line is spoken as well as shown (design rule 9); cleanup stops speech when the screen changes.
  const recallLine = !recalling || activeReminder ? ''
    : shownReply ? `${shownReply.title} ${shownReply.text}` : recallKind === 'visit' ? 'Who visited today?' : 'Who called you today?'
  useEffect(() => {
    if (!recallLine || !('speechSynthesis' in window)) return
    const utterance = new SpeechSynthesisUtterance(recallLine)
    const stop = () => speaking(false)
    utterance.onstart = () => speaking(true)
    utterance.onend = utterance.onerror = stop
    window.speechSynthesis.speak(utterance)
    return () => {
      utterance.onstart = utterance.onend = utterance.onerror = null
      window.speechSynthesis.cancel()
      stop()
    }
  }, [recallLine])

  async function act(action: () => Promise<void>) {
    if (busy) return
    setFeedback('')
    setBusy(true)
    try { await action() } catch { setFeedback('That didn’t go through. Try again.') }
    finally { setBusy(false) }
  }

  function navigate(next: typeof tab) {
    void act(async () => {
      if (next === 'Calls today') setEntries((await notepad()).entries)
      if (next === 'My family') setPeople((await tree()).people)
      if (next === 'Today') { await refreshSchedule(); setEntries((await notepad()).entries) }
      setPerson(null)
      setCards([])
      setRecallDay(null)
      setTab(next)
    })
  }

  function openPerson(id: string) {
    void act(async () => {
      const profile = await personPage(id)
      setPerson(profile)
      if (profile.greeting_url) void new Audio(profile.greeting_url).play().catch(() => {})
    })
  }

  function answer(result: FaceResult) {
    if (!card || voiceBusy) return
    void act(async () => {
      await faceCardResult(card.person_id, result)
      setStage('reveal')
    })
  }

  function answerRecall(id: string | null) {
    void act(async () => {
      // caller = the tapped person's call today; undefined means they didn't call (or "I don't remember").
      const caller = entries.find((entry) => entry.person_id === id)
      const result: RecallResult = id === null ? 'dont_remember' : caller ? 'free' : 'miss'
      const date = new Date().toDateString()
      await recall(id, result)
      // Wording from docs/tablet.md "Recall moment"; a miss stays kind (design rule 7), never "wrong".
      const shown = caller ?? entries[0]
      const relation = people.find((p) => p.id === shown?.person_id)?.relation
      const topic = shown?.topic ? ` You talked about ${shown.topic}.` : ''
      const reply = !shown ? { title: 'That’s okay.', text: 'There were no calls today.' }
        : caller ? { title: 'Good job!!', text: `${caller.name} called at ${caller.time}.${topic}` }
        : { title: 'That’s okay.', text: `${shown.name} called you at ${shown.time}${relation ? `, ${relation}` : ''}.${topic}` }
      setLastRecall({ date, ...reply })
    })
  }

  function answerVisit(id: string | null) {
    void act(async () => {
      const visitor = visitors.find((entry) => entry.person_id === id)
      await recall(id, id === null ? 'dont_remember' : visitor ? 'free' : 'miss', 'visit')
      // Kind either way (design rule 7): after a miss, say who really came.
      const shown = visitor ?? visitors[0]
      setLastVisit({ date: new Date().toDateString(), ...(visitor
        ? { title: 'Yes!', text: `${visitor.name} was with you at ${visitor.time}.` }
        : { title: 'That’s okay.', text: `${shown.name} visited you today${shown.relation ? `, ${shown.relation}` : ''}.` }) })
    })
  }
  // Today's visitors (at most 2) plus people who didn't visit, 3 photos in all; Grandpa himself is never a choice.
  const visited = (id: string) => visitors.some((entry) => entry.person_id === id)
  const visitChoices = [...people.filter((p) => p.id !== 'grandpa' && visited(p.id)).slice(0, 2),
    ...people.filter((p) => p.id !== 'grandpa' && !visited(p.id))].slice(0, 3)

  if (intro) return (
    <main className="grid h-dvh place-items-center overflow-hidden bg-penny-beige font-tablet text-penny-ink">
      <div className="penny-intro flex flex-col items-center gap-3 text-center">
        <PennyBird mood="wave" talking={greetingPlaying} className="w-[min(52vw,38dvh,300px)]" />
        <p className="font-hand text-4xl font-bold sm:text-6xl">Hi, Grandpa!</p>
      </div>
    </main>
  )

  return (
    <main className="penny-tablet flex h-dvh select-none flex-col overflow-hidden bg-penny-beige font-tablet text-[28px] text-penny-ink">
      <IncomingCall />
      <header className="flex items-center justify-between gap-4 px-4 pb-2 pt-4 sm:px-10 sm:pt-6">
        {/* Welcome screen: date and weather; every other screen: the time only (asked for on demo day). */}
        <div>{!activeReminder && !card && !person && !recalling && tab === 'Today' ? <>
          <div className="text-2xl font-bold sm:text-4xl">{now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</div>
          {weather && <div className="text-xl text-stone-700 sm:text-3xl">{condition(weather.code)} · High {weather.high}° · {dressTip(weather.high)}</div>}
        </> : <div className="text-2xl font-bold sm:text-4xl">{now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</div>}</div>
        <button className="rounded-2xl border-4 border-penny-ink/70 bg-penny-pink px-4 py-3 text-xl font-bold shadow-md active:scale-95 sm:px-8 sm:py-5 sm:text-3xl" disabled={busy} onClick={() => void act(async () => {
          setToken('tablet')
          await alertHelp()
          setFeedback(import.meta.env.VITE_USE_MOCK === 'true' ? 'Demo help request.' : 'Help requested.')
        })}>I need help</button>
      </header>

      <section className="relative min-h-0 flex-1 overflow-hidden px-4 py-4 sm:px-10">
        {error && <p role="alert" className="rounded-2xl bg-penny-blush p-3 text-penny-rose">Today’s schedule couldn’t load.</p>}
        {feedback && <p role="status" className="rounded-2xl bg-penny-blush p-3">{feedback}</p>}
        <div key={activeReminder ? activeReminder.schedule_item_id : card ? card.person_id : person ? person.id : recalling ? 'recall-' + recallKind : tab} className="penny-enter h-full">
        {activeReminder ? <div className="flex h-full flex-col items-center justify-center gap-5 text-center">
          <PennyBird mood="talk" className="w-36 sm:w-48" />
          <h1 className="max-w-4xl text-4xl font-bold sm:text-6xl">{activeReminder.text}</h1>
          <p className="text-stone-700 sm:text-4xl">{activeReminder.label}</p>
          {activeReminder.reminder_audio_url && <p className="text-stone-600">A message from Lena</p>}
          <button className={help + ' px-12 text-4xl sm:px-20 sm:py-8 sm:text-5xl'} disabled={busy} onClick={() => void act(async () => {
            if (activeReminder.type === 'med') {
              await markDone(activeReminder.schedule_item_id)
              await refreshSchedule()
            } else {
              setDismissed((ids) => [...ids, activeReminder.schedule_item_id])
            }
            setReminders((current) => current.slice(1))
          })}>Done</button>
        </div> : card ? <div className="flex h-full flex-col items-center justify-center gap-6 sm:flex-row sm:gap-14">
          <div className="rounded-full border-8 border-[#d6c9ae] bg-penny-cream p-3"><Avatar person={{ ...card, id: card.person_id }} size={220} hideName={stage !== 'reveal'} /></div>
          <div className="space-y-5">
          <h1 className="text-5xl font-bold">{stage === 'ask' ? 'Who is this?' : stage === 'free' ? 'Say their name out loud.' : stage === 'cued' ? (HINTS[card.person_id] ?? (card.relation ? `This is ${card.relation}.` : 'Take your time.')) : `${card.name}, ${card.relation ?? 'your friend'}`}</h1>
          {stage === 'ask' && <VoiceClue key={card.person_id} personId={card.person_id} />}
          {stage === 'ask' ? <div className="flex flex-wrap justify-center gap-4">
            <button className={button} onClick={() => setStage('free')}>I know</button>
            <button className={button} onClick={() => setStage('cued')}>Give me a hint</button>
            <button className={button} disabled={busy} onClick={() => answer('miss')}>Show me</button>
          </div> : stage === 'reveal' ? <>
            <p>{card.memory_line}</p>
            <button className={primary} onClick={() => { setCards(cards.slice(1)); setStage('ask'); if (cards.length === 1) setFinishedPictures(true) }}>{cards.length > 1 ? 'Next picture' : 'Back to Today'}</button>
          </> : <div className="flex flex-wrap justify-center gap-4">
            {/* Tier 2 item 1: say the name; a match is saved as free on the server. The buttons stay as fallback. */}
            {stage === 'free' && <Recorder label="Say it" seconds={5} disabled={busy} onBusyChange={setVoiceBusy} onDone={async (audio, signal) => {
              const { matched } = await faceCardVoice(audio, card.person_id)
              if (!signal.aborted && matched) setStage('reveal')
              if (!matched) return 'Try saying the name again or tap a button below.'
            }} />}
            <button className={primary} disabled={busy || voiceBusy} onClick={() => answer(stage)}>I got it</button>
            <button className={button} disabled={busy || voiceBusy} onClick={() => answer('miss')}>Show me</button>
          </div>}
          </div>
        </div> : person ? <div className="flex h-full flex-col items-center justify-center gap-6 sm:flex-row sm:gap-14">
          <div className="rounded-full border-8 border-[#d6c9ae] bg-penny-cream p-3"><Avatar person={person} size={220} /></div>
          <div className="space-y-4">
          <h1 className="text-5xl font-bold">{person.name === 'Grandpa' ? 'You' : person.name}</h1>
          <p>{person.relation}</p>
          {person.last_called_day && <p>Last called {person.last_called_day}</p>}
          {person.id !== 'grandpa' && <button className={primary} disabled={busy} onClick={() => void act(async () => {
            if (import.meta.env.VITE_USE_MOCK === 'true' || !await register('grandpa')) {
              setFeedback('Live calling is unavailable.')
              return
            }
            window.dispatchEvent(new CustomEvent('tablet:outgoing', { detail: person }))
            try { await call(person.id) }
            catch (error) { window.dispatchEvent(new Event('penny-call:ended')); throw error }
          })}>Call {person.name}</button>}
          {person.topics.length > 0 && <p>Things you talk about · {person.topics.join(', ')}</p>}
          <button className={button} onClick={() => setPerson(null)}>{tab === 'My family' ? 'Back to family' : 'Back to calls'}</button>
          </div>
        </div> : recalling ? <div className="flex h-full flex-col items-center justify-center gap-8 text-center">
          <h1 className="text-5xl font-bold">{recallKind === 'visit' ? 'Who visited today?' : 'Who called you today?'}</h1>
          {shownReply ? <>
            <p className="text-5xl font-bold text-penny-olive">{shownReply.title}</p>
            <p>{shownReply.text}</p>
            {recallKind === 'call' && visitors.length > 0
              ? <button className={primary} onClick={() => setRecallKind('visit')}>Next</button>
              : <button className={primary} onClick={() => navigate('Today')}>Back to Today</button>}
          </> : recallKind === 'visit' ? <div className="flex flex-wrap justify-center gap-4">
            {visitChoices.map((p) => <button className={button + ' flex flex-col items-center gap-3'} key={p.id} onClick={() => answerVisit(p.id)}><Avatar person={p} />{p.name}</button>)}
            <button className={button} onClick={() => answerVisit(null)}>I don’t remember</button>
          </div> : <div className="flex flex-wrap justify-center gap-4">
            {people.filter((p) => p.parent_id && p.id !== 'lena')
              .sort((a, b) => Number(entries.some((e) => e.person_id === b.id)) - Number(entries.some((e) => e.person_id === a.id)))
              .slice(0, 3).map((p) => <button className={button + ' flex flex-col items-center gap-3'} key={p.id} onClick={() => answerRecall(p.id)}><Avatar person={p} />{p.name}</button>)}
            <button className={button} onClick={() => answerRecall(null)}>I don’t remember</button>
          </div>}
        </div> : tab === 'My family' ? <div className="family-garden">
          <h1 className="font-hand text-4xl font-bold">My family tree</h1>
          <div className="family-tree">
          <div className="tree-canopy">
            {people.filter(p => p.parent_id === 'grandpa').map(parent => <div className="tree-branch" key={parent.id}>
              <div className="tree-leaves">{people.filter(p => p.parent_id === parent.id).map(p => <button key={p.id} onClick={() => openPerson(p.id)}><Avatar person={p} size={64} /><span>{p.name}</span></button>)}</div>
              <button onClick={() => openPerson(parent.id)}><Avatar person={parent} size={72} /><span>{parent.name}</span></button>
            </div>)}
          </div>
          <div className="tree-roots">{people.filter(p => !p.parent_id).map(p => <button key={p.id} onClick={() => openPerson(p.id)}><Avatar person={p} size={64} /><span>{p.id === 'grandpa' ? 'You' : p.name + ' · ' + p.relation}</span></button>)}</div>
          </div>
        </div> : tab === 'Calls today' ? <div className="notepad flex h-full overflow-hidden rounded-2xl border border-stone-200 shadow-[0_2px_12px_rgba(0,0,0,0.08)]">
          <div className="notepad-margin ml-6 w-6 shrink-0 sm:ml-16 sm:w-16" aria-hidden="true" />
          <div className="flex-1 pr-4 pt-6 sm:pr-10">
            <h1 className="mb-4 font-hand text-5xl text-penny-olive sm:text-6xl">Calls today</h1>
            {entries.length === 0 ? <p className="mt-10 font-hand text-5xl text-stone-700">No calls yet today.</p> : <ul className="space-y-6">{entries.slice(0, 4).map((entry) => <li key={entry.person_id + entry.time}>
              <button className="flex w-full items-center gap-6 text-left" onClick={() => openPerson(entry.person_id)}>
                <Avatar person={{ ...entry, id: entry.person_id }} size={64} />
                <span className="font-hand text-4xl leading-tight text-[#2f3a2d] sm:text-5xl">{entry.name} called at {entry.time}{entry.topic && <span className="block text-3xl text-stone-700 sm:text-4xl">You talked about {entry.topic}.</span>}</span>
              </button></li>)}</ul>}
          </div>
        </div> : <div className="tablet-home">
          <div className="tablet-welcome gap-2"><h1 className="font-hand text-4xl font-bold sm:text-5xl">Welcome, Grandpa</h1>
            {greetingNeedsTap ? <button className="min-h-12 rounded-xl bg-penny-cream px-3 text-base font-bold focus-visible:outline-2 sm:text-xl" onClick={playGreeting}>Hear Penny say hi</button>
              : <PennyBird mood="wave" talking={greetingPlaying} className="w-14 sm:w-20" />}
          </div>
          <section className="day-sheet"><h2 className="text-2xl font-bold">Your day</h2>
          <ul className="grid min-h-0 flex-1 grid-rows-9 gap-1.5">{data?.items.map((i) => {
            const done = data.done_item_ids.includes(i.id) || dismissed.includes(i.id)
            const current = data.current_item_id === i.id
            const past = data.items.findIndex((item) => item.id === data.current_item_id) > data.items.indexOf(i)
            return <li className={'flex items-center gap-3 rounded-xl px-3 sm:gap-6 sm:px-6 ' + (current ? 'border-4 border-penny-olive bg-penny-cream' : past ? 'opacity-55' : '')} key={i.id}>
              <time className="w-24 shrink-0 text-lg tabular-nums sm:w-36 sm:text-2xl">{displayTime(i.time)}</time>
              <span className="flex-1 text-xl sm:text-3xl">{i.label}</span>
              {done && <span className="text-lg font-bold text-penny-olive sm:text-2xl">✓ Done</span>}
              {i.type === 'facecards' && <button className="rounded-xl bg-penny-olive px-4 py-1 text-xl font-bold text-white sm:px-6 sm:py-2 sm:text-2xl" disabled={busy || finishedPictures} onClick={() => void act(openPictures)}>{finishedPictures ? 'Done' : 'Start'}</button>}
              {i.type === 'recall' && <button className="rounded-xl bg-penny-olive px-4 py-1 text-xl font-bold text-white sm:px-6 sm:py-2 sm:text-2xl" disabled={busy || recallReply !== null} onClick={() => void act(openRecall)}>{recallReply ? 'Done' : 'Start'}</button>}
            </li>
          })}</ul></section>
          <aside className="home-keepsakes">
            <button className="notepad home-note" onClick={() => navigate('Calls today')}>
              <strong className="block font-hand text-4xl">Who called today?</strong>
              <span>{entries[0] ? entries[0].name + ' called at ' + entries[0].time : 'No calls yet today.'}</span>
            </button>
            <div className="home-shortcuts">
              <button onClick={() => navigate('My family')}><PennyBird mood="idle" className="w-16 sm:w-24" /><strong>Call family</strong></button>
              <button disabled={busy || finishedPictures} onClick={() => void act(openPictures)}><Avatar person={{ id: 'theo', name: 'Theo' }} size={64} hideName /><strong>{finishedPictures ? 'Pictures done' : 'Guess who?'}</strong></button>
              <button onClick={() => window.speechSynthesis.speak(new SpeechSynthesisUtterance("It's lunch time!"))}><strong>Lunch time</strong></button>
            </div>
          </aside>
        </div>}
        </div>
      </section>

      {!activeReminder && <nav aria-label="Tablet sections" className="flex gap-2 px-4 pb-4 pt-2 sm:gap-5 sm:px-10 sm:pb-6">
        {(['Today', 'My family'] as const).map((name) => {
          const active = (tab === 'My family' ? 'My family' : 'Today') === name
          return <button className={'flex-1 rounded-2xl border-4 py-3 text-xl font-bold sm:py-6 sm:text-3xl ' + (active ? 'border-penny-olive bg-penny-olive text-white' : 'border-[#d6c9ae] bg-penny-cream')} key={name} disabled={busy} aria-pressed={active} onClick={() => navigate(name)}>{name}</button>
        })}
      </nav>}
    </main>
  )
}
