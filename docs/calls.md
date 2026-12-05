# Calls and voice (Coder A)

Coder A owns everything that touches a call or a voice, plus the family page. First goal: one real call from a phone browser to the tablet by 11:00.

## Stack
- Calls between the sides: Twilio Voice in the browser (paid upgrade, about $20).
- Grandpa's phone number: Twilio number with a PIN gate, for real live calls.
- Scam screener and recap transcription: ElevenLabs Agents and Speech-to-Text. Caller briefs: Claude API.
- Deploy: Render, one fixed URL every service points at. Don't use ngrok for the demo (its free plan shows judges a warning page).
- Why not the Twilio trial: only verified numbers can call or be called, a trial message asks callers to press a key first, some call instructions are blocked, and texts must use Twilio's templates.

## Endpoints (exact paths)
- `GET /api/twilio/token`: access token for the browser Device.
- `POST /twilio/voice`: TwiML App voice webhook.
- `POST /twilio/status`: logs the call and resets that person's clock (a call counts as exposure: last call and last exposure reset).
- Grandpa's number webhook and the PIN step: paths not in the PDFs, see docs/contracts.md (PROPOSED).

## Call module `penny-call.js`
`register(identity)`, `call(identity)`, `onIncoming(handler)`, `answer()`, `hangUp()`. The tablet, family page and caretaker view all use it. Identities are the seed IDs (`grandpa`, `lena`, `sam`, `maya`, `theo`, `rosa`). Milestone: phone browser calls `client:grandpa` and the tablet rings. Hand the module to Coder B for the tablet.

## PINs and scam calls
- Calls made through the app need no PIN, because the personal link already proves who's calling.
- Calls from a regular phone to Grandpa's number need the caller's own PIN, because caller ID can be faked.
- The caretaker sets and resets every PIN.
- PIN gate uses `<Gather>`; correct PIN connects to the tablet. No PIN means the ElevenLabs screener answers.

## Screener (ElevenLabs Agent)
- Always starts with: "You've reached Grandpa's line. This call is answered by an automated assistant."
- Talks to the caller, takes a message, never connects them.
- Alerts the caretaker when it hears a scam pattern (money, urgency, secrecy, gift cards).
- `flag` tool writes `screened_calls`. Flag categories (gap 5, if time): scam, care team, other.
- Seeded: one blocked gift card scam last week, and one care team message from the pharmacy.

## Care team calls (gap 5, if time)
- Main route: the doctor's office and pharmacy get the caretaker's number. Grandpa's line is only the fallback.
- The screener answers, hears "This is Dr. Patel's office," takes a message with a callback number, never connects them to Grandpa.
- The caretaker gets it as a care team message, kept separate from scam alerts. If the caller ID matches a saved care team number, the alert says so.
- The caretaker calls back on the office's known number, never the number the caller gave.
- A care worker who needs to talk with Grandpa himself (a home nurse) gets their own PIN, the same as family.

## Alerts to the caretaker
- Automated phone calls to the caretaker's phone: missed dose, scam, "I need help". Plus the dashboard.
- Missed-dose alerts come after 30 minutes. Texts aren't possible Saturday (US carrier registration takes days).
- "I need help": one tap on the tablet calls the caretaker's phone through Twilio and alerts the dashboard. Penny is not an emergency service; that goes in the pitch, not on Grandpa's screen.
- Tier 2 item 7 (Coder B, call-related): alerts and the help button reach whoever is on shift (Lena or Rosa).

## Check in call
The caretaker's "Check in" video call reuses the family calling code (the call module).

## Incoming call and primer on the tablet (Coder A may build this)
Primer for 5 seconds, then answer, using `penny-call.js`. Primer shows the caller's big photo, name and relation, topic line, and plays the caller's own greeting. Calls answer automatically. Tier 2 item 8: a royalty-free track plays briefly in the primer. Details: docs/tablet.md.

## Tier 2 for Coder A
1. Voice face cards: `POST /api/facecards/voice` transcribes the answer and matches the name or relation ("Theo," "my grandson") to count it as named with no hint. Reuses the recap transcription. Buttons stay as fallback.

## Time blocks (Coder A)
- 9:00–9:45 accounts: Twilio upgrade, number, API key, TwiML App, verify Lena's (the designer's) phone; ElevenLabs and Anthropic keys into the shared `.env`.
- 9:45–11:00 first call: token + voice endpoints, `penny-call.js`, `client:grandpa` rings.
- 11:00–12:30 family page and phone line (docs/family.md), PIN gate, `/twilio/status`.
- 1:00–2:30 recap, screener, alerts. 2:30–3:15 Tier 1 extras. 3:15–4:00 Tier 2.

## Demo beat (2:10)
The designer calls Grandpa's line pretending to be Theo, in trouble and needing money; the screener opens with the line above, asks for Theo's PIN, the caller can't give it, the call is blocked and the caretaker is alerted.

Source: Overview p.1–4, 11–13, 16–17, 19–22; Tasks p.3–5
