import { setCacheNameDetails, clientsClaim } from 'workbox-core'
import { precache, matchPrecache } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'

declare const self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<{ url: string; revision: string | null }>
}
setCacheNameDetails({ prefix: 'bonusbojai' })
const entries = self.__WB_MANIFEST
const paths = new Set(
  entries.map((entry) => {
    const url = typeof entry === 'string' ? entry : entry.url
    const asset = new URL(url, self.location.origin)
    if (
      asset.origin !== self.location.origin ||
      asset.search ||
      asset.hash ||
      !/^\/(?:index\.html|manifest\.webmanifest|assets\/[\w.-]+\.(?:css|js)|icons\/(?:180|192|512)\.png)$/.test(
        asset.pathname,
      )
    )
      throw new Error('Unexpected application asset')
    return asset.pathname
  }),
)
precache(entries)
clientsClaim()
// No skipWaiting. An installed update waits for the previous clients to close.
const key = (path: string) => (path === '/' ? '/index.html' : path)
registerRoute(
  ({ url, request }) =>
    request.method === 'GET' &&
    url.origin === self.location.origin &&
    !url.search &&
    paths.has(key(url.pathname)),
  async ({ url }) => {
    const path = key(url.pathname)
    const cached = await matchPrecache(path).catch(() => undefined)
    if (cached) return cached
    return fetch(new URL(path, self.location.origin), { redirect: 'error' }).catch(() =>
      Response.error(),
    )
  },
  'GET',
)

// Report readiness for this worker's exact precache revision.
self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (event.data !== 'offline-readiness' || !port) return
  const checks = Array.from(paths, (path) => matchPrecache(path))
  event.waitUntil(
    Promise.all(checks).then(
      (responses) => port.postMessage(responses.every(Boolean)),
      () => port.postMessage(false),
    ),
  )
})
