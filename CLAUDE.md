@AGENTS.md

## Claude Code only
- Find code with the Explore subagent; run tests and builds with the test-runner subagent.
- Model is picked at session start; change effort, not model. One fresh chat per time block, not per task.
- Raise effort with `/effort high` only for penny-call.js and the Twilio token flow; everything else at the session's default effort.
- Library questions: check docs/ref/ first, then Context7, never guess an API.
- /codex:review once, during the 4:00 integration. No /ponytail-audit today.
