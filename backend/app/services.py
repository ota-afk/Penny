"""Outside AI services for the recap (Coder A, 1:00 block): ElevenLabs speech-to-text and Claude.

Both return None without a key or on failure, so the recap still works with typed text and a fallback.
Notes: docs/ref/elevenlabs.md and docs/ref/anthropic.md.
"""
import json
import logging
import os
import re

from anthropic import AsyncAnthropic
from elevenlabs.client import AsyncElevenLabs

log = logging.getLogger(__name__)

PROMPT = """A family member just called Grandpa (early to middle Alzheimer's). Their recap:
"{recap}"
Reply with JSON only: {{"topic": "<2-5 word topic phrase, never a transcript>",
"mood": "<one word: happy, calm, tired, confused or upset>",
"next_brief": "<one line for the next caller, like 'Ask about his watch'>"}}"""


async def transcribe(audio: bytes, filename: str) -> str | None:
    """None = no key or speech-to-text failed; the caller asks for a typed recap instead."""
    key = os.getenv("ELEVENLABS_API_KEY")
    if not key:
        return None
    try:
        res = await AsyncElevenLabs(api_key=key).speech_to_text.convert(
            model_id=os.getenv("ELEVENLABS_STT_MODEL") or "scribe_v3", file=(filename, audio))
        return res.text.strip() or None
    except Exception as e:  # boundary: any SDK or network error means "no transcript"
        log.warning("ElevenLabs STT failed: %s", e)
        return None


def parse_recap(reply: str) -> dict | None:
    """Pull the JSON out of Claude's reply (it may sit in a code fence). None = unreadable."""
    try:
        data = json.loads(reply[reply.find("{"): reply.rfind("}") + 1])
    except ValueError:
        return None
    if not isinstance(data, dict) or not {"topic", "mood", "next_brief"} <= data.keys():
        return None
    return {k: str(data[k]).strip() for k in ("topic", "mood", "next_brief")}


def fallback_recap(recap: str) -> dict:
    """No Claude: take the words after "about" as the topic, else "the call"."""
    found = re.search(r"\babout ([\w' ]+?)(?=[.,!?;]| and |$)", recap, re.IGNORECASE)
    topic = " ".join(found.group(1).split()[:5]) if found else "the call"
    return {"topic": topic, "mood": None, "next_brief": f"Ask about {topic}."}


async def read_recap(recap: str) -> dict:
    """Topic, mood and next brief from Claude, or the fallback."""
    if os.getenv("ANTHROPIC_API_KEY"):
        try:
            msg = await AsyncAnthropic(timeout=15).messages.create(
                model=os.getenv("CLAUDE_MODEL") or "claude-haiku-5-5", max_tokens=1024,
                messages=[{"role": "user", "content": PROMPT.format(recap=recap)}])
            # The reply can start with a thinking block, so take the first text block by type.
            data = parse_recap(next((b.text for b in msg.content if b.type == "text"), ""))
            if data:
                return data
            log.warning("Claude recap reply was unreadable.")
        except Exception as e:  # never let a brief break the recap
            log.warning("Claude recap failed: %s", e)
    return fallback_recap(recap)
