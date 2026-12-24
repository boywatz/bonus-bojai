import { test, expect, type Page } from '@playwright/test'

test('installed shell only caches build assets and reopens offline', async ({
  page,
  context,
  baseURL,
}, info) => {
  const problems: string[] = []
  const requests: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  context.on('request', (request) => requests.push(request.url()))
  const prematureWarnings: string[] = []
  await page.exposeFunction('recordOfflineWarning', (value: string) =>
    prematureWarnings.push(value),
  )
  await page.addInitScript(() => {
    const report = (globalThis as unknown as { recordOfflineWarning: (value: string) => void })
      .recordOfflineWarning
    new MutationObserver(() => {
      const text = document.querySelector('[role="status"]')?.textContent ?? ''
      if (text.includes('ยังไม่พร้อมใช้ออฟไลน์')) report(text)
    }).observe(document, { subtree: true, childList: true, characterData: true })
  })
  const response = await page.goto('/')
  expect(response?.headers()['content-security-policy']).toContain("connect-src 'none'")
  await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์', { timeout: 12000 })
  expect(prematureWarnings).toEqual([])
  const cache = await page.evaluate(async () => {
    const names = await caches.keys()
    const urls: string[] = []
    for (const key of names)
      for (const req of await (await caches.open(key)).keys()) urls.push(req.url)
    return { names, urls }
  })
  expect(cache.names.length).toBeGreaterThan(0)
  for (const key of cache.names) expect(key).toMatch(/^bonusbojai-/)
  expect(cache.urls.length).toBeGreaterThanOrEqual(7)
  for (const address of cache.urls) {
    const url = new URL(address)
    expect(url.origin).toBe(baseURL)
    expect(url.pathname).toMatch(
      /^\/(?:assets\/[\w.-]+\.(js|css)|icons\/\d+.png|index.html|manifest.webmanifest)$/,
    )
    for (const key of url.searchParams.keys()) expect(key).toBe('__WB_REVISION__')
  }
  for (const url of requests) expect(new URL(url).origin).toBe(baseURL)
  const count = requests.length
  await page.keyboard.press(
    info.project.name === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab',
  )
  const trigger = page.getByRole('button', { name: 'วิธีเพิ่มไว้บนหน้าจอหลัก' })
  await expect(trigger).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
  expect(requests).toHaveLength(count)
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
  await trigger.click()
  await page.getByRole('button', { name: 'เข้าใจแล้ว' }).click()
  await expect(page.getByRole('dialog')).not.toBeVisible()
  expect(problems).toEqual([])
})
test('web mode remains usable when worker registration is denied', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator.serviceWorker, 'register', {
      value: () => Promise.reject(new Error('denied')),
    })
  })
  await page.goto('/')
  await expect(page.getByRole('status')).toContainText('ยังไม่พร้อมใช้ออฟไลน์')
  await page.getByRole('button').click()
  await expect(page.getByRole('dialog')).toBeVisible()
})

// Serve two distinct revisions on an isolated test origin. Never modify dist on disk.
import { createServer } from 'node:http'
import { once } from 'node:events'

test('a new worker waits for the open session to close', async ({ page, baseURL, context }) => {
  let revision = 1
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', baseURL)
    if (url.origin !== baseURL) {
      res.writeHead(400).end()
      return
    }
    const source = await fetch(url)
    for (const header of ['content-type', 'content-security-policy']) {
      const value = source.headers.get(header)
      if (value) res.setHeader(header, value)
    }
    res.setHeader('Cache-Control', 'no-store')
    if (url.pathname === '/sw.js') {
      const worker = await source.text()
      const revised = worker.replace(
        /"revision":"[^"]+"(?=[^{}]*"url":"index.html")/,
        '"revision":"test-' + revision + '"',
      )
      // Fail loudly if the build format changes and no new release is simulated.
      if (revised === worker) {
        res.writeHead(500).end()
        return
      }
      res.end(revised + '\n// test revision ' + revision)
    } else if (url.pathname === '/index.html' || url.pathname === '/') {
      res.end((await source.text()).replace('<html ', '<html data-version="' + revision + '" '))
    } else res.end(Buffer.from(await source.arrayBuffer()))
  })
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Test server unavailable')
    const url = 'http://127.0.0.1:' + address.port + '/'
    await page.goto(url)
    await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
    await page.getByRole('button').click()
    revision = 2
    await page.evaluate(async () => {
      await (await navigator.serviceWorker.ready).update()
    })
    await expect(page.locator('.status')).toContainText('มีรุ่นใหม่')
    await expect(page.getByRole('dialog')).toBeVisible()
    await expect(page.locator('html')).toHaveAttribute('data-version', '1')
    await page.close()
    const fresh = await context.newPage()
    await fresh.goto(url)
    await expect(fresh.locator('html')).toHaveAttribute('data-version', '2')
    await expect(fresh.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
  } finally {
    server.close()
    server.closeAllConnections()
  }
})

test('without the worker the page makes no calls on interaction', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ serviceWorkers: 'block', baseURL: baseURL! })
  try {
    const page = await context.newPage()
    const calls: string[] = []
    page.on('request', (req) => calls.push(req.url()))
    await page.goto('/', { waitUntil: 'networkidle' })
    expect(calls.every((s) => new URL(s).origin === baseURL)).toBe(true)
    const count = calls.length
    await page.getByRole('button').click()
    await page.getByRole('button', { name: 'เข้าใจแล้ว' }).click()
    expect(calls).toHaveLength(count)
  } finally {
    await context.close()
  }
})

async function clearCaches(page: Page) {
  await page.evaluate(async () => {
    for (const key of await caches.keys()) await caches.delete(key)
  })
}

test('after cache eviction reopening online restores offline use', async ({ page, context }) => {
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
  await clearCaches(page)
  await page.reload()
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
  const paths = await page.evaluate(async () => {
    const found: string[] = []
    for (const key of await caches.keys())
      for (const req of await (await caches.open(key)).keys()) found.push(new URL(req.url).pathname)
    return found
  })
  expect(paths.length).toBeGreaterThanOrEqual(7)
  for (const path of paths)
    expect(path).toMatch(
      /^\/(?:assets\/[\w.-]+\.(js|css)|icons\/\d+.png|index.html|manifest.webmanifest)$/,
    )
  await context.setOffline(true)
  await page.reload({ waitUntil: 'domcontentloaded' })
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
})

test('cache repair rejects files from a different release', async ({ page, baseURL }) => {
  let changed = false
  const server = createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', baseURL)
    if (url.origin !== baseURL) {
      res.writeHead(400).end()
      return
    }
    const source = await fetch(url)
    for (const header of ['content-type', 'content-security-policy']) {
      const value = source.headers.get(header)
      if (value) res.setHeader(header, value)
    }
    res.setHeader('Cache-Control', 'no-store')
    const body = Buffer.from(await source.arrayBuffer())
    const html = url.pathname === '/' || url.pathname === '/index.html'
    res.end(changed && html ? body.toString().replace('<html ', '<html data-version="2" ') : body)
  })
  server.listen(0, '127.0.0.1')
  try {
    await once(server, 'listening')
    const address = server.address()
    if (!address || typeof address === 'string') throw Error('Test server unavailable')
    await page.goto('http://127.0.0.1:' + address.port + '/')
    await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
    changed = true
    await clearCaches(page)
    await page.reload()
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('status')).toContainText('ยังไม่พร้อมใช้ออฟไลน์')
    const index = await page.evaluate(async () => {
      for (const key of await caches.keys())
        for (const req of await (await caches.open(key)).keys())
          if (new URL(req.url).pathname === '/index.html') return true
      return false
    })
    expect(index).toBe(false)
  } finally {
    server.close()
    server.closeAllConnections()
  }
})

test('an active worker without a controller clears the loading status', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('status')).toHaveText('พร้อมเปิดแบบออฟไลน์')
  await page.addInitScript(() => {
    Object.defineProperty(navigator.serviceWorker, 'controller', { get: () => null })
  })
  await page.reload()
  await expect(page.getByRole('status')).toContainText('ยังไม่พร้อมใช้ออฟไลน์')
})
