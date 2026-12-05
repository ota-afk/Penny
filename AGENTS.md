# Penny: hackathon repo

## Read this first
- Never open the PDFs in docs/source/. Use the notes:
  docs/overview.md (the whole picture), docs/contracts.md (API, call module, events, seed IDs),
  and only the one slice for your task: docs/calls.md, docs/family.md, docs/tablet.md,
  docs/data-score.md, docs/caretaker.md. Library notes are in docs/ref/.
- docs/status.md is the shared checklist. Tick items when they work, and add a 2-line Log entry when a block ends.

## Hackathon mode (on until 4:45 pm Saturday)
- Demo first: get the Tier 1 flow working end to end before any polish. No Tier 2 until the 2:30 check passes.
- Build against the mock (VITE_USE_MOCK=true) until the real endpoint works. Don't change docs/contracts.md without telling both coders.
- Test only the core logic (score, PIN gate, recap parsing); skip tests for UI and glue.
- Hardcode or mock anything the demo doesn't show.
- Read every key from .env. Never commit keys or print them.
- Keep main runnable. Commit after each working step with a short message.
- Stuck on the same thing after two attempts: stop and say so, don't keep guessing.
- No new dependencies unless the task can't be done without one.
- Code freeze at 4:45 pm: after that, only fixes for the demo.

## Who owns what
- CoderA: backend/app/calls/, backend/app/family/, frontend/src/lib/penny-call.js, frontend/src/routes/family/, plus the tablet's incoming call and primer.
- Coder B: backend/app/data/, backend/app/score/, backend/app/tablet/, backend/app/caretaker/, backend/app/events.py, frontend/src/routes/tablet/, frontend/src/routes/caretaker/.
- Shared (change only with both coders agreeing): docs/contracts.md, frontend/src/lib/api.ts, backend/app/data/seed.json.
- Don't edit the other coder's folders unless the task says so.

## Commands
Run from the repo root unless a line says `cd`. First time: `cp .env.example .env` (VITE_USE_MOCK=true until the real endpoints work).
- Install backend: `uv venv --python 3.12 backend/.venv && VIRTUAL_ENV=backend/.venv uv pip install -r backend/requirements.txt`
- Install frontend: `cd frontend && npm install`
- Run backend: `cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000`
- Run frontend: `cd frontend && npm run dev` (proxies /api and /twilio to :8000)
- Build frontend: `cd frontend && npm run build` (then the backend serves it at http://localhost:8000)
- Test: `cd backend && .venv/bin/python -m pytest -q`
- Lint frontend: `cd frontend && npm run lint`
- Databricks seed: `cd backend && .venv/bin/python -m app.data.seed_sql > ../databricks/seed.sql`, then in the SQL editor run `databricks/setup.sql`, then `databricks/seed.sql`
