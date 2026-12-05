"""Calls (Coder A): tokens, the PIN gate, the call clock, alerts to the caretaker, recap and brief."""
import asyncio

import pytest
from fastapi.testclient import TestClient
from twilio.request_validator import RequestValidator

from app import events, services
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


def test_flag_saves_the_call_and_alerts_on_scam_and_care_team(client, monkeypatch):
    monkeypatch.setenv("SCREENER_SECRET", "test-secret")
    for category, kind in (("scam", "scam"), ("care team", "care_team")):
        body = {"category": category, "caller": "+15550000000", "summary": "left a message"}
        r = client.post("/api/screener/flag", json=body, headers={"X-Penny-Secret": "test-secret"})
        assert r.status_code == 200 and store.STATE["alerts"][-1]["type"] == kind
    assert store.STATE["screened_calls"][-1]["category"] == "care team"


def test_help_button_alerts_only_from_the_tablet(client):
    assert client.post("/api/alerts/help", headers={"X-Penny-Token": "theo"}).status_code == 401
    assert client.post("/api/alerts/help", headers={"X-Penny-Token": "tablet"}).status_code == 200
    assert store.STATE["alerts"][-1]["type"] == "help"


def test_missed_dose_rings_the_caretaker(monkeypatch):
    store.reset()
    rung = []
    monkeypatch.setattr(alerts, "raise_alert", rung.append)
    # Reset at 1 pm, so the 2 pm pill counts; 2:31 pm is past its 30-minute grace.
    store.STATE["now"] = store.STATE["now"].replace(hour=13, minute=0)

    async def tick():
        events.check_schedule(store.STATE["now"].replace(hour=14, minute=31))
        await asyncio.gather(*events.alert_tasks)  # record_alert rings in a background task

    asyncio.run(tick())
    assert [a["type"] for a in rung] == ["missed_dose"]


def test_alert_call_goes_to_the_caretaker_phone(monkeypatch):
    placed = []

    class FakeTwilio:  # stands in for twilio.rest.Client: records calls instead of dialing
        def __init__(self, *_):
            self.calls = self

        def create(self, **call):
            placed.append(call)

    monkeypatch.setattr(alerts, "Client", FakeTwilio)
    monkeypatch.delenv("ROSA_PHONE", raising=False)  # Lena's phone at any hour
    for key, value in {"TWILIO_ACCOUNT_SID": "AC1", "TWILIO_AUTH_TOKEN": "t",
                       "TWILIO_PHONE_NUMBER": "+15550001111", "CARETAKER_PHONE": "+15550002222"}.items():
        monkeypatch.setenv(key, value)
    alerts.raise_alert({"type": "help", "message": "Test <ring>"})
    assert placed[0]["to"] == "+15550002222" and "Test &lt;ring&gt;" in placed[0]["twiml"]


def test_alerts_ring_rosa_only_during_her_shift(monkeypatch):
    store.reset()
    monkeypatch.setenv("CARETAKER_PHONE", "+1555LENA")
    monkeypatch.setenv("ROSA_PHONE", "+1555ROSA")
    real = alerts.datetime
    for hour, phone in ((10, "+1555LENA"), (17, "+1555ROSA"), (22, "+1555LENA")):
        class At(real):  # pins the clock at this hour
            @classmethod
            def now(cls, tz=None, hour=hour):
                return real.now(tz).replace(hour=hour, minute=0)

        monkeypatch.setattr(alerts, "datetime", At)
        assert alerts.on_shift_phone() == phone, hour


def test_face_card_voice_matches_whole_words_only():
    from app.tablet.router import said_name

    maya = {"name": "Maya", "relation": "your granddaughter"}
    lena = {"name": "Lena", "relation": "your daughter"}
    assert said_name("That's Maya!", maya) and said_name("my granddaughter", maya)
    assert not said_name("my granddaughter", lena)


def test_face_card_voice_requires_tablet_before_transcribing(client, monkeypatch):
    transcriptions = []

    async def transcribe(data, filename):
        transcriptions.append(filename)
        return "Theo"

    monkeypatch.setattr(services, "transcribe", transcribe)
    upload = {"files": {"audio": ("recap.webm", b"recorded audio", "audio/webm")}, "data": {"person_id": "theo"}}
    assert client.post("/api/facecards/voice", **upload).status_code == 401
    assert client.post("/api/facecards/voice", headers={"X-Penny-Token": "theo"}, **upload).status_code == 401
    assert transcriptions == []
    response = client.post("/api/facecards/voice", headers={"X-Penny-Token": "tablet"}, **upload)
    assert response.json() == {"matched": True}
    assert transcriptions == ["facecard.webm"]


def test_recap_parses_fenced_json():
    reply = '```json\n{"topic": "fishing", "mood": "happy", "next_brief": "Ask about fishing"}\n```'
    assert services.parse_recap(reply)["topic"] == "fishing"
    assert services.parse_recap("sorry, no") is None


def test_typed_recap_without_keys_finds_fishing(client):
    r = client.post("/api/recap", data={"text": "We talked about fishing."},
                    headers={"X-Penny-Token": "theo"})
    assert r.json() == {"topic": "fishing", "next_brief": "Ask about fishing."}


def test_retrying_a_saved_recap_writes_one_topic_and_one_event(client, monkeypatch):
    from app.family import router as family

    queued = []
    monkeypatch.setattr(family, "queue_databricks", lambda event, row: queued.append(event))
    before = len(store.STATE["topics"])
    form = {"text": "We talked about fishing.", "submission_id": "retry-one"}
    headers = {"X-Penny-Token": "theo"}
    first = client.post("/api/recap", data=form, headers=headers)
    retry = client.post("/api/recap", data=form, headers=headers)
    assert first.is_success and retry.json() == first.json()
    assert len(store.STATE["topics"]) == before + 1
    assert queued == ["recap"]


def test_maya_sees_the_brief_from_theos_recap(client):
    client.post("/api/recap", data={"text": "We talked about fishing."}, headers={"X-Penny-Token": "theo"})
    r = client.get("/api/family/nudge", headers={"X-Penny-Token": "maya"})
    assert r.json() == {"window": None, "brief": "Ask about fishing."}


def test_recap_mood_reaches_the_caretaker(client, monkeypatch):
    async def read_recap(words):
        return {"topic": "fishing", "mood": "happy", "next_brief": "Ask about fishing"}

    monkeypatch.setattr(services, "read_recap", read_recap)
    client.post("/api/recap", data={"text": "We went fishing."}, headers={"X-Penny-Token": "theo"})
    assert client.post("/api/caretaker/session", json={"token": "lena", "pin": "0000"}).is_success
    assert client.get("/api/caretaker/today").json()["mood"] == "happy"


def test_visit_resets_theos_clock_but_not_the_notepad(client):
    before = store.person("theo")["last_call_at"]
    assert client.post("/api/family/visit", headers={"X-Penny-Token": "theo"}).json() == {"ok": True}
    assert store.person("theo")["last_call_at"] > before
    assert not any(c["person_id"] == "theo" for c in store.STATE["calls_today"])


def test_circle_returns_the_callers_own_card(client):
    assert client.get("/api/family/circle", headers={"X-Penny-Token": "theo"}).json()["me"]["id"] == "theo"
    assert client.get("/api/family/circle").json()["me"] is None


def test_tier_one_demo_cycle(client, monkeypatch, tmp_path):
    from app import events
    from app.caretaker import router as caretaker
    from app.data import databricks
    from contextlib import contextmanager
    from unittest.mock import Mock

    cur = Mock()

    @contextmanager
    def cursor():
        yield cur

    monkeypatch.setattr(databricks, "cursor", cursor)
    monkeypatch.setattr(caretaker, "UPLOADS", tmp_path)
    login = {"token": "lena", "pin": store.person("lena")["pin"]}
    assert client.post("/api/caretaker/session", json=login).is_success
    for _ in range(2):
        assert client.post("/api/demo/reset").is_success
        today = client.get("/api/caretaker/today").json()
        assert today["scores"][0]["id"] == "theo"
        item = client.get("/api/schedule").json()["items"][0]
        path = f"/api/schedule/{item['id']}/recording"
        assert client.post(path, files={"audio": ("voice.webm", b"demo", "audio/webm")}).is_success
        queued = []
        with monkeypatch.context() as patch:
            patch.setattr(events, "listeners", {object(): ("tablet", False)})
            patch.setattr(events, "broadcast", lambda name, data: queued.append((name, data)))
            assert client.post(f"/api/tablet/remind/{item['id']}").is_success
        assert queued[0][0] == "reminder" and queued[0][1]["reminder_audio_url"].startswith("/uploads/reminders/")
        signed(client, "/twilio/status?person=theo", {"CallSid": "demo", "DialCallStatus": "completed"})
        with monkeypatch.context() as patch:
            from app.family import router as family
            patch.setattr(family, "queue_databricks", databricks.append_event)
            result = client.post("/api/recap", data={"text": "We talked about fishing."},
                                 headers={"X-Penny-Token": "theo"})
            assert result.is_success
        assert any("penny.demo.recaps" in args.args[0] for args in cur.execute.call_args_list)
        assert any("penny.demo.topics" in args.args[0] for args in cur.execute.call_args_list)
        circle = client.get("/api/family/circle", headers={"X-Penny-Token": "maya"}).json()
        assert "fishing" in client.get("/api/family/nudge", headers={"X-Penny-Token": "maya"}).json()["brief"]
        assert next(p for p in circle["people"] if p["id"] == "theo")["status_label"] == "Knows you well"
        assert any(c["topic"] == "fishing" for c in client.get("/api/tablet/notepad").json()["entries"])
        old = store.person("theo")["half_life"]
        assert client.post("/api/facecards/result", json={"person_id": "theo", "result": "cued"},
                           headers={"X-Penny-Token": "tablet"}).is_success
        assert store.person("theo")["half_life"] > old
