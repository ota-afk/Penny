// Call module (docs/contracts.md §2). Coder A wires it to the Twilio Voice SDK at 9:45
// (docs/ref/twilio-voice-js.md). The tablet, family page and caretaker view all use these five functions.
// Emits window events: 'penny-call:accepted' and 'penny-call:ended' (PROPOSED — confirm at 9:45).

// TODO 9:45: let device = null  (the Twilio Device; null until register() works)
let active = null  // the call that is ringing or connected

// Register this browser as a seed ID ('grandpa', 'theo', 'lena', ...).
// Resolves false when the backend has no Twilio keys (503), so the screen can fall back to a simulated call.
export async function register(identity) {
  // TODO 9:45: fetch /api/twilio/token, new Device(token), on('tokenWillExpire'), device.register()
  void identity
  return false
}

// Ring another seed ID, e.g. call('grandpa') from the family page or the caretaker's Check in.
export async function call(identity) {
  // TODO 9:45: active = await device.connect({ params: { To: identity } }); wire accept/disconnect events
  void identity
  throw new Error('penny-call: call() not wired to Twilio yet')
}

// Tablet: handler({ identity }) runs when a call rings; identity comes from the call's From (client:theo -> theo).
// Returns a function that stops listening.
export function onIncoming(handler) {
  // TODO 9:45: device.on('incoming', (c) => { active = c; handler({ identity: c.parameters.From.replace('client:', '') }) })
  void handler
  return () => {}
}

// Accept the ringing call (the tablet does this after the 5-second primer).
export function answer() {
  // TODO 9:45: active.accept(); window.dispatchEvent(new Event('penny-call:accepted'))
  if (!active) throw new Error('penny-call: no ringing call to answer')
}

// End the active call.
export function hangUp() {
  // TODO 9:45: active?.disconnect(); window.dispatchEvent(new Event('penny-call:ended'))
  active = null
}

