# Family phone (Coder A)

Family = kids and grandkids, on their own phone's browser. The family screens can look like a normal app.

## Getting in
- Personal link or QR code, plus their own PIN the first time. "Family link with one-time PIN, remembered on that phone."
- Calls made through the app need no PIN (the personal link proves who's calling).

## Recorders
- Greeting recorder, 5 seconds; uploads to `POST /api/greeting`. The tablet's primer plays it before the call.
- Recap recorder, 10 seconds, after the call. Recap → ElevenLabs Speech-to-Text → Claude returns topic, mood and next brief; save to `recaps` and `topics`.
- `topics` is filled with topic phrases only, never transcripts. Penny never records family calls.
- Test Saturday morning: on an iPhone, open the family page in Safari, allow the microphone, record a greeting and play it back.

## Nudge and brief
- Nudge banner with a time window: "Call between 3 and 4 pm, he's free and alert then".
- Caller brief: "Ask about his watch" (Claude, from the last recap).
- Call Grandpa button.
- Wording stays warm ("Grandpa would love to hear from you"), never guilt.
- Demo line for the nudge: "In the real product this is a text. Today it's on your phone because you're the grandson."

## Grandpa's circle
- **Your card** at the top: your photo, a status line, your last call and the Call Grandpa button, e.g. "Grandpa knows you well. Last call: 5 days ago."
- **The family list:** one row per approved contact with photo, first name, label and last call ("2 days ago").
- **This week:** small photo chips of who called this week. A light fairness view with no rankings.
- Labels (strength from `v_priority`):

| Strength | Label | Color |
| --- | --- | --- |
| 0.7 or more | Knows you well | Green |
| 0.4 to under 0.7 | Could use a call | Amber |
| Under 0.4 | Needs a call soon | Soft red, never alarming |

- Wording: warm, never guilt; never "Grandpa is forgetting you."
- Caretaker only (never on the family phone): half-life, raw strength, priority, face card results, ignored-nudge counts, mood.
- Endpoint: `GET /api/family/circle` (family role) returns per person `{name, photo_url, relation, status_label, last_call_days, called_this_week}` and never strength, half-life, priority or face card data. Refreshes over the existing Server-Sent Events. No new tables.
- Demo beat: after the call, Theo's label goes from "Needs a call soon" to "Knows you well," because a call resets strength to 1.
- [decided Fri] Rosa (home aide) appears in the circle too.

## Meds
Family never sees meds, and no family endpoint returns med data.

## Read-only notepad (Coder A builds it; screen is on the tablet)
`GET /api/tablet/notepad`, built from today's calls and recap topics. Screen details in docs/tablet.md.

## Designer screens for this side (10:30–12:30)
Landing and PIN entry · greeting recorder (5 s) and recap recorder (10 s) · nudge banner with time window, and the caller brief · "Grandpa's circle": your card, family list with labels, "This week" chips · in-call screen.

## Tier 2
- Item 4, Coder A: "I visited" button on the family page. `calls.channel` gets `visit`; a visit resets `last_call_at` and `last_exposure_at` like a call; optional recap after.
- Item 4, Coder B: evening tablet prompt "Who visited today?" with photo buttons.

## Time blocks (Coder A)
11:00–12:30: family link with one-time PIN, greeting recorder, nudge banner and brief over live updates, Call Grandpa button. 1:00–2:30: recap recorder → STT → Claude. 2:30–3:15: "Grandpa's circle" and the read-only notepad.

Source: Overview p.1–4, 13–14, 21, 24–25; Tasks p.3–5
