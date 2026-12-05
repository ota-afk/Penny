# Penny

Penny keeps a person with Alzheimer's connected to the people they love. Notes for agents and coders: [AGENTS.md](AGENTS.md).

```bash
cp .env.example .env                       # fill in keys; never commit .env
uv venv --python 3.12 backend/.venv && VIRTUAL_ENV=backend/.venv uv pip install -r backend/requirements.txt
cd frontend && npm install && npm run build && cd ..
cd backend && .venv/bin/uvicorn app.main:app --reload --port 8000   # open http://localhost:8000
cd backend && .venv/bin/python -m pytest -q                         # tests
cd frontend && npm run dev                                          # live-reload frontend on :5173
```
