// Short voice recorder (Coder A): the 5-second greeting and the 10-second recap.
import { useRef, useState } from 'react'

export default function Recorder({ label, seconds, onDone }: {
  label: string; seconds: number; onDone: (audio: Blob) => Promise<void>
}) {
  const [state, setState] = useState<'idle' | 'recording' | 'sending'>('idle')
  const [message, setMessage] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)  // null = not recording

  async function start() {
    setMessage('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const rec = new MediaRecorder(stream)  // iPhone records mp4, others webm; the server takes both
      const parts: Blob[] = []
      const timer = window.setTimeout(() => rec.stop(), seconds * 1000)
      rec.ondataavailable = (e) => parts.push(e.data)
      rec.onstop = () => {
        window.clearTimeout(timer)
        stream.getTracks().forEach((t) => t.stop())  // turns the mic light off
        setState('sending')
        onDone(new Blob(parts, { type: rec.mimeType }))
          .then(() => setMessage('Saved. Thank you!'))
          .catch(() => setMessage('That didn’t go through. Try again.'))
          .finally(() => setState('idle'))
      }
      recorder.current = rec
      rec.start()
      setState('recording')
    } catch (e) {
      console.warn('recorder: no microphone', e)
      setMessage('Allow the microphone, then try again.')
    }
  }

  return (
    <div className="space-y-1">
      <button className="min-h-14 rounded-2xl bg-white px-6 text-xl font-semibold ring-2 ring-penny-outline"
        disabled={state === 'sending'}
        onClick={() => (state === 'recording' ? recorder.current?.stop() : void start())}>
        {state === 'recording' ? 'Stop' : state === 'sending' ? 'Sending…' : `${label} (${seconds} s)`}
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  )
}
