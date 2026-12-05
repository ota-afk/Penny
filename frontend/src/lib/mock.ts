// Mock answers built from backend/app/data/seed.json, so the mock and the backend tell the same story.
// Numbers come from seed.demo_state (the plan's table); nothing here is invented.
import seed from '../../../backend/app/data/seed.json'
import type { CircleRow, Contact, FaceCard, History, Me, Med, NotepadEntry, Nudge, PersonPage, ScheduleItem, ScoreRow, TreePerson, VisitEntry } from './api'

type When = { days_ago?: number; today_at?: string } | null
type SeedPerson = (typeof seed.people)[number] & { memory_line?: string; pin?: string; greeting_url?: string | null; color?: string }

const people = seed.people as SeedPerson[]
type Row = { half_life: number; strength: number; priority: number; label: string }
// demo_state minus its "_about" note: theo, maya, sam.
const state = Object.fromEntries(Object.entries(seed.demo_state).filter(([k]) => !k.startsWith('_'))) as Record<string, Row>
const others = people.filter((p) => p.role !== 'patient')
// Days since this person's latest call or visit in the two weeks of history; today_at = 0; none = 365.
const lastCallDays = (id: string) =>
  Math.min(365, ...seed.history.calls.filter((c) => c.person_id === id).map((c) => (c.at as When)?.days_ago ?? 0))
const find = (id: string) => {
  const p = people.find((x) => x.id === id)
  if (!p) throw new Error(`mock: no person ${id} in seed.json`)
  return p
}
// Lena and Rosa aren't in the plan's table; they see Grandpa daily, so the mock calls them well known.
const labelOf = (id: string) => state[id]?.label ?? 'Knows you well'

export const me = (id: string, pin: string): Me => {
  const person = find(id)
  if (!person.pin || person.pin !== pin) throw new Error('That PIN doesn’t match this link.')
  return { id, role: person.role, name: person.name }
}

export const nudge = (): Nudge => ({ window: "Call between 3 and 4 pm, he's free and alert then", brief: seed.next_brief.text })

export const circle = (): CircleRow[] =>
  others.map((p) => ({
    id: p.id, name: p.name, photo_url: null, relation: p.relation, status_label: labelOf(p.id),
    last_call_days: lastCallDays(p.id), called_this_week: lastCallDays(p.id) < 7,
  }))

export const schedule = (): ScheduleItem[] => seed.schedule.map((s, id) => ({ id, ...s }))

export const notepad = (): NotepadEntry[] =>
  // Today's calls, newest first; visits aren't calls. Only Sam's 10:15 call in the seed.
  seed.history.calls
    .filter((c) => (c.at as When)?.today_at && c.channel !== 'visit')
    .map((c) => ({ person_id: c.person_id, name: find(c.person_id).name, photo_url: null, time: '10:15 am', topic: c.topic ?? null }))

// Today's visits, newest first: Lena's 8:00 visit in the seed.
export const visits = (): VisitEntry[] =>
  seed.history.calls
    .filter((c) => (c.at as When)?.today_at && c.channel === 'visit')
    .map((c) => {
      const [hour, minute] = (c.at as When)!.today_at!.split(':').map(Number)
      return { person_id: c.person_id, name: find(c.person_id).name, photo_url: null, relation: find(c.person_id).relation,
        time: `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}` }
    }).reverse()

export const tree = (): TreePerson[] =>
  people.map((p) => ({ id: p.id, name: p.name, relation: p.relation, photo_url: null, parent_id: p.parent_id }))

export const person = (id: string): PersonPage => ({
  id, name: find(id).name, relation: find(id).relation, photo_url: null, greeting_url: find(id).greeting_url ?? null,
  topics: seed.history.calls.filter((c) => c.person_id === id && c.topic).map((c) => c.topic!).reverse(), last_called_day: null,
})

// Weakest two first, ending on the strongest; with the seed's numbers the backend picks Theo, Maya, then Lena.
export const faceCards = (): FaceCard[] =>
  ['theo', 'maya', 'lena'].map((id) => ({ person_id: id, name: find(id).name, relation: find(id).relation, photo_url: null, memory_line: find(id).memory_line ?? null }))

export const scores = (): ScoreRow[] =>
  Object.entries(state)
    .map(([id, { half_life, strength, priority, label }]) => ({ id, name: find(id).name, role: find(id).role, half_life, strength, priority, label, days_since_call: lastCallDays(id) }))
    .sort((a, b) => b.priority - a.priority)

// GET /api/caretaker/history right after demo reset at 3 pm, oldest day first. Copied, not computed: the
// formulas live only in penny_score.py. Regenerate with store.history(14, now) if seed.json's history changes.
const HISTORY: Record<string, (number | null)[]> = {
  Sam: [0.386, 0.771, 0.386, 0.771, 0.878, 0.878, 0.621, 0.878, 0.937, 0.937, 0.788, 0.937, 0.968, 0.983],
  Maya: [null, 0.688, 0.254, 0.094, 0.829, 0.504, 0.306, 0.186, 0.856, 0.565, 0.373, 0.878, 0.621, 0.5],
  Theo: [0.907, 0.907, 0.699, 0.952, 0.836, 0.734, 0.907, 0.699, 0.539, 0.416, 0.823, 0.489, 0.291, 0.21],
}
export const history = (days: number): History => {
  const n = Math.min(days, 14)
  const family = people.filter((p) => p.role === 'family')
  return {
    people: family.map((p) => ({ name: p.name, color: p.color ?? null })),
    points: Array.from({ length: n }, (_, i) => ({
      date: new Date(Date.now() - (n - 1 - i) * 86_400_000).toLocaleDateString('en-CA'),  // en-CA = YYYY-MM-DD
      ...Object.fromEntries(family.map((p) => [p.name, HISTORY[p.name][14 - n + i]])),
    })),
  }
}

export const meds = (): Med[] => seed.meds.map(({ id, short_name, dose_text, times, active }) => ({ id, short_name, dose_text, times, active }))

export const contacts = (): Contact[] => others.map((p) => ({ id: p.id, name: p.name, relation: p.relation, role: p.role }))
