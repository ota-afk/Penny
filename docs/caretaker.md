# Caretaker dashboard (Coder B)

Caretaker = main caregiver (family member or paid aide), on a laptop or phone, with a personal link plus a PIN. Can look like a normal app. Lena (the designer) plays her in the demo.

## Tier 1 (build 2:30–3:15; designer's screens 1:00–2:30)
- **Today status:** meds taken or missed, who called, face card results, mood.
- **Scores table:** strength, half-life, priority. [decided Fri] show the three numbers exactly as `penny_score.py` computes them; Theo is at the top. Caretaker only: half-life, raw strength, priority, face card results, ignored-nudge counts, mood.
- **Alerts list:** missed dose, scam, help. Missed-dose alerts come after 30 minutes (an automated phone call plus the dashboard).
- **Schedule:** a list of times, each with a label, a type (meal, med, walk, appointment, rest, quiet) and an optional recorded reminder. The caretaker can add or remove an item. Every item repeats daily; no other rules.
- **Med list:** shows the 3 seed meds. Reminders and the missed-dose alert call still work.
- **Contacts and PINs:** approved contacts; the caretaker sets and resets every PIN. Safe word.
- **Check in call:** reuses the family calling code.
- **Genie:** shown in Databricks, not built into the app, with two questions ready to show.
- **Care team messages** (gap 5, if time): kept separate from scam alerts.
- Demo beat 0:15: Grandpa's day, and Theo at the top: strength 0.21, no call in 12 days. "Lena also gets a call if Grandpa misses a pill." Done check: a face card with a hint raises Theo's half-life on the dashboard.

## Tier 2 (short)
- **2 Score panel and memory map (B):** each person's half-life, strength and priority next to the equation, plus a two-week chart of each person's strength computed from the event history.
- **5 Caretaker calendar (A + designer):** a week view of schedule items, med times, refill dates, caretaker shifts and visits; add or remove items; use a ready-made calendar component.
- **6 Meds in full (A):** caretaker only, the backend checks the caretaker role on every `/api/meds/*` route. Med list: one row per active med (short name "Donepezil 10 mg", dose "1 tablet", times, pill photo, Edit); stopped meds below, collapsed. Add med: after 3 typed letters, show matching drugs from RxNorm; pick the exact drug, then short name (prefilled), dose text, daily times, optional pill photo and recorded reminder, start date; save creates the med and its schedule items. "Stop this med" marks it inactive, removes future schedule items, keeps history. Plus refill date, pharmacy name and phone, dose history.
  - RxNorm: `https://rxnav.nlm.nih.gov/REST/drugs.json?name={query}`; if nothing, `spellingsuggestions.json?name={query}` and show "Did you mean...?". `GET /api/meds/search?q=` returns at most 10 `{rxcui, name}` and caches in memory; if RxNorm is down, fall back to a local list of 20 common meds.
  - Endpoints: `GET /api/meds/search`, `GET /api/meds`, `POST /api/meds`, `PATCH /api/meds/{id}`, `POST /api/meds/{id}/stop`.
  - Add med screen shows: "Penny reminds; it doesn't give medical advice. Follow the prescription label."
- **7 Two caretakers (B):** Lena and Rosa, a home aide, with shifts on the calendar; alerts and the help button reach whoever is on shift; a short handoff note shows at each shift change.

Source: Overview p.2, 4, 12, 18–19, 21, 23–24; Tasks p.4, 6
