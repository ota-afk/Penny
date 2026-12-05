# Penny build checklist: Tier 1 and Tier 2 (Sat Dec 5)

Times, owners and wording come from Penny Tasks (p.3–7) and the Overview (p.18–21).
"Carry:" is where the Friday prototype (~/penny) already has working code. Carry the logic over, not the files:
the rebuild uses its own folders and TypeScript. Decisions made Fri Dec 4 are marked **[decided]**.

## 🌙 BEFORE the hackathon: tonight (Fri Dec 4). Only these are allowed now
The team plan's "Tonight, no accounts needed" list (Overview p.16) plus "Tests and research" (p.22). Nothing else starts before Saturday.
- [x] Coder A: repo with FastAPI and React + Vite + Tailwind, the three routes, a mock API (this repo, Fri night)
- [x] Coder B: the demo story and seed data, SQL script for the tables and view, `penny_score.py` in the backend (Fri night: backend/app/data/seed.json with two weeks of history, databricks/setup.sql + seed.sql, penny_score.py; tests pass. Still to run on Databricks: needs the account at 9:00)
- [ ] Coder B: decide whose photos to use for Grandpa and the family (only people who agree to it)
- [ ] Designer: tablet screens first (primer, face card, med reminder), then family screens
- [ ] Everyone: read the 3-minute script out loud once, and record Sam's and Maya's hellos
- [ ] Anyone: text one person who cares for someone with dementia, ask what's hardest about keeping family in touch, and save one quote for the pitch
- [ ] You, after the setup run: review the `PROPOSED` items in docs/contracts.md, commit, push, send Coder B the link
- [ ] Ask the organizers, if you can reach them tonight: does the event allow code written before Saturday? (decides whether the prototype is copied or only looked at)

**Not tonight, even though it looks possible:** accounts and keys (the plan waits for the 9:00 check-in answers about credits), and the Saturday morning phone tests below.

---
# ☀️ DURING the hackathon: Saturday Dec 5, 9 am to 6 pm
Everything from here down happens on Saturday.

## Saturday morning tests (Overview p.22)
- [ ] On an iPhone, open the family page in Safari, allow the microphone, record a greeting and play it back
- [ ] Call the tablet from a phone on cellular data, not just Wi-Fi
- [ ] Tablet volume at max; play a primer and a reminder in the noisy room

## Whole team
- [ ] 9:00 check-in questions: ElevenLabs credits, Claude API credits, a Databricks contact, the submission deadline and format, judging format, which track (Memory or Senses), Percia, venue Wi-Fi and outlets
- [ ] 9:45 contracts: agree the four contracts (api.ts client and mock, penny-call.js, live update events, seed IDs), 10 minutes
- [ ] 11:00 check: does a phone browser call reach the tablet? If not, Coder B pairs with Coder A until it does
- [ ] 12:30 lunch together; quick status from each person
- [ ] 2:30 check: is all of Tier 1 working? If not, nobody starts Tier 2
- [ ] 4:00 to 4:45 integrate and fix; no new features
- [ ] 4:45 code freeze
- [ ] 4:45 to 5:30 rehearse the demo 3 times with the backup phone; record a 3-minute backup video
- [ ] Before the deadline: submit the repo, video and slides in the format the organizers asked for

## Coder A: calls, voice, family page (Tier 1)
9:00–9:45 accounts
- [ ] Twilio: upgrade (about $20), buy a number, API key, TwiML App, verify Lena's (the designer's) phone
- [x] ElevenLabs and Anthropic API keys; put every key in the shared `.env`

9:45–11:00 first call
- [x] `GET /api/twilio/token` and `POST /twilio/voice` (Carry: `/api/twilio/token`, `/api/twilio/voice` in main.py)
- [x] `penny-call.js` call module; hand it to Coder B for the tablet (Carry: frontend/src/twilio.js)
- [ ] Phone browser calls `client:grandpa` and the tablet rings

11:00–12:30 family page and phone line
- [x] Family link with one-time PIN, remembered on that phone
- [x] Greeting recorder; uploads to `POST /api/greeting` (Carry: components/Recorder.jsx with `seconds={5}`)
- [x] Nudge banner and brief over live updates; Call Grandpa button
- [ ] Grandpa's number: PIN gate with `<Gather>`; correct PIN connects to the tablet (Carry: `/api/twilio/voice`, `/pin`)
- [ ] `POST /twilio/status` logs the call and resets that person's clock
- [ ] Tablet's incoming call and primer: primer for 5 seconds, then answer (taken from Coder B; Carry: `primer_for()` in main.py, primer effect in Tablet.jsx)

1:00–2:30 recap, screener, alerts
- [ ] Recap recorder, ElevenLabs Speech-to-Text, Claude returns topic, mood and next brief; save to `recaps` and `topics` (Carry: `services.transcribe()`, recap endpoint)
- [ ] ElevenLabs screener: first line "You've reached Grandpa's line. This call is answered by an automated assistant," takes a message, never connects; `flag` tool writes `screened_calls` (Carry: `/screen` keyword fallback)
- [ ] Alert calls to the caretaker's phone: missed dose, scam, "I need help" (Carry: `raise_alert()`)

2:30–3:15 Tier 1 extras
- [x] "Grandpa's circle": `GET /api/family/circle` and the section, labels from strength, never raw numbers (Carry: `family_circle()`)
- [x] Read-only notepad: `GET /api/tablet/notepad` and the screen
- [ ] Med list shows the 3 seed meds; Check in call reuses the call module

## Coder B: data, score, tablet, caretaker dashboard (Tier 1)
9:00–9:45 accounts
- [x] Databricks Free Edition: workspace, schema `penny.demo`, SQL warehouse, access token
- [x] Render free web service from the GitHub repo; fixed URL: https://penny-aez5.onrender.com

9:45–11:00 data
- [x] Run the table script and load the demo story seed (Carry: databricks/setup.sql, seed.py)
- [x] `v_priority` view; check Theo 0.82, Maya 0.44, Sam 0.02 in the SQL editor (2:40 reseed: Theo 0.82, Maya 0.44, Sam 0.01) (Carry: score.py, tests/test_score.py)
- [x] Backend data layer with the Databricks SQL connector; Server-Sent Events channel; demo reset `POST /api/demo/reset` (Carry: databricks_sink.py, `seed.reset()`)

11:00–12:30 tablet
- [ ] Install as an app from Chrome, verify Penny's voiced startup greeting, Today and My family buttons, and "I need help" (calls Coder A's alert endpoint)
- [x] Today timeline and server-driven reminders, with the 30-second tablet health ping
- [ ] (Incoming call and primer: moved to Coder A, above)

1:00–2:30 score and memory
- [x] Face cards: three buttons, gentle misses, at most 3 cards, ending on the strongest; `POST /api/facecards/result` updates the half-life
- [ ] Nudge: `POST /api/nudges/run`, the Databricks Job writing pending nudges, the backend picking them up every 30 seconds (Carry: databricks/nudge_job.py)
- [x] Family tree and person page with topics, last call day and Call buttons

2:30–3:15 caretaker dashboard
- [ ] Today status, scores table, alerts list. **[decided]** The scores table shows half-life, strength and priority next to the equations, exactly as score.py computes them (the prototype took these out; put them back)
- [x] Schedule list with add and remove; med list from seed
- [ ] Genie space on the tables, with two questions ready to show (Carry: databricks/genie_instructions.md)

## Designer
- [ ] 9:00–10:30 Grandpa's tablet: startup greeting, Today timeline, med reminder, call primer, face card, gentle miss screen, family tree and person page, notepad
- [ ] 10:30–12:30 family phone: landing and PIN entry, greeting (5 s) and recap (10 s) recorders, nudge banner and brief, "Grandpa's circle", in-call screen
- [ ] 1:00–2:30 caretaker dashboard: Today status, scores table and alerts list, schedule list, med list, contacts and PINs
- [ ] 2:30–4:00 pitch: slides in order (problem, three ideas, demo, score equation, competitors, business model, roadmap), sourced statistics, QR card and app icon
- [ ] 4:00–4:45 mock any Tier 2 screen the coders haven't built

## Done check (Tier 1 is done when this full run works twice in a row on the hotspot, from demo reset)
- [ ] Tablet shows Today with the help button and bottom bar; Theo is at the top of the caretaker's scores
- [ ] A phone scans the QR code as Theo, enters the PIN, records a hello, and sees "Needs a call soon"
- [ ] Running the score sends Theo the nudge and the brief "Ask about his watch"
- [ ] Call Grandpa rings the tablet, the primer plays Theo's hello, and the call connects
- [ ] The recap turns into "fishing" in Maya's next brief, the notepad shows Theo's call, and Theo's label becomes "Knows you well"
- [ ] A face card with a hint raises Theo's half-life on the dashboard
- [ ] A call to Grandpa's number without the PIN hears the automated assistant line, gets blocked, and the caretaker's phone rings with the alert
- [ ] Pressing "I need help" rings the caretaker's phone

## Tier 2 (3:15–4:00, only after the 2:30 check passes)
**[decided]** The order is flexible: build whatever fits the time left. Anything not working by 4:00 pm goes in the slides as "designed, next to build."
| # | Item | Owner | Carry from prototype |
| --- | --- | --- | --- |
| 1 | Voice face cards: `POST /api/facecards/voice` transcribes the answer and matches the name or relation | A | `services.transcribe()`; match whole words, so "granddaughter" doesn't count as "daughter" |
| 1 | Voice face cards: tablet records up to 5 seconds and sends it to A's endpoint; buttons stay as fallback | B (call-related, A may take) | Recorder.jsx with `seconds={5}` |
| 2 | ✅ Score panel and memory map: live numbers next to the equation, two-week strength chart | B | Recharts chart in Caretaker.jsx, `/api/caretaker/history` |
| 3 | Lakebase: move the live app tables to Lakebase Postgres, keep appending events to Delta; stay on Delta if setup fails | B | none (prototype is SQLite + Delta copy) |
| 4 | "I visited" button on the family page | A | `/api/family/visit` in main.py |
| 4 | ✅ Simple nudge skipping (2 ignored in a row, skip 3 days) and the evening "Who visited today?" prompt | B | `skipping()`; **[decided]** reuse the built 7 pm "Who called today?" Recall screen for the visit prompt |
| 5 | Caretaker calendar from fake data (with the designer's screen) | A | react-big-calendar `CalendarTab`; still needs refill dates, shifts and visits |
| 6 | Meds in full: RxNorm search, add, edit, stop, refill date, pharmacy, dose history | A | `/api/meds*`, RxNorm with local fallback list; still needs refill date, pharmacy, dose-history view |
| 7 | Two caretakers: Rosa's shifts, alerts to whoever is on shift, ✅ handoff note | B (alerts are call-related, A may take) | **[decided]** Rosa is a face card and is in Grandpa's circle; `raise_alert()` needs to pick the on-shift phone |
| 8 | Music: a royalty-free track in the primer | B (primer is now A's) | none |

## Log
(2-line note at each block change: what works, what's stuck)

- Coder A: please expose `app.calls.alerts.raise_alert(alert: dict)` to ring Lena when the scheduler reports a missed dose.

- 9:45–11:00 Data: demo reset, seed-derived scores and the tablet SSE stream work locally.
  Databricks setup, seed, SQL priority check, Job execution, and Genie remain unverified.

- Fix pass: server reminders, event queueing, nudge expiry, master theme and original bird assets are in place. The editable MediBang file stays local.
  Pytest, frontend build, and a live local tablet reminder passed. Live phone alerts still need Coder A’s hook and Render credentials.

- Coder A phases 1+2: PIN gate, call status, greeting, nudge banner, primer, recap, screener fallback, help and alert calls (`raise_alert` is in).
  Tests, build and lint pass locally. Not yet tried on real phones, with ElevenLabs/Claude keys, or with the ElevenLabs screener agent.

- Coder A Tier 2 (started before the 2:30 check, by decision): items 4 (I visited), 7 (alerts ring Rosa 16:00–22:00 via ROSA_PHONE), 1 (voice face cards), 6 (meds search/add/edit/stop, refill, pharmacy; dose history not built).
  Tests, build and lint pass locally. Not tried live. Not built: 2, 3, 5, 8 and the item 7 handoff note.

- 2:15 Tier 1 check: ticked what passes tests or answers live on Render. Databricks tables and v_priority are live, but show Theo 0.36 / Maya 0.15 / Sam 0.01, not 0.82 / 0.44 / 0.02 (reseed before the demo).
  Not yet tried live: browser call to the tablet, Grandpa's number (PIN gate, screener), alert calls, recap with real keys, nudge Job. Render runs an older build; caretaker scores don't show half-life yet.

- Tablet and review fixes: voiced intro, two bottom buttons, date-aware recall and nudges, protected voice answers, medication start dates, and preserved dose status on edit.
  Backend regression tests and local Chromium checks passed. The installed tablet's speaker and live services still need a demo check.

- Coder B Tier 2 (15:40–16:00): memory strength chart, nudge skipping, "Who visited today?" prompt, shift handoff note and databricks/genie_instructions.md work; 68 tests, build and lint pass, endpoints checked on a local server, nudge skip checked with a pinned clock.
  Not checked: layouts in a browser (no headless browser on this machine). Genie space not created yet. Lakebase: designed, next to build; staying on Delta (LAKEBASE_URL not set).

- Coder B → Coder A: new (P) rows in docs/contracts.md, all additive: `GET /api/caretaker/history`, `GET /api/tablet/visits`, `POST /api/caretaker/handoff`; added fields on `/api/nudges/run` (`reason`), `/api/caretaker/today` (`shift`, `handoff`, `?preview=true`, nudge `ignored_in_a_row`/`skipped_until`) and `/api/tablet/recall` (optional `kind`, default "call", so your code keeps working). seed.json: Lena now has a 07:00–16:00 shift; `on_shift_phone()` still falls back to CARETAKER_PHONE, so alert routing is unchanged.
