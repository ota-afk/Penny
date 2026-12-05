import { useEffect, useState } from 'react'
import './penny-bird.css'

type Mood = 'idle' | 'wave' | 'flap' | 'happy' | 'talk' | 'worried' | 'sleepy'

function Layer({ name, className = '' }: { name: string; className?: string }) {
  return <img className={'penny-bird-layer ' + className} src={`/bird/${name}.webp`} alt="" draggable={false} />
}

export default function PennyBird({ mood = 'idle', className = '', talking }: { mood?: Mood; className?: string; talking?: boolean }) {
  const [speaking, setSpeaking] = useState(false)
  useEffect(() => {
    if (mood !== 'talk') return
    const update = (event: Event) => setSpeaking((event as CustomEvent<boolean>).detail === true)
    window.addEventListener('penny-speaking', update)
    return () => window.removeEventListener('penny-speaking', update)
  }, [mood])

  const happyEyes = mood === 'wave' || mood === 'happy' || mood === 'sleepy'
  return (
    <div aria-hidden="true" className={'penny-bird ' + className} data-mood={mood} data-speaking={talking ?? (mood === 'talk' && speaking)}>
      <div className="penny-bird-puppet">
        <div className="penny-bird-wing">
          {mood !== 'wave' && <Layer name="wing-down" className="penny-wing-down" />}
          {(mood === 'wave' || mood === 'flap') && <Layer name="wing-raised" className="penny-wing-raised" />}
        </div>
        <Layer name="tail" />
        <Layer name="foot-l" />
        <Layer name="foot-r" />
        <Layer name="body" />
        <div className="penny-bird-head">
          <Layer name="crest" />
          <Layer name="head" />
          {!happyEyes && <Layer name="eyes-open" className="penny-eyes-open" />}
          <Layer name="eyes-happy" className={happyEyes ? '' : 'penny-blink'} />
          {mood === 'worried' && <Layer name="brows-worried" />}
          <Layer name="beak" className="penny-beak-closed" />
          {(mood === 'talk' || talking) && <Layer name="beak-open" className="penny-beak-open" />}
          {mood === 'worried' ? <Layer name="sweat" /> : <Layer name="blush" />}
        </div>
        <Layer name="wing-side" />
      </div>
    </div>
  )
}
