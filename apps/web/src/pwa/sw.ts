import { cacheNames, setCacheNameDetails, clientsClaim } from 'workbox-core'
import { getCacheKeyForURL, matchPrecache, precache } from 'workbox-precaching'
import { registerRoute } from 'workbox-routing'

type ReleaseFile = { url: string; revision: string | null; sha256?: string }
declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: ReleaseFile[] }
setCacheNameDetails({ prefix: 'bonusbojai' })
const entries: ReleaseFile[] = self.__WB_MANIFEST as ReleaseFile[]
const paths = new Set(
  entries.map((entry) => {
    const asset = new URL(entry.url, self.location.origin)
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
const hashes = new Map(
  entries.map((entry) => [new URL(entry.url, self.location.origin).pathname, entry.sha256]),
)
const load = (path: string) =>
  fetch(new URL(path, self.location.origin), { redirect: 'error' }).catch(() => Response.error())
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
    return load(path)
  },
  'GET',
)

// Restore an evicted file only when its bytes belong to this worker's release.
async function restore(path: string) {
  if (await matchPrecache(path)) return true
  const cacheKey = getCacheKeyForURL(path)
  const expected = hashes.get(path)
  if (!cacheKey || !expected) return false
  const response = await load(path)
  if (!response.ok) return false
  const digest = await crypto.subtle.digest('SHA-256', await response.clone().arrayBuffer())
  const actual = Array.from(new Uint8Array(digest), (n) => n.toString(16).padStart(2, '0')).join('')
  if (actual !== expected) return false
  await (await caches.open(cacheNames.precache)).put(cacheKey, response)
  return true
}

// Report readiness for this worker's exact precache revision, repairing it when online.
self.addEventListener('message', (event) => {
  const port = event.ports[0]
  if (event.data !== 'offline-readiness' || !port) return
  const checks = Array.from(paths, restore)
  event.waitUntil(
    Promise.all(checks).then(
      (responses) => port.postMessage(responses.every(Boolean)),
      () => port.postMessage(false),
    ),
  )
})
