# Contracts (agree at 9:45; change only with both coders)

Paths in `code` without a tag are exactly as the PDFs write them. **P** = PROPOSED — confirm at 9:45 (path, field or shape the PDFs don't give).

## 1. API
Auth (P): each person has a personal link token (`/family/<token>`, `/caretaker`); the frontend sends it as header `X-Penny-Token`. Family and caretaker enter their PIN once (`POST /api/auth/pin`); the phone remembers it. Tablet token is `tablet`, no PIN. Family endpoints never return strength, half-life, priority, face card data or meds.

| Method | Path | Caller | Auth | Request | Response |
| --- | --- | --- | --- | --- | --- |
| GET | `/api/health` (P) | tablet 30-s ping, Render | none | — | `{ok: true}` |
| GET | `/api/events` (P) | every screen | link token | `?token=` | SSE stream, see §3 |
| POST | `/api/demo/reset` | caretaker / Coder B | caretaker PIN | — | `{ok: true}`; reloads seed.json |
| POST | `/api/auth/pin` (P) | family, caretaker | link token | `{token, pin}` | `{id, role, name}` or 401 |
| GET | `/api/twilio/token` | tablet, family, caretaker | link token | — | `{token, identity}`; 503 if no Twilio keys |
| POST | `/twilio/voice` | Twilio (TwiML App) | Twilio signature | form `To` | TwiML `<Dial><Client>{To}</Client></Dial>` |
| POST | `/twilio/status` | Twilio | Twilio signature | form `DialCallStatus`; `?call_id=` (P) | TwiML; logs the call, resets that person's clock if `completed` |
| POST | `/twilio/incoming` (P) | Twilio (Grandpa's number) | Twilio signature | form `From` | TwiML `<Gather numDigits="4" action="/twilio/pin">` |
| POST | `/twilio/pin` (P) | Twilio | Twilio signature | form `Digits` | right PIN: `<Dial><Client>grandpa</Client></Dial>`; else screener |
| POST | `/api/screener/flag` (P) | ElevenLabs `flag` tool | header `X-Penny-Secret` (P) | `{category: "scam"\|"care team"\|"other", caller, summary}` | `{ok}`; writes `screened_calls`, alert |
| POST | `/api/alerts/help` (P) | tablet "I need help" | tablet | — | `{ok}`; alert call to the caretaker |
| POST | `/api/greeting` | family | family PIN | multipart `audio` (≤ 5 s) | `{greeting_url}` (P) |
| POST | `/api/recap` (P) | family | family PIN | multipart `audio` (≤ 10 s) or `{text}`; `call_id` | `{topic, next_brief}` (mood stays caretaker-only) |
| GET | `/api/family/nudge` (P) | family | family PIN | — | `{window, brief}`; `window` is `null` when this person has no open nudge (brief = latest recap's); `null` when there is no brief |
| GET | `/api/family/circle` | family | family PIN | — | `{people: [{name, photo_url, relation, status_label, last_call_days, called_this_week}]}`; `me` = the caller's own row, `null` without a member token (P) |
| POST | `/api/family/visit` (P, Tier 2) | family | family PIN | — | `{ok}`; `calls.channel = visit` |
| GET | `/api/tablet/today` (P) | tablet | tablet | — | `{items: [{id, time, label, type, reminder_audio_url}]}` |
| POST | `/api/tablet/done` (P) | tablet med Done | tablet | `{schedule_item_id}` | `{ok}` |
| GET | `/api/tablet/notepad` | tablet | tablet | — | `{entries: [{person_id, name, photo_url, time, topic}]}` (P), ≤ 4, newest first |
| POST | `/api/tablet/recall` | tablet | tablet | `{person_id \| null, result: "free"\|"miss"\|"dont_remember"}` | `{ok}` |
| GET | `/api/tablet/visits` (P, Tier 2) | tablet | tablet | — | `{entries: [{person_id, name, photo_url, relation, time}]}`, today's visits (`calls.channel = visit`), newest first |
| POST | `/api/tablet/recall`, added field (P, Tier 2) | tablet | tablet | optional `kind: "call"\|"visit"` (default `"call"`) | `{ok}`; one answer per kind per day, logged with its kind, never scored |
| GET | `/api/tablet/tree` | tablet | tablet | — | `{people: [{id, name, relation, photo_url, parent_id}]}` |
| GET | `/api/tablet/person/{id}` | tablet | tablet | — | `{id, name, relation, photo_url, greeting_url, topics (≤ 5), last_called_day}` (P) |
| GET | `/api/facecards/next` | tablet | tablet | — | `{cards: [{person_id, name, relation, photo_url, memory_line}]}`, ≤ 3, ends on strongest |
| POST | `/api/facecards/result` | tablet | tablet | `{person_id, result: "free"\|"cued"\|"miss"}` | `{ok}` (no numbers to the tablet) |
| POST | `/api/facecards/voice` (Tier 2) | tablet | tablet | multipart `audio` (≤ 5 s), `person_id` (P) | `{matched: bool}` (P); matched counts as `free` |
| POST | `/api/nudges/run` | caretaker dashboard | caretaker PIN | — | `{nudged: <seed id> \| null}` (P) |
| GET | `/api/caretaker/today` (P) | caretaker | caretaker PIN | — | `{doses, calls, facecards, mood, scores: [{id, name, half_life, strength, priority, label, days_since_call}], alerts}` |
| POST | `/api/nudges/run`, added field (P, Tier 2) | caretaker dashboard | caretaker PIN | — | adds `reason` (string) when `nudged` is `null`; skips anyone with two ignored nudges in a row for 3 days |
| GET | `/api/caretaker/today`, added fields (P, Tier 2) | caretaker | caretaker PIN | — | each `nudges[]` row adds `ignored_in_a_row` (number) and `skipped_until` (ISO or `null`); caretaker only, never on family or tablet |
| GET | `/api/caretaker/today`, added fields (P, Tier 2 item 7) | caretaker | caretaker PIN | optional `?preview=true` (demo: build the next change's handoff now) | adds `shift: {on_shift, name, next_change: "HH:MM"}` and `handoff: {from, to, at, summary: [string], note} \| null`; handoff shows for 60 min after a change (Lena 07:00–16:00 and 22:00–07:00, Rosa 16:00–22:00) |
| POST | `/api/caretaker/handoff` (P, Tier 2) | caretaker | caretaker PIN | `{text}` (1–500 characters) | `{ok}`; the signed-in caretaker's note, shown to the next shift; cleared by demo reset |
| GET | `/api/caretaker/history` (P, Tier 2) | caretaker | caretaker PIN | `?days=14` (1–60) | `{people: [{name, color}], points: [{date, <name>: strength 0–1 \| null}]}`; family only, oldest day first, replayed from calls and face cards |
| GET/POST/DELETE | `/api/schedule` (P) | caretaker | caretaker PIN | `{time, label, type, reminder_audio_url?}` | `{items}` |
| GET | `/api/contacts` (P) | caretaker | caretaker PIN | — | `{people: [{id, name, relation, role, approved}]}`; PINs set with `PATCH /api/contacts/{id}` (P) |
| GET | `/api/meds` | caretaker | caretaker PIN | — | `[{id, short_name, dose_text, times, photo_url, active}]` |
| GET | `/api/meds/search` (Tier 2) | caretaker | caretaker PIN | `?q=` (≥ 3 letters) | ≤ 10 `{rxcui, name}`; `rxcui: null` = local fallback list (RxNorm down) |
| POST | `/api/meds` (Tier 2) | caretaker | caretaker PIN | `{rxcui, rxnorm_name, short_name, dose_text, times[], photo_url?, reminder_audio_url?, start_date, refill_days?, pharmacy?: {name, phone}}`; unknown keys → 422 | med; one `med` schedule item per time |
| PATCH | `/api/meds/{id}` (Tier 2) | caretaker | caretaker PIN | any of dose_text, times, photo_url, reminder_audio_url, refill_days, pharmacy | med; new times replace its schedule items |
| POST | `/api/meds/{id}/stop` (Tier 2) | caretaker | caretaker PIN | — | med (`active: false`) |

The Databricks Job writes pending nudges to a table; the backend polls it every 30 s (no endpoint: Free Edition can't call out).

## 2. Call module `frontend/src/lib/penny-call.js` (Coder A)
| Function | Takes | Returns | Notes |
| --- | --- | --- | --- |
| `register(identity)` | seed ID | `Promise<boolean>` (false = no Twilio keys, simulated calls) | fetches `/api/twilio/token`, creates the Device, registers |
| `call(identity)` | seed ID to ring, e.g. `"grandpa"` | `Promise<void>` | `device.connect({params: {To: identity}})` |
| `onIncoming(handler)` | `(caller: {identity}) => void` | unsubscribe fn | tablet; `identity` from the call's `From` (`client:theo` → `theo`), used to load the primer |
| `answer()` | — | `void` | accepts the ringing call |
| `hangUp()` | — | `void` | ends the active call |
Emits (P) DOM events on `window`: `penny-call:accepted`, `penny-call:ended`. Users: tablet (register `grandpa`, onIncoming, answer, hangUp), family (register own ID, `call("grandpa")`, hangUp), caretaker (register `lena`, `call("grandpa")` for Check in).

## 3. Live update events (one SSE stream, `event:` = name, `data:` = JSON)
One stream reaches every screen, so payloads never carry strength, half-life or priority; screens refetch instead.
| Event | Sender | Receivers | Payload (P) |
| --- | --- | --- | --- |
| `nudge` | backend (Job pickup) | family, caretaker | `{person_id, window, brief}` |
| `reminder` | backend scheduler | tablet | `{schedule_item_id, label, type, reminder_audio_url, text}` |
| `call_ended` | backend (`/twilio/status`) | all | `{call_id, person_id, talked}` |
| `recap_done` | backend (`/api/recap`) | all | `{person_id, topic}` |
| `score_updated` | backend (face card, call, visit, demo reset) | caretaker, family, tablet | `{}` (refetch scores / circle); `{reset: true}` after demo reset (the tablet reloads) |
| `alert` | backend | caretaker | `{type: "missed_dose"\|"scam"\|"help"\|"care_team", message}` |

## 4. Seed IDs (Twilio client identities use the same names)
| ID | Name | Role | Relation (P wording) | Parent |
| --- | --- | --- | --- | --- |
| `grandpa` | Grandpa | patient | — | — |
| `lena` | Lena | caretaker | your daughter | grandpa |
| `sam` | Sam | family | your son | grandpa |
| `maya` | Maya | family | your granddaughter | lena |
| `theo` | Theo | family | your grandson | sam |
| `rosa` | Rosa | caretaker (Tier 2, evening shifts) | your home aide | — |
PINs (P): lena 0000, sam 1111, maya 2222, theo 3333, rosa 4444 (demo only). Rosa is a face card and is in the circle [decided Fri].

## 5. Environment variables (names only; values in `.env` / Render, never in git)
- **Twilio:** `TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY`, `TWILIO_API_SECRET`, `TWILIO_TWIML_APP_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER`, `CARETAKER_PHONE`
- **ElevenLabs:** `ELEVENLABS_API_KEY`, `ELEVENLABS_STT_MODEL`, `ELEVENLABS_AGENT_NUMBER`, `SCREENER_SECRET` (P)
- **Anthropic:** `ANTHROPIC_API_KEY`, `CLAUDE_MODEL` (default `claude-haiku-5-5`)
- **Databricks:** `DATABRICKS_HOST`, `DATABRICKS_HTTP_PATH`, `DATABRICKS_TOKEN`; Tier 2 Lakebase: `LAKEBASE_URL` (P)
- **App:** `PUBLIC_URL` (the Render URL Twilio calls), `TZ` (America/Los_Angeles), `LOG_LEVEL`
- **Frontend:** `VITE_USE_MOCK` (`true` = api.ts answers from mock.ts)

Source: Overview p.2, 4, 11, 13–14, 19–25; Tasks p.3–6
