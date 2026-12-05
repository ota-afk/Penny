---
paths:
  - "backend/app/calls/**"
  - "frontend/src/lib/penny-call.js"
---
Read docs/calls.md and the twilio and elevenlabs notes in docs/ref/ before changing this code. Contracts: docs/contracts.md §1 (twilio, screener, alerts rows), §2 call module, §4 seed IDs.
Validate Twilio's request signature on every Twilio webhook. The screener never connects a caller to Grandpa.
