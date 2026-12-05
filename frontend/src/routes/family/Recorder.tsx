// Short voice recorder (Coder A): the 5-second greeting and the 10-second recap.
import { useEffect, useRef, useState } from 'react'

export default function Recorder({ label, seconds, onDone, onBusyChange, disabled }: {
  label: string; seconds: number; onDone: (audio: Blob, signal: AbortSignal) => Promise<string | void>
  onBusyChange?: (busy: boolean) => void; disabled?: boolean
}) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording' | 'sending'>('idle')
  const [message, setMessage] = useState('')
  const recorder = useRef<MediaRecorder | null>(null)
  const pending = useRef<AbortController | null>(null)

  useEffect(() => () => {
    if (!pending.current) return
    pending.current.abort()
    pending.current = null
    onBusyChange?.(false)
  }, [onBusyChange])

  async function start() {
    if (pending.current) return
    const operation = new AbortController()
    const { signal } = operation
    pending.current = operation
    onBusyChange?.(true)
    setState('starting')
    setMessage('')
    let stream: MediaStream | undefined
    const releaseMic = () => stream?.getTracks().forEach((track) => track.stop())
    const finish = () => {
      if (signal.aborted) return
      pending.current = null
      setState('idle')
      onBusyChange?.(false)
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      if (signal.aborted) { releaseMic(); return }
      const rec = new MediaRecorder(stream)  // iPhone records mp4, others webm; the server takes both
      const parts: Blob[] = []
      rec.start()
      const stop = () => { if (rec.state === 'recording') rec.stop() }
      const timer = window.setTimeout(stop, seconds * 1000)
      signal.addEventListener('abort', () => {
        rec.onstop = null
        window.clearTimeout(timer)
        stop()
        releaseMic()
      }, { once: true })
      rec.ondataavailable = (e) => parts.push(e.data)
      rec.onerror = (error) => {
        if (signal.aborted) return
        rec.onstop = null
        window.clearTimeout(timer)
        releaseMic()
        console.warn('recorder: recording interrupted', error)
        setMessage('The recording stopped. Try again.')
        finish()
      }
      rec.onstop = () => {
        window.clearTimeout(timer)
        releaseMic()
        setState('sending')
        onDone(new Blob(parts, { type: rec.mimeType }), signal)
          .then((reply) => { if (!signal.aborted) setMessage(reply ?? 'Saved. Thank you!') })
          .catch(() => { if (!signal.aborted) setMessage('That didn’t go through. Try again.') })
          .finally(finish)
      }
      recorder.current = rec
      setState('recording')
    } catch (e) {
      releaseMic()
      if (signal.aborted) return
      console.warn('recorder: no microphone', e)
      setMessage('Allow the microphone, then try again.')
      finish()
    }
  }

  return (
    <div className="space-y-1">
      <button className="min-h-14 rounded-2xl bg-white px-6 text-xl font-semibold ring-2 ring-penny-outline"
        disabled={disabled || state === 'starting' || state === 'sending'}
        onClick={() => {
          if (state === 'idle') void start()
          if (recorder.current?.state === 'recording' && state === 'recording') recorder.current.stop()
        }}>
        {state === 'recording' ? 'Stop' : state === 'sending' ? 'Sending…' : state === 'starting' ? 'Opening microphone…' : `${label} (${seconds} s)`}
      </button>
      {message && <p role="status">{message}</p>}
    </div>
  )
}
