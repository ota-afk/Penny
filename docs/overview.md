# Penny: overview

Penny keeps a person with Alzheimer's connected to the people they love. It works out who Grandpa is starting to forget, asks that person to call at a good time, and prepares both sides so the call goes well.
- **Pitch:** "Every other product calls Grandma with a bot. Penny gets her granddaughter to call."
- **Sponsors:** "ElevenLabs is the voice, Databricks is the memory."
- **Event:** Sapiens hackathon, Sat Dec 5, 9 am to 6 pm, Entrepreneurs First SF. Track: Memory (confirm at check-in; Memory and Senses are separate tracks).
- **Privacy promise:** Penny never records family calls. Unknown callers are told up front that an automated assistant is answering. Penny learns from face card results, call times, and each caller's own 10-second recap. It never uses a cloned voice.

## Three ideas
| Idea | In one line | What judges see |
| --- | --- | --- |
| Remember | Penny knows who Grandpa is starting to forget | Theo at the top of the score; a face card with a hint; the family tree; "Grandpa's circle" on Theo's phone |
| Reconnect | Penny gets the right person to call, ready to talk | The nudge and brief; the primer with Theo's own hello; the call; the recap that updates everything |
| Protect | Penny guards Grandpa's phone line | A fake "Theo" calls, can't give the PIN, the screener blocks it, the caretaker is alerted |

## Three sides
| Side | Who | Device | How they get in |
| --- | --- | --- | --- |
| Patient | Grandpa | Samsung Galaxy Tab S10 FE+, Penny installed from Chrome and pinned | Always open, no login. Startup greeting fades into Today. |
| Family | Kids, grandkids | Their own phone's browser | Personal link or QR code, plus their own PIN the first time |
| Caretaker | Main caregiver (family member or paid aide) | Laptop or phone | Personal link plus a PIN |

**Core loop:** the score picks who should call, the caretaker's schedule picks when, and each call's recap makes the next call easier. 1 Score spots a gap → 2 Family gets a nudge → 3 Caller gets a brief → 4 Grandpa sees a primer → 5 They talk (never recorded) → 6 Memory updates. Face cards also update the score.

## Build tiers
**Tier 1, working by 2:30 pm.** Remember: score and nudge; face cards with the three buttons and gentle misses; the family tree with Call buttons; "Grandpa's circle" on the family page. Reconnect: Twilio calls from the family page to the tablet; primer, recap and Claude brief; the dashboard updating live. Protect: Grandpa's phone number with the PIN gate; the scam screener; the caretaker alert call. Always on: the "I need help" button.
**Kept simple in Tier 1:** schedule is a daily list with add/remove; notepad read-only; med list shows the 3 seed meds; Genie shown in Databricks; Check in call reuses the family calling code; history and charts come from the seed.
**Tier 2, in this order:** 1 voice face cards, 2 score panel and memory map, 3 Lakebase, 4 "I visited" and nudge skipping, 5 caretaker calendar, 6 meds in full, 7 two caretakers, 8 music before calls. Anything not working by 4:00 pm goes in the slides as "designed, next to build." [decided Fri] order is flexible if time allows.
**Not possible Saturday:** text messages (carrier registration takes days); tuning the score with real patients.

## Checkpoints
9:00 check-in · 9:45 contracts (10 min) · 11:00 first call works · 12:30 lunch · 2:30 Tier 1 works (else nobody starts Tier 2) · 4:00–4:45 integrate and fix · 4:45 code freeze · 4:45–5:30 rehearse 3 times, record backup video.

## Demo script (3 min; designer presents and plays caretaker, Coder A plays Grandpa at the tablet, Coder B runs the dashboard)
- 0:00 Hook: "Every other product calls Grandma with a bot. Penny gets her granddaughter to call."
- 0:15 Caretaker view: Grandpa's day, Theo at the top: strength 0.21, no call in 12 days. "Lena also gets a call if Grandpa misses a pill."
- 0:30 Judge scans the QR code as Theo, enters the PIN, records a 5-second "Hi Grandpa." Their circle shows Theo as "Needs a call soon."
- 0:45 Coder B runs the score; the judge's phone shows the nudge, the time window and the brief ("Ask about his watch").
- 0:55 Judge taps Call Grandpa; the tablet shows Theo's photo, plays the judge's hello, answers; they talk ~20 s.
- 1:30 Judge records a 10-second recap; dashboard updates Theo's score, next brief mentions fishing, notepad shows "Theo called," label → "Knows you well."
- 1:55 Face card: Grandpa taps "Give me a hint," then gets it; Theo's half-life goes up 1.2 times; session ends on his strongest card.
- 2:10 Designer calls Grandpa's line as Theo needing money; screener opens with the automated-assistant line, asks for the PIN, call blocked, caretaker alerted.
- 2:35 Close: "ElevenLabs is the voice, Databricks is the memory." Roadmap and business model in one line each.

## Done check (full run works twice in a row on the hotspot, from demo reset)
Today + help button + bottom bar, Theo top of scores · QR → PIN → hello → "Needs a call soon" · score sends nudge + "Ask about his watch" · Call Grandpa rings tablet, primer plays hello, call connects · recap → "fishing" in Maya's brief, notepad shows Theo, label "Knows you well" · hint face card raises Theo's half-life on the dashboard · no-PIN call hears the assistant line, blocked, caretaker's phone rings · "I need help" rings the caretaker's phone. Full wording: docs/status.md.

Source: Overview p.1–3, 12–13, 18–19; Tasks p.1, 7
