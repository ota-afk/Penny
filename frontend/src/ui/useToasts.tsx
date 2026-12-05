import { useCallback, useEffect, useRef, useState } from 'react'

export function useToasts() {
  const [toasts, setToasts] = useState<{ id: number; message: string; alert: boolean }[]>([])
  const timers = useRef(new Map<number, number>())
  const next = useRef(0)
  const notify = useCallback((message: string, alert = false) => {
    if (!message) return
    const id = ++next.current
    setToasts((items) => [...items.slice(-3), { id, message, alert }])
    timers.current.set(id, window.setTimeout(() => {
      setToasts((items) => items.filter((item) => item.id !== id))
      timers.current.delete(id)
    }, 5500))
  }, [])
  useEffect(() => {
    const pending = timers.current
    return () => { pending.forEach((timer) => window.clearTimeout(timer)); pending.clear() }
  }, [])
  return { notify, stack: <div aria-live="polite" aria-atomic="false" className="pointer-events-none fixed bottom-5 right-5 z-50 grid w-[min(22rem,calc(100vw-2.5rem))] gap-2">
    {toasts.map((toast) => <p key={toast.id} className={'penny-enter rounded-xl border px-4 py-3 text-sm shadow-md ' + (toast.alert ? 'border-penny-pink bg-penny-blush' : 'border-[#d6c9ae] bg-penny-cream')}>{toast.message}</p>)}
  </div> }
}
