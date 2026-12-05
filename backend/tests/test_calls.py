"""Twilio token and voice webhook guards (Coder A, 9:45-11:00 block): who gets a token, who may drive calls."""
import pytest
from fastapi.testclient import TestClient
from twilio.request_validator import RequestValidator

from app.data import store
from app.main import app

PUBLIC = "https://penny.example.com"


@pytest.fixture
def client(monkeypatch):
    store.reset()
    monkeypatch.setenv("PUBLIC_URL", PUBLIC)
    monkeypatch.setenv("TWILIO_AUTH_TOKEN", "test-auth-token")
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


def test_voice_dials_client_with_good_signature(client):
    form = {"To": "grandpa"}
    sig = RequestValidator("test-auth-token").compute_signature(PUBLIC + "/twilio/voice", form)
    r = client.post("/twilio/voice", data=form, headers={"X-Twilio-Signature": sig})
    assert r.status_code == 200 and '<Dial answerOnBridge="true"><Client>grandpa</Client></Dial>' in r.text
