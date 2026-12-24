import { useEffect, useState } from 'react'

type ShellState = 'checking' | 'ready' | 'update' | 'unavailable'
export function useShell() {
  const [state, setState] = useState<ShellState>('checking')
  const [online, setOnline] = useState(navigator.onLine)
  useEffect(() => {
    const events = new AbortController()
    const { signal } = events
    const connection = () => setOnline(navigator.onLine)
    window.addEventListener('online', connection, { signal })
    window.addEventListener('offline', connection, { signal })
    const unavailable = () => {
      if (!signal.aborted) setState('unavailable')
    }
    async function connect() {
      if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return unavailable()
      const sw = navigator.serviceWorker
      const registration = await sw.register('/sw.js', { scope: '/' })
      if (signal.aborted) return
      function sync() {
        if (!registration.active) return
        if (!sw.controller) {
          unavailable()
          return
        }
        setState(registration.waiting ? 'update' : 'ready')
      }
      const watch = () => {
        const worker = registration.installing
        worker?.addEventListener(
          'statechange',
          () => {
            if (worker.state === 'redundant' && !sw.controller) unavailable()
            else sync()
          },
          { signal },
        )
      }
      registration.addEventListener('updatefound', watch, { signal })
      sw.addEventListener('controllerchange', sync, { signal })
      watch()
      sync()
    }
    void connect().catch(unavailable)
    return () => events.abort()
  }, [])
  return { state, online }
}
