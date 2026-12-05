# Twilio Voice JavaScript SDK (browser calls)

Package: `@twilio/voice-sdk` 2.x (Context7 `/twilio/twilio-voice.js`, 2.19; the Friday prototype ran ^2.19.1).

## Create, refresh, register (tablet listens as `grandpa`)
```js
import { Device } from '@twilio/voice-sdk'

const fetchToken = () => fetch('/api/twilio/token').then((r) => r.json()).then((j) => j.token)

const device = new Device(await fetchToken(), { closeProtection: true, codecPreferences: ['opus', 'pcmu'] })
device.on('error', (e) => console.warn('Twilio device error', e.code, e.message))
// Tokens expire (ttl set on the server); swap in a fresh one before that happens.
device.on('tokenWillExpire', async () => device.updateToken(await fetchToken()))

// Incoming: only fires after register().
device.on('incoming', (call) => {
  call.on('disconnect', () => {/* call_ended */})
  call.accept()          // the tablet answers automatically after the 5-second primer
})
await device.register()
```

## Outgoing call (family phone → tablet)
```js
const call = await device.connect({ params: { To: 'grandpa' } })  // params go to the TwiML App voice URL
call.on('accept', () => {/* in-call screen */})
call.on('disconnect', () => {/* show recap recorder */})
call.disconnect()       // hang up; device.disconnectAll() ends every call
```

## Calls the contract module wraps
| penny-call.js | SDK |
| --- | --- |
| `register(identity)` | `new Device(token)` with a token for that identity, then `device.register()` |
| `call(identity)` | `device.connect({ params: { To: identity } })` |
| `onIncoming(handler)` | `device.on('incoming', handler)` |
| `answer()` | `call.accept()` |
| `hangUp()` | `call.disconnect()` |

## Gotchas
- **Microphone on iPhone Safari:** the first `connect()` or `accept()` must come from a user tap, and the page must be HTTPS (Render is; plain `http://` on a LAN IP is not). If the mic prompt never appears, check Settings → Safari → Microphone. Test this Saturday morning on a real iPhone.
- **One call at a time:** `connect()` rejects with `InvalidStateError: A Call is already active` while a call is up. Disconnect first.
- **Audio needs a tap:** browsers block sound until the user interacts, so the tablet's "Start Penny" tap must happen before the first incoming call can ring audibly.
- `incoming` never fires without `register()`, and the identity in the token must match the `<Client>` name the server dials (`grandpa`).

Source: Context7 /twilio/twilio-voice.js; prototype ~/penny/frontend/src/twilio.js
