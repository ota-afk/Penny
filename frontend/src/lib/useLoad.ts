import { useEffect, useState } from 'react'

// Load once on mount. error = the request failed (shown on screen, never swallowed).
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    load().then(setData).catch((e: Error) => setError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  return { data, error }
}
