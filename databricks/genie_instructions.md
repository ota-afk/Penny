# Genie space for Penny

Based on the prototype's `databricks/genie_instructions.md` (Avid-arch/penny), updated for this repo's
schema `penny.demo` (see `setup.sql`). Lena shows Genie in Databricks during the demo; it isn't built into the app.

## 1. Create the space
In Databricks, open **Genie** → **New space**, pick the SQL warehouse, and add these tables and the view
(all in `penny.demo`):

| Table | One line per row |
| --- | --- |
| `people` | One person in Grandpa's circle: `id`, `name`, `role` (patient, family, caretaker), `relation` ("your grandson"), `parent_id` (family tree), `memory_line`, `half_life` (days), `pin`, `photo_url`, `greeting_url`. |
| `calls` | One call or visit: `id`, `person_id`, `channel` (app, phone, outgoing, visit), `status` (ended = it happened), `started_at`, `ended_at`. |
| `facecard_results` | One face card Grandpa answered: `person_id`, `result` (free = named with no hint, cued = named after a hint, miss), `created_at`. |
| `topics` | What a call was about, a short phrase (never a transcript): `person_id`, `topic`, `call_id`, `created_at`. |
| `recaps` | The family member's recap after a call: `call_id`, `person_id`, `topic`, `mood`, `next_brief` (what the next caller should ask about), `created_at`. |
| `nudges` | A reminder to a family member to call: `person_id`, `status` (pending, sent, called, ignored), `window_start`, `window_end`, `brief`, `created_at`. |
| `schedule_items` | Grandpa's daily schedule: `time_of_day`, `end_time`, `label`, `type` (meal, med, walk, appointment, rest, quiet, free, facecards, recall), `med_id`. |
| `meds` | A medication: `short_name`, `dose_text`, `rxnorm_name`, `start_date`, `active`, `refill_date`, `pharmacy_name`. |
| `med_times` | When a med is due each day: `med_id`, `time_of_day`. |
| `dose_events` | One dose: `med_id`, `dose_date`, `status` (taken = Grandpa tapped Done, missed). |
| `screened_calls` | A call the phone screener answered: `caller`, `category` (scam, care team, other), `summary`, `created_at`. |
| `recall_results` | Grandpa's evening answer to "Who called you today?": `person_id`, `date`, `result` (free, miss, dont_remember). Logged only, never scored. |
| `alerts` | An alert sent to the caretaker: `type` (missed_dose, scam, help, care_team), `message`, `created_at`. |
| `events` | Every live event the app sends, newest last: `event_type`, `person_id`, `payload` (JSON), `ts`. |
| `v_priority` (view) | One row per person, computed now: `person_id`, `name`, `role`, `half_life`, `strength`, `priority`, `label`, `days_since_call`. |

## 2. Paste these instructions into the space
- Grandpa is the patient (`people.role = 'patient'`). Family members are `role = 'family'`; Lena and Rosa are caretakers.
- Strength and priority always come from the view `penny.demo.v_priority`. Never recompute them from other tables.
- Strength is the chance Grandpa names a person without a hint, from 0 to 1. Below 0.4 means the person needs a call.
- Priority runs from 0 to 1. Above 0.5 means Penny will nudge that person to call.
- A call or a visit is a row in `calls`; a visit has `channel = 'visit'`. "Last called" means the latest `started_at` with `status = 'ended'`.
- Face card results: free = named with no hint, cued = named after a hint, miss = didn't know them.
- In `events`, `event_type` is one of: call, visit, facecard_result, recap, nudge, dose, recall, screened_call,
  plus the live updates reminder, call_ended, recap_done, score_updated and alert. A `nudge` event with
  `payload:status = 'skipped'` means Penny paused nudges to that person for 3 days after two ignored nudges.
- Show times in America/Los_Angeles. Use first names, not IDs.

## 3. Sample questions for the demo
- "Who hasn't called Grandpa in over a week?"
  (expected: Theo, about 12 days; uses `v_priority.days_since_call > 7` for family members)
- "How did Theo's face card results change over two weeks?"
  (expected: cued, free, then two misses; uses `facecard_results` where `person_id = 'theo'` in the last 14 days, by day)
