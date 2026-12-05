// Call module (docs/contracts.md §2). Coder A wires it to the Twilio Voice SDK at 9:45
// (docs/ref/twilio-voice-js.md). The tablet, family page and caretaker view all use these five functions.
// Emits window events: 'penny-call:accepted' and 'penny-call:ended' (PROPOSED — confirm at 9:45).
import { Device } from '@twilio/voice-sdk'

let device = null  // the Twilio Device; null until register() works
let active = null  // the call that is ringing or connected
let dialing = false  // true while device.connect() is still setting up an outgoing call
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
  c.on('volume', (_input, output) => {
    if (active === c) window.dispatchEvent(new CustomEvent('penny-call:voice', { detail: output > 0.05 }))
  })
  c.on('accept', () => emit('accepted'))
  // disconnect = the other side hung up; cancel = the caller gave up before we answered.
  const end = () => { if (active === c) { active = null; emit('ended') } }
  c.on('disconnect', end)
  c.on('cancel', end)
  // Wi-Fi blip while ringing: the SDK silently drops a pending call (device.ts 'transportClose'),
  // with no cancel/disconnect event. A connected call reconnects on its own, so leave that one alone.
  c.on('transportClose', () => { if (c.status() === 'pending') end() })
}

// Register this browser as a seed ID ('grandpa', 'theo', 'lena', ...).
// Resolves false when the backend has no Twilio keys (503), so the screen can fall back to a simulated call.
let registering = null  // shared promise, so two screens calling register() at once make one Device
export function register(identity) {
  // A failure or a 503 (false) clears the cache, so a later register() asks the server again.
  registering ??= setUp(identity).then(
    (ok) => { if (!ok) registering = null; return ok },
    (e) => { registering = null; throw e })
  return registering
}

async function setUp(identity) {
  const token = await fetchToken(identity)
  if (!token) return false
  device = new Device(token, { closeProtection: true, codecPreferences: ['opus', 'pcmu'] })
  device.on('error', (e) => console.warn('penny-call: Twilio device error', e.code, e.message))
  // Tokens last an hour (server ttl); swap in a fresh one before the tablet goes deaf.
  // The SDK warns only once, so keep retrying (5 s, 10 s, ... up to 1 min) through a network outage.
  const refresh = (delay) => fetchToken(identity)
    .then(async (t) => {
      if (!t) throw new Error('no Twilio keys on the server')
      device.updateToken(t)
      // If the old token already ran out, the device dropped its registration: listen again.
      if (device.state === 'unregistered') await device.register()
    })
    .catch((e) => {
      console.warn(`penny-call: token refresh failed, retrying in ${delay / 1000} s`, e)
      window.setTimeout(() => refresh(Math.min(delay * 2, 60_000)), delay)
    })
  device.on('tokenWillExpire', () => refresh(5000))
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
  dialing = true
  try {
    const c = await device.connect({ params: { To: identity } })
    if (!dialing) return c.disconnect()  // Hang up was tapped while Twilio was still connecting
    track(c)
  } finally {
    dialing = false
  }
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
  if (!c) {
    // Still connecting: call() sees dialing === false and drops the call as soon as it exists.
    if (dialing) { dialing = false; emit('ended') }
    return
  }
  if (c.status() === 'pending') c.reject()
  else c.disconnect()
  emit('ended')
}

export function setCallMuted(muted) {
  active?.mute(muted)
}
