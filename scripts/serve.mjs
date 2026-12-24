// Serve only the production artifact, on loopback, using the repository's header rules.
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
const dist = new URL('../apps/web/dist/', import.meta.url)
const files = new Set(readdirSync(dist, { recursive: true }))
const { headers } = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url)))
const mime = {
  html: 'text/html; charset=utf-8',
  css: 'text/css',
  js: 'text/javascript',
  png: 'image/png',
  webmanifest: 'application/manifest+json',
}
createServer((req, res) => {
  const path = req.url.split('?')[0]
  const name = path === '/' ? 'index.html' : path.slice(1)
  if (!/^[a-z0-9._/-]+$/i.test(name) || name.includes('..')) {
    res.writeHead(404).end()
    return
  }
  const type = mime[name.split('.').at(-1)]
  if (!files.has(name) || typeof type !== 'string' || !['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(404).end()
    return
  }
  for (const rule of headers)
    if (new RegExp('^' + rule.source + '$').test(path)) {
      for (const { key, value } of rule.headers) res.setHeader(key, value)
    }
  res.setHeader('Content-Type', type)
  res.end(readFileSync(new URL(name, dist)))
}).listen(4173, '127.0.0.1', () => console.log('http://127.0.0.1:4173'))
