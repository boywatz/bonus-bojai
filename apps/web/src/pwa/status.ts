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
      let generation = 0
      let controlTimer: ReturnType<typeof setTimeout>
      let cancelProbe: (() => void) | undefined
      signal.addEventListener('abort', () => {
        clearTimeout(controlTimer)
        cancelProbe?.()
      })
      function sync() {
        const current = ++generation
        clearTimeout(controlTimer)
        cancelProbe?.()
        const controller = sw.controller
        if (!controller) {
          if (registration.active) controlTimer = setTimeout(unavailable, 750)
          return
        }
        const { port1, port2 } = new MessageChannel()
        // A repair can outlast this limit, so a late answer may still update the status.
        const timeout = setTimeout(() => show(false), 1500)
        function show(ready: boolean) {
          if (!signal.aborted && current === generation) {
            setState(registration.waiting ? 'update' : ready ? 'ready' : 'unavailable')
          }
        }
        function finish(ready: boolean) {
          clearTimeout(timeout)
          port1.close()
          show(ready)
        }
        cancelProbe = () => {
          clearTimeout(timeout)
          port1.close()
        }
        port1.onmessage = (event) => finish(event.data === true)
        controller.postMessage('offline-readiness', [port2])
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
