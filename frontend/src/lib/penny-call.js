// Call module (docs/contracts.md §2). Coder A wires it to the Twilio Voice SDK at 9:45
// (docs/ref/twilio-voice-js.md). The tablet, family page and caretaker view all use these five functions.
// Emits window events: 'penny-call:accepted' and 'penny-call:ended' (PROPOSED — confirm at 9:45).
import { Device } from '@twilio/voice-sdk'

let device = null  // the Twilio Device; null until register() works
let active = null  // the call that is ringing or connected
const handlers = new Set()  // onIncoming() listeners; a Set so screens can subscribe before or after register()

// shortcut: link token = seed ID (PROPOSED in contracts §1) and the tablet's is 'tablet';
// switch to api.ts's token once every page calls setToken().
const linkToken = (identity) => (identity === 'grandpa' ? 'tablet' : identity)

// null = the backend has no Twilio keys (503), so screens fall back to a simulated call.
async function fetchToken(identity) {
  const r = await fetch('/api/twilio/token', { headers: { 'X-Penny-Token': linkToken(identity) } })
  if (r.status === 503) return null
  if (!r.ok) throw new Error(`penny-call: token failed: ${r.status} ${await r.text()}`)
  return (await r.json()).token
}

const emit = (name) => window.dispatchEvent(new Event(`penny-call:${name}`))

// Remember the call and turn its SDK events into our two window events.
function track(c) {
  active = c
  c.on('accept', () => emit('accepted'))
  // disconnect = the other side hung up; cancel = the caller gave up before we answered.
  const end = () => { if (active === c) { active = null; emit('ended') } }
  c.on('disconnect', end)
  c.on('cancel', end)
}

// Register this browser as a seed ID ('grandpa', 'theo', 'lena', ...).
// Resolves false when the backend has no Twilio keys (503), so the screen can fall back to a simulated call.
export async function register(identity) {
  if (device) return true
  const token = await fetchToken(identity)
  if (!token) return false
  device = new Device(token, { closeProtection: true, codecPreferences: ['opus', 'pcmu'] })
  device.on('error', (e) => console.warn('penny-call: Twilio device error', e.code, e.message))
  // Tokens last an hour (server ttl); swap in a fresh one before the tablet goes deaf.
  device.on('tokenWillExpire', () => fetchToken(identity)
    .then((t) => t && device.updateToken(t))
    .catch((e) => console.warn('penny-call: token refresh failed', e)))
  device.on('incoming', (c) => {
    if (active) return c.reject()  // one call at a time; the SDK can't hold two
    track(c)
    const caller = { identity: (c.parameters.From || '').replace('client:', '') }
    handlers.forEach((h) => h(caller))
  })
  await device.register()
  return true
}

// Ring another seed ID, e.g. call('grandpa') from the family page or the caretaker's Check in.
export async function call(identity) {
  if (!device) throw new Error('penny-call: call register() first')
  track(await device.connect({ params: { To: identity } }))
}

// Tablet: handler({ identity }) runs when a call rings; identity comes from the call's From (client:theo -> theo).
// Returns a function that stops listening.
export function onIncoming(handler) {
  handlers.add(handler)
  return () => handlers.delete(handler)
}

// Accept the ringing call (the tablet does this after the 5-second primer). 'accepted' fires from track().
export function answer() {
  if (!active) throw new Error('penny-call: no ringing call to answer')
  active.accept()
}

// End the active call: decline it if it's still ringing, hang up if it's connected.
export function hangUp() {
  const c = active
  active = null  // cleared first so track()'s end handler doesn't emit 'ended' twice
  if (!c) return
  if (c.status() === 'pending') c.reject()
  else c.disconnect()
  emit('ended')
}
