import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
const dir = new URL('../apps/web/dist/', import.meta.url)
const read = (name) => readFileSync(new URL(name, dir), 'utf8')
const files = readdirSync(dir, { recursive: true })
  .filter((name) => statSync(new URL(name, dir)).isFile())
  .sort()
for (const name of files)
  assert.match(
    name,
    /^(?:index\.html|sw\.js|manifest\.webmanifest|assets\/[\w.-]+\.(?:css|js)|icons\/(?:180|192|512)\.png)$/,
  )
const html = read('index.html')
assert.doesNotMatch(html, /<script(?![^>]* src=)|<style|(?:src|href)="(?:https?:)?\/\//i)
const manifest = JSON.parse(read('manifest.webmanifest'))
assert.equal(manifest.display, 'standalone')
for (const icon of manifest.icons) assert.ok(files.includes(icon.src.slice(1)))
const sw = read('sw.js')
const precached = Array.from(sw.matchAll(/"url":"([^"]+)"/g), (m) => m[1]).sort()
assert.deepEqual(
  precached,
  files.filter((name) => name !== 'sw.js'),
)
assert.doesNotMatch(sw, /skipWaiting\(|importScripts\(|sendBeacon\(|WebSocket\(/)
const hashes = files.map((name) => [
  name,
  createHash('sha256')
    .update(readFileSync(new URL(name, dir)))
    .digest('hex'),
])
for (const [name, hash] of hashes)
  if (name !== 'sw.js') assert.ok(sw.includes(hash), 'Worker is missing the hash of ' + name)
console.log(
  'Static inventory SHA256:',
  createHash('sha256').update(JSON.stringify(hashes)).digest('hex'),
)
