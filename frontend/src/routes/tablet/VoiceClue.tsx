import { useEffect, useRef, useState } from 'react'
import type { PersonPage } from '../../lib/api'

export default function VoiceClue({ personId }: { personId: string }) {
  const player = useRef<HTMLAudioElement | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'playing' | 'unavailable'>('loading')

  useEffect(() => {
    const request = new AbortController()
    const audio = new Audio()
    const playing = () => setState('playing')
    const stopped = () => setState((current) => current === 'unavailable' ? current : 'ready')
    const unavailable = () => setState('unavailable')
    audio.addEventListener('playing', playing)
    audio.addEventListener('ended', stopped)
    audio.addEventListener('pause', stopped)
    audio.addEventListener('error', unavailable)

    async function loadClue() {
      try {
        const response = await fetch(`/api/tablet/person/${encodeURIComponent(personId)}`, {
          signal: request.signal, headers: { 'X-Penny-Token': 'tablet' },
        })
        if (!response.ok) throw new Error()
        const profile: PersonPage = await response.json()
        const bundledClue = `/voices/${encodeURIComponent(personId)}.mp3`
        const bundled = await fetch(bundledClue, {
          headers: { Range: 'bytes=0-0' }, signal: request.signal,
        }).catch(() => undefined)
        void bundled?.body?.cancel().catch(() => {})
        if (request.signal.aborted) return
        // Penny's SPA fallback can return HTML for an unbundled clip.
        const source = bundled?.ok && bundled.headers.get('Content-Type')?.startsWith('audio/')
          ? bundledClue : profile.greeting_url
        if (!source) {
          unavailable()
          return
        }
        audio.src = source
        player.current = audio
        setState('ready')
        try { await audio.play() } catch (error) {
          if (!request.signal.aborted && error instanceof DOMException && error.name === 'NotSupportedError') unavailable()
          // Some browsers require a fresh tap before playing each recording.
        }
      } catch {
        if (!request.signal.aborted) unavailable()
      }
    }
    void loadClue()

    return () => {
      request.abort()
      player.current = null
      audio.removeEventListener('playing', playing)
      audio.removeEventListener('ended', stopped)
      audio.removeEventListener('pause', stopped)
      audio.removeEventListener('error', unavailable)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
  }, [personId])

  if (state === 'loading') return null
  if (state === 'unavailable') return <p className="text-lg text-stone-700">No voice clue for this card.</p>
  return <button type="button" className="min-h-14 rounded-xl border-2 border-[#d6c9ae] bg-penny-cream px-5 py-2 text-xl font-bold focus-visible:outline-2 focus-visible:outline-offset-2"
    onClick={() => {
      const audio = player.current
      if (!audio) return
      if (!audio.paused) audio.pause()
      else {
        audio.currentTime = 0
        void audio.play().catch(() => setState('unavailable'))
      }
    }}>{state === 'playing' ? 'Stop voice clue' : 'Play voice clue'}</button>
}
