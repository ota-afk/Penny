# Grandpa's tablet (mostly Coder B)

Device: Samsung Galaxy Tab S10 FE+, Penny installed from Chrome and pinned. Always open, no login. Penny waves and says hi on startup. If Chrome blocks playback, tap "Hear Penny say hi" on the welcome screen.

## The 10 design rules (every screen Grandpa sees)
1. One thing per screen. One question or one action, never two.
2. Big. Body text around 28 px or larger, buttons around 80 px tall, faces shown large (test on the tablet).
3. High contrast. Plain background, dark text, no small grey text.
4. Nothing to navigate. No menus, scrolling, swiping, hidden gestures, or timers that rush him. The bottom bar has two big labeled buttons, "Today" and "My family." The "Who called today?" card on Today opens the notepad.
5. Same layout every time. Date and time at the top, the main thing in the middle, the help button in the same corner.
6. Words and faces, not icons. "Call Theo" with Theo's photo, never a phone symbol alone.
7. Kind wording. Never "wrong" or "failed." After a miss: "This is Theo, your grandson."
8. No scores for Grandpa. He never sees a score, percentage or chart.
9. Sound and text together. Every reminder and primer plays audio and shows the same words, loud by default.
10. "I need help" is always on screen. Same spot, large. One tap calls the caretaker's phone through Twilio and alerts the dashboard.

## Screens
- **Startup greeting:** Penny waves, says "Hi, Grandpa!", and fades into the welcome screen. The bundled clip was synthesized with [Piper's LJ Speech voice](https://huggingface.co/rhasspy/piper-voices/blob/main/en/en_US/ljspeech/high/MODEL_CARD).
- **Today timeline** with the help button and bottom bar; reminders at their time. A 30-second ping keeps Render awake.
- **Med reminder:** pill photo, short name, big Done button; plays the caretaker's recorded reminder. The Done button is Grandpa's own report, not proof he took the pill. Penny never suggests or changes doses.
- **Incoming call and primer (Coder A may build this):** primer for 5 seconds, then answer, using `penny-call.js`. Shows the caller's big photo, name and relation, topic line; plays the caller's own greeting. Calls answer automatically.
- **Face card:** photo, "Who is this?", buttons "I know," "Give me a hint," "Show me"; after "I know" or a hint, the name appears and he taps "I got it" or "Not quite." Taps map to free, cued or miss and post to `POST /api/facecards/result`.
  - PROPOSED — confirm at 9:45: "I know" → "I got it" = free; hint → "I got it" = cued; "Not quite" or "Show me" = miss.
- **Gentle miss:** show the name, relation and one happy memory ("Theo, your grandson, loves fishing with you"). At most 3 cards a session, once a day at a time the caretaker picks, always ending on his strongest card. Needs a face card session item in `schedule_items`, a memory line per person in `people`, ordering logic in `/api/facecards/next`. [decided Fri] Rosa is a face card.
- **Family tree "My family":** a printed family tree in a frame, thin warm branch lines and framed photos, no cartoon leaves. Grandpa's photo at the top labeled "You"; his children Lena and Sam below; grandchildren under their parent (Maya under Lena, Theo under Sam). Each person: big photo, first name and relation ("Theo, your grandson"). Approved contacts only, about 10 at most, no scrolling, no memory colors. `GET /api/tablet/tree`.
- **Person page:** big photo and relation, their greeting plays, "Things you talk about" (up to 5 topics, newest first), "Last called: Tuesday" (a day name, not a count), big "Call Theo" and "Back to family" buttons. `GET /api/tablet/person/{id}`. "My family" also replaces the People screen from gap 1 (Grandpa can't call out).
- **Notepad "Calls today":** lined notepad by the phone: off-white paper, faint blue lines, handwriting-style font for entries, big print for everything else. One entry per call today, newest first, at most 4, no scrolling: caller's photo, "Sam called at 10:15 am," and "You talked about your watch." No calls: "No calls yet today." Tap an entry: plays that person's greeting and offers a big "Call Sam" button. `GET /api/tablet/notepad`. Read-only in Tier 1 (Coder A builds it).
- **Recall moment** (roadmap in the PDFs; [decided Fri] the prototype built it, keep it): 7:00 pm "Who called you today?" with 3 photo buttons (today's callers plus 1 or 2 who didn't) and "I don't remember." Right: "Yes! Sam called at 10:15. You talked about your watch." Else: "Sam called you at 10:15, your son. You talked about your watch." Logs to `recall_results` via `POST /api/tablet/recall`; not counted in the score.

## Designer screens (9:00–10:30)
Startup greeting · Today timeline with help button and bottom bar · med reminder · call primer · face card · gentle miss · family tree and person page · notepad.

## Tier 2 on the tablet
- Item 1 (Coder B): after "Who is this?", record up to 5 seconds and send it to `POST /api/facecards/voice`; the three buttons stay as the fallback.
- Item 4 (Coder B): evening prompt "Who visited today?" with photo buttons. [decided Fri] reuse the recall screen.
- Item 8: music before calls, a royalty-free track plays briefly in the primer.

## Time blocks (Coder B)
11:00–12:30 tablet: install from Chrome, startup greeting, bottom bar, "I need help" (calls Coder A's alert endpoint), Today and reminders, incoming call primer. 1:00–2:30: face cards, nudge, family tree and person page.
Saturday morning: tablet volume at max; play a primer and a reminder in the noisy room.

Source: Overview p.3–5, 20, 24–25; Tasks p.3, 6
