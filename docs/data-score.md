# Data and score (Coder B)

Coder B owns the data, the score, the tablet and the caretaker dashboard, and the whole demo story: the people, two weeks of history, the schedule and the seed, so every screen tells the same story.

## Platform
- Databricks Free Edition: Delta tables, a SQL view (`v_priority`), a Job, Genie. Schema `penny.demo`, SQL warehouse, access token.
- The Databricks Job writes nudges to a table and the backend picks them up every 30 seconds, since Free Edition limits outbound internet access.
- Claude through Databricks won't work: Free Edition blocks it. RxNorm is called only from the backend.
- Tier 2 item 3: move the live app tables to Lakebase Postgres for fast reads and writes; keep appending every event to Delta for Genie, the memory map and the Job. If setup fails, stay on Delta only.

## Tables and columns the PDFs name
- `people`: `relation`, `parent_id`, a memory line, half-life, `last_call_at`, `last_exposure_at`
- `calls`: `channel` gets `outgoing` (gap 1) and `visit` (gap 4)
- `nudges`: `status` set to `ignored`
- `schedule_items`: type (meal, med, walk, appointment, rest, quiet), optional recorded reminder; med rows carry a `med_id`; a face card session item
- `meds` (id, patient_id, rxcui, rxnorm_name, short_name, dose_text, photo_url, reminder_audio_url, start_date, active, created_at, updated_at) and `med_times` (med_id, time_of_day)
- `topics` (person_id, topic, call_id, created_at); `recaps`; `screened_calls`
- `recall_results` (person_id, date, result: free, miss, dont_remember)
- Anything else (greetings, dose events, alerts, PINs): PROPOSED — confirm at 9:45 (see docs/contracts.md)

## Memory score
- Half-life (days, starts at 1, kept between 0.5 and 60), updated after each face card: h ← min(60, max(0.5, h × m)), where m = 2.0 if named with no hint, 1.2 if named after a hint, 0.5 if missed.
- Strength, where the last exposure is the last face card or call: s = 2^(−Δ / h), where Δ = days since the last face card or call (never below 0).
- Nudge priority, 0 to 1: P = 0.6 × (1 − s) + 0.4 × min(days since last call ÷ 14, 1). Nudge the top person if it's above 0.5, they weren't nudged in 24 hours, and the schedule has a free slot.
- Calls (and Tier 2 visits) count as exposure. Time gaps can't go below zero.

```python
MULT = {"free": 2.0, "cued": 1.2, "miss": 0.5}
H_MIN, H_MAX = 0.5, 60.0

def update_half_life(h, result):
    """After a face card: free, cued or miss."""
    return min(H_MAX, max(H_MIN, h * MULT[result]))

def strength(h, days_since_exposure):
    """Chance Grandpa names this person with no hint (0 to 1)."""
    return 2 ** (-max(0.0, days_since_exposure) / h)

def priority(s, days_since_call):
    """Who Penny should nudge next (0 to 1)."""
    return 0.6 * (1 - s) + 0.4 * min(max(0.0, days_since_call) / 14, 1)

h = update_half_life(2.67, "miss")      # 1.33
s = strength(h, 3)                      # 0.21
print(priority(s, 12))                  # 0.82
```

## Demo state (check with `penny_score.py`)
| Person | Last call | Last face card | Half-life | Strength | Priority | Family label |
| --- | --- | --- | --- | --- | --- | --- |
| Theo | 12 days ago | 3 days ago, missed | 1.33 days | 0.21 | 0.82, nudged | Needs a call soon |
| Maya | 5 days ago | 2 days ago, named after a hint | 2 days | 0.50 | 0.44, below 0.5 | Could use a call |
| Sam | Today, 10:15 am | 1 day ago, named | 8 days | about 0.98 | about 0.02 | Knows you well |
(Sam's Δ is about 0.2 days because his call this morning is the last exposure.)

## People
Grandpa (patient; lives at home with his daughter Lena; early to middle Alzheimer's; loves his old watch and fishing) · Lena (caretaker, daughter; runs his day) · Sam (son; calls every 2 days) · Maya (granddaughter; calls about weekly) · Theo (grandson; top priority; played by a judge) · Tier 2: Rosa, a home aide on evening shifts. Seed IDs: `grandpa`, `lena`, `sam`, `maya`, `theo`, `rosa`.

## Everything else in the seed
- Recap: Sam's call this morning at 10:15, "He told me about the watch his father gave him," which makes Theo's brief "Ask about his watch." During the demo, Theo's recap adds fishing, so Maya's next brief says "Ask about fishing."
- Schedule: 8:00 breakfast and vitamin; 10:00 walk with Lena; 12:30 lunch; 2:00 blood pressure pill; 3:00 to 4:00 free and usually alert (Theo's call window); 4:00 face cards; 6:00 dinner; 7:00 "Who called you today?" recall; 8:00 donepezil.
- Meds: a vitamin at 8:00 am, a blood pressure pill at 2:00 pm, donepezil at 8:00 pm. Med history: every dose taken except one evening pill last Wednesday. Tier 2: refill dates and a pharmacy for the 3 meds.
- Screened calls: one blocked gift card scam last week, and one care team message from the pharmacy.
- Greetings: Sam's and Maya's hellos recorded by teammates tonight; Theo's recorded live by the judge.
- Topics: Sam "your watch," Maya "her school play," Theo none until fishing is added live. Notepad: Sam called today at 10:15 am about the watch.
- History: two weeks of calls and face cards in `backend/app/data/seed.json` → `history`. Half-lives are replayed from each person's `half_life_start` with the rule above (Theo 2.22 → 1.332).
- Reset: `POST /api/demo/reset` restores exactly this state before each judge.
- Databricks: run `databricks/setup.sql` (tables + `v_priority`), then `databricks/seed.sql` (generated from seed.json; see AGENTS.md Commands).

## Nudges
`POST /api/nudges/run`; the Databricks Job writes pending nudges; the backend picks them up every 30 seconds. Tier 2 item 4 (gap 6): a nudge counts as ignored when its window ends with no call; after 2 in a row, skip that person for 3 days and nudge the next. Only the caretaker sees the count.

## Time blocks (Coder B)
9:45–11:00: table script and seed; `v_priority` (check Theo 0.82, Maya 0.44, Sam 0.02); backend data layer with the Databricks SQL connector; Server-Sent Events; demo reset. 1:00–2:30: face cards, nudge Job, family tree.

Source: Overview p.5–14, 18–19, 21, 23, 25; Tasks p.3, 5–6
