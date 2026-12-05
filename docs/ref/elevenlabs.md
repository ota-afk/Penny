# ElevenLabs: screener agent and Speech-to-Text

Package: `elevenlabs` 2.x (Context7 `/elevenlabs/elevenlabs-python`, v2.80; prototype ran 2.81.0).

## Speech-to-Text from an uploaded file (recap, voice face cards)
```python
from elevenlabs.client import AsyncElevenLabs

client = AsyncElevenLabs(api_key=ELEVENLABS_API_KEY)

async def transcribe(audio: bytes, filename: str) -> str | None:
    """None = no key or STT failed; the caller falls back (typed recap, face card buttons)."""
    try:
        res = await client.speech_to_text.convert(model_id=STT_MODEL, file=(filename, audio))
        return res.text
    except Exception as e:
        log.warning("ElevenLabs STT failed: %s", e)
        return None
```
FastAPI side: `async def recap(audio: UploadFile = File(...))`, then `await audio.read()`. Needs `python-multipart`.

## Screener agent (built in the ElevenLabs dashboard, not in code)
1. Create an Agent. **First message**, exactly: "You've reached Grandpa's line. This call is answered by an automated assistant."
2. **System prompt:** take a message (name, reason, callback number); never connect the caller or promise to; never share Grandpa's details; if you hear money, urgency, secrecy or gift cards, call the `flag` tool with category `scam`; doctor or pharmacy → `care team`; otherwise `other`.
3. **Server (webhook) tool `flag`:** POST to `{PUBLIC_URL}/api/screener/flag` (PROPOSED path) with body `{category, caller, summary}` and header `X-Penny-Secret: <SCREENER_SECRET>` (same value in Render; empty → 503, wrong → 401); it writes `screened_calls` and raises the caretaker alert.
4. **Phone:** either import the Twilio number into the agent (Phone Numbers → Twilio: number, Account SID, auth token; SDK: `client.conversational_ai.phone_numbers.create(request={"provider": "twilio", ...})`), or keep the number on our PIN gate and `<Dial>` the agent's number when no PIN is entered (prototype: `ELEVENLABS_AGENT_NUMBER`). The second keeps the PIN gate in our code; pick at 9:45.

## Gotchas
- **STT model id changes:** the prototype read it from `ELEVENLABS_STT_MODEL` (default `scribe_v3`) because ElevenLabs renames models. Check the current id in the dashboard on the day.
- **Free plan:** 15 minutes of agent conversations. Keep rehearsals short; ask for credits at check-in.
- **Phone audio:** if the number is imported into ElevenLabs, ElevenLabs answers every call, so the PIN gate would have to move into the agent. That's why option 2 above exists.

UNVERIFIED (dashboard steps): check the agent and tool screens on the day. The STT call is verified (Context7 + the prototype).
Source: Context7 /elevenlabs/elevenlabs-python; prototype ~/penny/backend/app/services.py
