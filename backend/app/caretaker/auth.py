"""PIN-backed caretaker session for the demo."""
from hmac import compare_digest
from secrets import token_urlsafe

from fastapi import Cookie, HTTPException
from pydantic import BaseModel

from app.data import store

SESSION_COOKIE = "penny_caretaker"
sessions: dict[str, str] = {}


class SignIn(BaseModel):
    token: str
    pin: str


def sign_in(body: SignIn) -> str:
    person = store.person(body.token)
    if not person or person["role"] != "caretaker" or not compare_digest(
        body.pin.encode(), person.get("pin", "").encode()
    ):
        raise HTTPException(401, "That PIN doesn't match the caretaker link.")
    session = token_urlsafe(32)
    sessions[session] = person["id"]
    return session


def require_caretaker(penny_caretaker: str | None = Cookie(default=None)) -> str:
    person = store.person(sessions.get(penny_caretaker or "", ""))
    if not person or person["role"] != "caretaker":
        raise HTTPException(401, "Sign in as a caretaker.")
    return person["id"]
