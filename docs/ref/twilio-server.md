# Twilio server side (Python)

Package: `twilio` 9.x (Context7 `/twilio/twilio-python`; prototype ran 9.14.0).

## Access token for the browser Device
```python
from twilio.jwt.access_token import AccessToken
from twilio.jwt.access_token.grants import VoiceGrant

token = AccessToken(TWILIO_ACCOUNT_SID, TWILIO_API_KEY, TWILIO_API_SECRET, identity="grandpa", ttl=3600)
token.add_grant(VoiceGrant(outgoing_application_sid=TWILIO_TWIML_APP_SID, incoming_allow=True))
jwt = token.to_jwt()
```

## TwiML App voice webhook: browser call dials the tablet client
```python
from fastapi import Request, Response
def twiml(body: str) -> Response:
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><Response>{body}</Response>', media_type="application/xml")
@router.post("/twilio/voice")
async def voice(request: Request):
    form = await request.form()                      # Twilio posts form fields, not JSON
    to = form.get("To") or "grandpa"                 # from device.connect({params: {To}})
    return twiml(f'<Dial action="/twilio/status"><Client>{to}</Client></Dial>')
```

## PIN gate on Grandpa's number with `<Gather>`
```python
return twiml('<Say>You\'ve reached Grandpa\'s line.</Say>'
             '<Gather numDigits="4" action="/twilio/pin" timeout="6"><Say>Enter your PIN.</Say></Gather>'
             '<Redirect>/twilio/screen</Redirect>')        # no digits -> screener (PROPOSED paths)
# /twilio/pin reads form["Digits"]; right PIN -> <Dial action="/twilio/status"><Client>grandpa</Client></Dial>
```

## Status callback
`<Dial action="...">` posts when the dialed leg ends; read `DialCallStatus` (`completed` = they talked; `busy`, `no-answer`, `failed`, `canceled` = no talk, so don't reset the clock). Return TwiML (e.g. `<Hangup/>`).

## Validate Twilio's signature on every webhook
```python
from twilio.request_validator import RequestValidator
async def check_twilio(request: Request) -> None:
    form = dict(await request.form())
    url = f"{PUBLIC_URL}{request.url.path}" + (f"?{request.url.query}" if request.url.query else "")
    if not RequestValidator(TWILIO_AUTH_TOKEN).validate(url, form, request.headers.get("X-Twilio-Signature", "")):
        raise HTTPException(403, "bad Twilio signature")
```

## Outbound alert call with `<Say>`
```python
from twilio.rest import Client
from xml.sax.saxutils import escape
Client(TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN).calls.create(
    to=caretaker_phone, from_=TWILIO_PHONE_NUMBER,
    twiml=f"<Response><Say>{escape(message)}</Say><Pause length=\"1\"/><Say>{escape(message)}</Say></Response>")
```

## Gotchas
- **Signature URL must be the public one:** behind Render the app sees `http://` and an internal host. Build the URL from `PUBLIC_URL` (the exact URL set in the Twilio console), including the query string, or every request fails validation.
- **Escape anything spoken:** text inside `<Say>` is XML. Use `escape()` on names and messages.
Source: Context7 /twilio/twilio-python (RequestValidator); prototype ~/penny/backend/app/services.py, main.py
