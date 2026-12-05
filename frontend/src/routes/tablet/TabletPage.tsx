import { useEffect, useEffectEvent, useState } from 'react'
import {
  alertHelp, setToken, notepad, personPage, tree,
  type FaceCard, type FaceResult, type NotepadEntry, type PersonPage, type ScheduleItem, type TreePerson,
} from '../../lib/api'
import { call, register } from '../../lib/penny-call.js'
import IncomingCall from './IncomingCall'
import PennyBird from './PennyBird'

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
type TabletSchedule = { items: ScheduleItem[]; current_item_id: number | null; done_item_ids: number[] }

async function tabletRequest<T>(path: string, body?: object): Promise<T> {
  const response = await fetch(path, {
    method: body ? 'POST' : 'GET',
    headers: { 'X-Penny-Token': 'tablet', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!response.ok) throw new Error('Tablet request failed')
  return response.json()
}

function speaking(active: boolean) {
  window.dispatchEvent(new CustomEvent('penny-speaking', { detail: active }))
}

function Portrait({ name, url, hideName = false }: { name: string; url: string | null; hideName?: boolean }) {
  return url
    ? <img className="mx-auto size-32 rounded-2xl object-cover" src={url} alt={hideName ? '' : name} />
    : <span aria-hidden="true" className="mx-auto grid size-24 place-items-center rounded-full bg-penny-cream text-4xl">{hideName ? '?' : name[0]}</span>
}

export default function TabletPage() {
  const [data, setData] = useState<TabletSchedule>()
  const [error, setError] = useState(false)
  const [started, setStarted] = useState(false)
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
  const [recalled, setRecalled] = useState(false)
  const [finishedPictures, setFinishedPictures] = useState(false)
  const [recalling, setRecalling] = useState(false)
  const card = cards[0]
  const [reminders, setReminders] = useState<Reminder[]>([])
  const activeReminder = reminders[0]

  async function refreshSchedule() {
    try {
      setData(await tabletRequest<TabletSchedule>('/api/tablet/today'))
      setError(false)
    } catch { setError(true) }
  }

  async function openPictures() {
    if (finishedPictures || cards.length) return
    setCards((await tabletRequest<{ cards: FaceCard[] }>('/api/facecards/next')).cards)
    setStage('ask')
    setPerson(null)
    setRecalling(false)
    setTab('Today')
  }

  async function openRecall() {
    const [calls, family] = await Promise.all([notepad(), tree()])
    setEntries(calls.entries)
    setPeople(family.people)
    setCards([])
    setPerson(null)
    setRecalling(true)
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
        if (recalling) setPeople((await tree()).people)
      } else if (tab === 'My family') {
        setPeople((await tree()).people)
      } else {
        await refreshSchedule()
      }
    } catch { setFeedback('Couldn’t refresh this screen.') }
  })

  useEffect(() => {
    if (!started) return
    setToken('tablet')
    const feed = new EventSource('/api/events?token=tablet')
    const refresh = () => { void onScoreUpdated() }
    const reminder = (event: MessageEvent<string>) => onReminder(event)
    feed.addEventListener('open', refresh)
    feed.addEventListener('reminder', reminder)
    feed.addEventListener('score_updated', refresh)
    const timer = window.setInterval(() => {
      setNow(new Date())
      void fetch('/api/health').catch(() => {})
    }, 30_000)
    return () => {
      window.clearInterval(timer)
      feed.removeEventListener('open', refresh)
      feed.removeEventListener('reminder', reminder)
      feed.removeEventListener('score_updated', refresh)
      feed.close()
    }
  }, [started])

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
      if (next === 'Today') await refreshSchedule()
      setPerson(null)
      setCards([])
      setRecalling(false)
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
    if (!card) return
    void act(async () => {
      await tabletRequest('/api/facecards/result', { person_id: card.person_id, result })
      setStage('reveal')
    })
  }

  function answerRecall(id: string | null) {
    void act(async () => {
      const result = id === null ? 'dont_remember' : entries.some((entry) => entry.person_id === id) ? 'free' : 'miss'
      await tabletRequest('/api/tablet/recall', { person_id: id, result })
      setRecalled(true)
      setFeedback(entries[0] ? `${entries[0].name} called at ${entries[0].time}.` : 'There were no calls today.')
    })
  }

  return (
    <main className="flex min-h-dvh flex-col px-5 pb-28 pt-5 font-tablet text-[28px]">
      {started && <IncomingCall />}
      <header className="flex flex-wrap items-center justify-between gap-4">
        <p>{now.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })} · {now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>
        <button className={help} disabled={busy} onClick={() => void act(async () => {
          await alertHelp()
          setFeedback(import.meta.env.VITE_USE_MOCK === 'true' ? 'Demo help request.' : 'Help requested.')
        })}>I need help</button>
      </header>

      <section className="mx-auto my-auto w-full max-w-5xl space-y-5 py-8 text-center">
        {error && <p role="alert" className="rounded-2xl bg-penny-blush p-3 text-penny-rose">Today’s schedule couldn’t load.</p>}
        {feedback && <p role="status" className="rounded-2xl bg-penny-blush p-3">{feedback}</p>}
        {!started ? <div className="mx-auto max-w-xl rounded-[2rem] border border-penny-mauve bg-penny-cream p-6 sm:p-8">
          <img className="mx-auto h-14 w-auto object-contain" src="/brand/logo.png" alt="Penny" />
          <PennyBird mood="wave" className="mx-auto w-40 sm:w-48" />
          <h1 className="mb-5 text-5xl font-bold">Hello, Grandpa</h1>
          <button className={primary} onClick={() => { setStarted(true); if ('speechSynthesis' in window) window.speechSynthesis.speak(new SpeechSynthesisUtterance('Hello, Grandpa.')) }}>Start Penny</button>
        </div>
        : activeReminder ? <>
          <PennyBird mood="talk" className="mx-auto w-36" />
          <h1 className="rounded-2xl bg-penny-cream p-5 text-5xl font-bold">{activeReminder.text}</h1>
          <p>{activeReminder.label}</p>
          {activeReminder.reminder_audio_url && <p>A message from Lena</p>}
          <button className={help} disabled={busy} onClick={() => void act(async () => {
            if (activeReminder.type === 'med') {
              await tabletRequest('/api/tablet/done', { schedule_item_id: activeReminder.schedule_item_id })
              await refreshSchedule()
            } else {
              setDismissed((ids) => [...ids, activeReminder.schedule_item_id])
            }
            setReminders((current) => current.slice(1))
          })}>Done</button>
        </> : card ? <>
          <Portrait name={card.name} url={card.photo_url} hideName={stage === 'ask'} />
          <h1 className="text-5xl font-bold">{stage === 'ask' ? 'Who is this?' : `${card.name}, ${card.relation ?? 'your friend'}`}</h1>
          {stage === 'ask' ? <div className="flex flex-wrap justify-center gap-4">
            <button className={button} onClick={() => setStage('free')}>I know</button>
            <button className={button} onClick={() => setStage('cued')}>Give me a hint</button>
            <button className={button} disabled={busy} onClick={() => answer('miss')}>Show me</button>
          </div> : stage === 'reveal' ? <>
            <p>{card.memory_line}</p>
            <button className={primary} onClick={() => { setCards(cards.slice(1)); setStage('ask'); if (cards.length === 1) setFinishedPictures(true) }}>{cards.length > 1 ? 'Next picture' : 'Back to Today'}</button>
          </> : <div className="flex justify-center gap-4">
            <button className={primary} disabled={busy} onClick={() => answer(stage)}>I got it</button>
            <button className={button} disabled={busy} onClick={() => answer('miss')}>Not quite</button>
          </div>}
        </> : person ? <>
          <Portrait name={person.name} url={person.photo_url} />
          <h1 className="text-5xl font-bold">{person.name === 'Grandpa' ? 'You' : person.name}</h1>
          <p>{person.relation}</p>
          {person.last_called_day && <p>Last called {person.last_called_day}</p>}
          {person.id !== 'grandpa' && <button className={primary} disabled={busy} onClick={() => void act(async () => {
            if (import.meta.env.VITE_USE_MOCK === 'true' || !await register('grandpa')) {
              setFeedback('Live calling is unavailable.')
              return
            }
            await call(person.id)
            setFeedback('Calling ' + person.name + '…')
          })}>Call {person.name}</button>}
          {person.topics.length > 0 && <p>Things you talk about · {person.topics.join(', ')}</p>}
          <button className={button} onClick={() => setPerson(null)}>{tab === 'My family' ? 'Back to family' : 'Back to calls'}</button>
        </> : recalling ? <>
          <h1 className="text-5xl font-bold">Who called you today?</h1>
          {!recalled && <div className="flex flex-wrap justify-center gap-4">
            {people.filter((p) => p.parent_id && p.id !== 'lena')
              .sort((a, b) => Number(entries.some((e) => e.person_id === b.id)) - Number(entries.some((e) => e.person_id === a.id)))
              .slice(0, 3).map((p) => <button className={button} key={p.id} onClick={() => answerRecall(p.id)}>{p.name}</button>)}
            <button className={button} onClick={() => answerRecall(null)}>I don’t remember</button>
          </div>}
        </> : tab === 'My family' ? <>
          <h1 className="text-5xl font-bold">My family</h1>
          <div className="flex flex-wrap justify-center gap-4">{people.map((p) => <button className={button} key={p.id} onClick={() => openPerson(p.id)}>
            <Portrait name={p.name} url={p.photo_url} />
            {p.parent_id === null && p.id === 'grandpa' ? 'You' : p.name}
          </button>)}</div>
        </> : tab === 'Calls today' ? <>
          <h1 className="text-5xl font-bold">Calls today</h1>
          {entries.length === 0 ? <p>No calls yet today.</p> : entries.slice(0, 4).map((entry) => <button className={button + ' block w-full'} key={entry.person_id + entry.time} onClick={() => openPerson(entry.person_id)}>
            {entry.name} called at {entry.time}{entry.topic && <span className="block">You talked about {entry.topic}.</span>}
          </button>)}
        </> : <>
          <h1 className="text-5xl font-bold">Today</h1>
          <ul className="grid gap-3 text-left sm:grid-cols-2">{data?.items.map((i) => {
            const done = data.done_item_ids.includes(i.id) || dismissed.includes(i.id)
            return <li className={'rounded-2xl p-4 ' + (data.current_item_id === i.id && !done ? 'bg-penny-butter' : 'bg-penny-cream')} key={i.id}>
              <time>{i.time}</time> · {i.label}
              {done && <span className="ml-2 inline-block rounded-xl bg-penny-sage px-2">✓ Done</span>}
            </li>
          })}</ul>
          <button className={primary} disabled={busy || finishedPictures} onClick={() => void act(openPictures)}>{finishedPictures ? 'Family pictures finished' : 'Family pictures'}</button>
        </>}
      </section>

      <nav aria-label="Tablet sections" className="fixed inset-x-0 bottom-0 grid grid-cols-3 gap-2 border-t border-penny-ink/25 bg-penny-beige p-3">
        {(['Today', 'Calls today', 'My family'] as const).map((name) => <button className={tab === name ? primary : button} key={name} disabled={!started || busy || !!activeReminder} aria-pressed={tab === name} onClick={() => navigate(name)}>{name}</button>)}
      </nav>
    </main>
  )
}
