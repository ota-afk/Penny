# Anthropic Python SDK: recap → topic, mood, next brief

Package: `anthropic` (Context7 `/anthropics/anthropic-sdk-python`; prototype ran 2.17.0). Model: `claude-haiku-5-5`.

## One call that returns JSON
```python
import json
from anthropic import AsyncAnthropic

client = AsyncAnthropic(timeout=15)          # reads ANTHROPIC_API_KEY from the environment

PROMPT = """A family member just called Grandpa (early to middle Alzheimer's). Their recap:
"{recap}"
Reply with JSON only: {{"topic": "<2-5 word topic phrase, never a transcript>",
"mood": "<one word: happy, calm, tired, confused or upset>",
"next_brief": "<one line for the next caller, like 'Ask about his watch'>"}}"""

async def read_recap(recap: str) -> dict | None:
    """None = no key, timeout or unreadable reply; the caller uses a simple fallback."""
    try:
        msg = await client.messages.create(
            model="claude-haiku-5-5", max_tokens=1024,
            messages=[{"role": "user", "content": PROMPT.format(recap=recap)}])
        # The reply can start with a thinking block, so take the first text block by type.
        text = next((b.text for b in msg.content if b.type == "text"), "")
        data = json.loads(text[text.find("{"): text.rfind("}") + 1])
    except Exception as e:                   # never let a brief break a call
        log.warning("Claude recap failed: %s", e)
        return None
    if not isinstance(data, dict) or not {"topic", "mood", "next_brief"} <= data.keys():
        return None
    return {k: str(data[k]).strip() for k in ("topic", "mood", "next_brief")}
```

## Fallback with no key
Topic = the recap's most specific noun phrase, or "the call"; mood = None; brief = "Ask about {topic}." The demo still shows "fishing" if the typed recap contains it.

## Gotchas
- **`max_tokens` too small → no text block:** Haiku 5.5 may think first, and thinking counts toward `max_tokens`. 1024 worked in the prototype; with less, the reply can be cut off before any text.
- **Parse defensively:** cut from the first `{` to the last `}` before `json.loads`, and check the keys; a code fence or a sentence around the JSON is common.
- Use the async client inside FastAPI routes so a slow reply doesn't block other requests; set a timeout.

Source: Context7 /anthropics/anthropic-sdk-python; prototype ~/penny/backend/app/services.py
