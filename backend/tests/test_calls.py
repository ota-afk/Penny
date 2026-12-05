"""Calls (Coder A): who gets a token, who may drive calls, the PIN gate, the call clock and recap parsing."""
import pytest
from fastapi.testclient import TestClient
from twilio.request_validator import RequestValidator

from app import services
from app.calls import alerts
from app.data import store
from app.main import app

PUBLIC = "https://penny.example.com"


@pytest.fixture
def client(monkeypatch):
    store.reset()
    monkeypatch.setenv("PUBLIC_URL", PUBLIC)
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "test-auth-token")
    # main.py loads .env: never ring a real phone or call a real AI service from a test.
    monkeypatch.setattr(alerts, "raise_alert", lambda alert: None)
    for key in ("ELEVENLABS_AGENT_NUMBER", "ANTHROPIC_API_KEY", "ELEVENLABS_API_KEY"):
        monkeypatch.delenv(key, raising=False)
    return TestClient(app)


def test_token_is_503_without_twilio_keys(client, monkeypatch):
    monkeypatch.delenv("TWILIO_API_SECRET", raising=False)
    assert client.get("/api/twilio/token", headers={"X-Penny-Token": "theo"}).status_code == 503


def test_token_rejects_unknown_and_grandpa_tokens(client):
    for bad in ("", "nobody", "grandpa"):
        assert client.get("/api/twilio/token", headers={"X-Penny-Token": bad}).status_code == 401, bad


def test_token_maps_tablet_to_grandpa(client, monkeypatch):
    for k in ("TWILIO_ACCOUNT_SID", "TWILIO_API_KEY", "TWILIO_API_SECRET", "TWILIO_TWIML_APP_SID"):
        monkeypatch.setenv(k, "test-" + k)
    r = client.get("/api/twilio/token", headers={"X-Penny-Token": "tablet"})
    assert r.status_code == 200 and r.json()["identity"] == "grandpa"


def test_voice_rejects_bad_signature(client):
    r = client.post("/twilio/voice", data={"To": "grandpa"}, headers={"X-Twilio-Signature": "fake"})
    assert r.status_code == 403


def signed(client, path, form):
    sig = RequestValidator("test-auth-token").compute_signature(PUBLIC + path, form)
    return client.post(path, data=form, headers={"X-Twilio-Signature": sig})


def test_voice_dials_client_with_good_signature(client):
    r = signed(client, "/twilio/voice", {"To": "grandpa", "From": "client:theo"})
    assert r.status_code == 200 and "<Client>grandpa</Client>" in r.text
    assert 'action="/twilio/status?person=theo"' in r.text


def test_right_pin_rings_grandpa_and_wrong_pin_goes_to_screener(client):
    right = signed(client, "/twilio/pin", {"Digits": store.person("theo")["pin"]})
    assert "<Client>grandpa</Client>" in right.text and 'callerId="client:theo"' in right.text
    wrong = signed(client, "/twilio/pin", {"Digits": "9999"})
    assert "<Client>" not in wrong.text and "/twilio/screen" in wrong.text


def test_screener_never_dials_grandpa(client):
    r = signed(client, "/twilio/screen", {"From": "+15550000000"})
    assert "automated assistant" in r.text and "<Client>" not in r.text
    assert store.STATE["alerts"][-1]["type"] == "scam"


def test_only_a_completed_call_resets_the_clock(client):
    path = "/twilio/status?person=theo"
    before = store.person("theo")["last_call_at"]
    signed(client, path, {"CallSid": "CA1", "DialCallStatus": "no-answer"})
    assert store.person("theo")["last_call_at"] == before
    signed(client, path, {"CallSid": "CA2", "DialCallStatus": "completed"})
    assert store.person("theo")["last_call_at"] > before


def test_flag_needs_the_secret(client, monkeypatch):
    monkeypatch.setenv("SCREENER_SECRET", "test-secret")
    body = {"category": "scam", "summary": "wants gift cards"}
    assert client.post("/api/screener/flag", json=body).status_code == 401


def test_recap_parses_fenced_json():
    reply = '```json\n{"topic": "fishing", "mood": "happy", "next_brief": "Ask about fishing"}\n```'
    assert services.parse_recap(reply)["topic"] == "fishing"
    assert services.parse_recap("sorry, no") is None


def test_typed_recap_without_keys_finds_fishing(client):
    r = client.post("/api/recap", data={"text": "We talked about fishing."},
                    headers={"X-Penny-Token": "theo"})
    assert r.json() == {"topic": "fishing", "next_brief": "Ask about fishing."}
