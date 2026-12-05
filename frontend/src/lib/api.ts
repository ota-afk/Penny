// One typed function per endpoint in docs/contracts.md §1. Shared file: change it only with both coders.
// VITE_USE_MOCK=true → answers come from mock.ts, so screens work before the backend does.
// Twilio webhooks and the screener's flag tool are server-to-server, so they have no function here.
import * as mock from './mock'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export type FaceResult = 'free' | 'cued' | 'miss'
export type RecallResult = 'free' | 'miss' | 'dont_remember'
export interface Me { id: string; role: string; name: string }
// window null = no open nudge for this person, only the latest caller brief.
export interface Nudge { window: string | null; brief: string }
export interface CircleRow {
  id: string; name: string; photo_url: string | null; relation: string | null
  status_label: string; last_call_days: number; called_this_week: boolean
}
export interface ScheduleItem {
  id: number; time: string; end?: string; label: string; type: string
  med_id?: string; reminder_audio_url?: string | null
}
export interface VisitEntry { person_id: string; name: string; photo_url: string | null; relation: string | null; time: string }
export interface NotepadEntry { person_id: string; name: string; photo_url: string | null; time: string; topic: string | null }
export interface TreePerson { id: string; name: string; relation: string | null; photo_url: string | null; parent_id: string | null }
export interface PersonPage {
  id: string; name: string; relation: string | null; photo_url: string | null
  greeting_url: string | null; topics: string[]; last_called_day: string | null
}
export interface FaceCard { person_id: string; name: string; relation: string | null; photo_url: string | null; memory_line: string | null }
// Caretaker only: never show these numbers on the tablet or the family phone.
export interface ScoreRow {
  id: string; name: string; role: string; half_life: number; strength: number
  priority: number; days_since_call: number; label: string
}
// Caretaker only (Tier 2 item 2): strength 0–1 per family member per day, keyed by name; null = not seen yet that day.
export interface History { people: { name: string; color: string | null }[]; points: Record<string, string | number | null>[] }
export interface Med {
  id: string; short_name: string; dose_text: string; times: string[]; active: boolean
  refill_days?: number | null; pharmacy?: Pharmacy | null
}
export interface Contact { id: string; name: string; relation: string | null; role: string }
// rxcui null = from the local fallback list (RxNorm was down).
export interface DrugMatch { rxcui: string | null; name: string }
export interface Pharmacy { name: string; phone: string }
export interface NewMed {
  rxcui: string | null; rxnorm_name: string; short_name: string; dose_text: string; times: string[]
  photo_url?: string; reminder_audio_url?: string; start_date: string
  refill_days?: number; pharmacy?: Pharmacy
}
export type MedChange = Partial<Pick<NewMed, 'dose_text' | 'times' | 'photo_url' | 'reminder_audio_url' | 'refill_days' | 'pharmacy'>>

// The personal link token (PROPOSED: the seed ID), sent with every request.
let token = ''
export const setToken = (t: string) => { token = t }

async function call<T>(method: string, path: string, body: unknown, fake: () => T): Promise<T> {
  if (USE_MOCK) return fake()
  const form = body instanceof FormData
  const r = await fetch(path, {
    method,
    headers: { 'X-Penny-Token': token, ...(body && !form ? { 'Content-Type': 'application/json' } : {}) },
    body: form ? body : body ? JSON.stringify(body) : undefined,
  })
  if (!r.ok) throw new Error(`${method} ${path} failed: ${r.status} ${await r.text()}`)
  return (await r.json()) as T
}

const audioForm = (audio: Blob, extra: Record<string, string> = {}) => {
  const f = new FormData()
  f.append('audio', audio, 'audio.webm')
  for (const [k, v] of Object.entries(extra)) f.append(k, v)
  return f
}
const ok = { ok: true }

// Everyone
export const health = () => call('GET', '/api/health', null, () => ok)
export const demoReset = () => call('POST', '/api/demo/reset', null, () => ok)
export const checkPin = (t: string, pin: string) => call<Me>('POST', '/api/auth/pin', { token: t, pin }, () => mock.me(t, pin))
export const twilioToken = () => call<{ token: string; identity: string }>('GET', '/api/twilio/token', null, () => { throw new Error('No Twilio in mock mode') })

// Family phone (Coder A)
export const uploadGreeting = (audio: Blob) => call<{ greeting_url: string }>('POST', '/api/greeting', audioForm(audio), () => ({ greeting_url: '' }))
export const sendRecap = (recap: Blob | string, callId: string, submissionId = '') => {
  const form = typeof recap === 'string' ? new FormData() : audioForm(recap)
  if (typeof recap === 'string') form.append('text', recap)
  form.append('call_id', callId)
  form.append('submission_id', submissionId)
  return call<{ topic: string; next_brief: string }>('POST', '/api/recap', form, () => ({ topic: 'fishing', next_brief: 'Ask about fishing' }))
}
export const familyNudge = () => call<Nudge | null>('GET', '/api/family/nudge', null, mock.nudge)
export const familyCircle = () => call<{ people: CircleRow[]; me: CircleRow | null }>('GET', '/api/family/circle', null,
  () => { const people = mock.circle(); return { people, me: people.find((p) => p.id === token) ?? null } })
export const familyVisit = () => call('POST', '/api/family/visit', null, () => ok)

// Tablet (Coder B; incoming call and primer: Coder A)
export const alertHelp = () => call('POST', '/api/alerts/help', null, () => ok)
export const tabletToday = () => call<{ items: ScheduleItem[]; current_item_id: number | null; done_item_ids: number[] }>('GET', '/api/tablet/today', null,
  () => ({ items: mock.schedule(), current_item_id: null, done_item_ids: [] }))
export const markDone = (scheduleItemId: number) => call('POST', '/api/tablet/done', { schedule_item_id: scheduleItemId }, () => ok)
export const notepad = () => call<{ entries: NotepadEntry[] }>('GET', '/api/tablet/notepad', null, () => ({ entries: mock.notepad() }))
export const visits = () => call<{ entries: VisitEntry[] }>('GET', '/api/tablet/visits', null, () => ({ entries: mock.visits() }))
// kind (Tier 2 item 4): which evening question Grandpa answered; the backend defaults to 'call'.
export const recall = (personId: string | null, result: RecallResult, kind: 'call' | 'visit' = 'call') => call('POST', '/api/tablet/recall', { person_id: personId, result, kind }, () => ok)
export const tree = () => call<{ people: TreePerson[] }>('GET', '/api/tablet/tree', null, () => ({ people: mock.tree() }))
export const personPage = (id: string) => call<PersonPage>('GET', `/api/tablet/person/${id}`, null, () => mock.person(id))
export const faceCardsNext = () => call<{ cards: FaceCard[] }>('GET', '/api/facecards/next', null, () => ({ cards: mock.faceCards() }))
export const faceCardResult = (personId: string, result: FaceResult) => call('POST', '/api/facecards/result', { person_id: personId, result }, () => ok)
export const faceCardVoice = (audio: Blob, personId: string) => call<{ matched: boolean }>('POST', '/api/facecards/voice', audioForm(audio, { person_id: personId }), () => ({ matched: false }))

// Caretaker (Coder B; meds in full: Coder A)
// reason: why nobody was nudged (caretaker only), e.g. "Theo is skipped until Wed 4:01 PM after two ignored nudges."
export const runNudges = () => call<{ nudged: string | null; reason?: string }>('POST', '/api/nudges/run', null, () => ({ nudged: 'theo' }))
// preview (demo only, Tier 2 item 7): include the handoff the next shift change will show, built now.
export const caretakerToday = (preview = false) => call<{ scores: ScoreRow[] }>('GET', '/api/caretaker/today' + (preview ? '?preview=true' : ''), null, () => ({ scores: mock.scores() }))
export const saveHandoff = (text: string) => call('POST', '/api/caretaker/handoff', { text }, () => ok)
export const history = (days = 14) => call<History>('GET', `/api/caretaker/history?days=${days}`, null, () => mock.history(days))
export const schedule = () => call<{ items: ScheduleItem[] }>('GET', '/api/schedule', null, () => ({ items: mock.schedule() }))
export const addScheduleItem = (item: Omit<ScheduleItem, 'id'>) => call('POST', '/api/schedule', item, () => ok)
export const removeScheduleItem = (id: number) => call('DELETE', `/api/schedule/${id}`, null, () => ok)
export const contacts = () => call<{ people: Contact[] }>('GET', '/api/contacts', null, () => ({ people: mock.contacts() }))
export const meds = () => call<Med[]>('GET', '/api/meds', null, mock.meds)
export const searchMeds = (q: string) => call<DrugMatch[]>('GET', `/api/meds/search?q=${encodeURIComponent(q)}`, null, () => [])
export const addMed = (m: NewMed) => call<Med>('POST', '/api/meds', m, () => { throw new Error('Tier 2: not in the mock') })
export const editMed = (id: string, patch: MedChange) => call<Med>('PATCH', `/api/meds/${id}`, patch, () => { throw new Error('Tier 2: not in the mock') })
export const stopMed = (id: string) => call<Med>('POST', `/api/meds/${id}/stop`, null, () => { throw new Error('Tier 2: not in the mock') })
