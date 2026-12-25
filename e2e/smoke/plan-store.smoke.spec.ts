// The composed planner on real browser storage, under the app's content security policy.
import { expect, test, type BrowserContext } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const PAGE = '/__harness__/index.html'
const SCRIPT = '/__harness__/harness.js'
const web = createRequire(new URL('../../apps/web/package.json', import.meta.url))
const { headers } = JSON.parse(
  readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8'),
) as { headers: { source: string; headers: { key: string; value: string }[] }[] }
const headersFor = (path: string) =>
  Object.fromEntries(
    headers
      .filter((rule) => new RegExp('^' + rule.source + '$').test(path))
      .flatMap((rule) => rule.headers.map(({ key, value }) => [key, value])),
  )

type Bundle = { output: { code: string }[] }
let script = ''
test.beforeAll(async () => {
  const { build } = (await import(pathToFileURL(web.resolve('vite')).href)) as {
    build: (config: object) => Promise<Bundle | Bundle[]>
  }
  const result = await build({
    configFile: false,
    logLevel: 'silent',
    root: fileURLToPath(new URL('../../apps/web/', import.meta.url)),
    define: { 'process.env.NODE_ENV': '"production"' },
    build: {
      write: false,
      lib: {
        entry: fileURLToPath(new URL('./harness/plan-store.ts', import.meta.url)),
        formats: ['es'],
        fileName: 'harness',
      },
    },
  })
  const bundle = Array.isArray(result) ? result[0] : result
  script = bundle!.output[0]!.code
})

/** Serves the test page on the app's origin with the app's headers, and records requests. */
async function serve(context: BrowserContext) {
  const requests: string[] = []
  context.on('request', (request) => requests.push(new URL(request.url()).pathname))
  await context.route('**/__harness__/**', (route) => {
    const path = new URL(route.request().url()).pathname
    return route.fulfill({
      headers: headersFor(path),
      contentType: path === SCRIPT ? 'text/javascript' : 'text/html; charset=utf-8',
      body:
        path === SCRIPT
          ? script
          : `<!doctype html><html lang="th"><meta charset="utf-8"><title>harness</title><script type="module" src="${SCRIPT}"></script></html>`,
    })
  })
  return requests
}
async function openTab(context: BrowserContext) {
  const page = await context.newPage()
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') problems.push(message.text())
  })
  await page.goto(PAGE)
  await page.waitForFunction(() => 'harness' in window)
  return { page, problems }
}

test('AC15 a draft survives a reload and resumes over the saved version', async ({ context }) => {
  const requests = await serve(context)
  const { page, problems } = await openTab(context)
  expect(await page.evaluate(() => window.harness.start())).toBe('ok')
  await page.evaluate(() => window.harness.change('ทริป', 50_000))
  const saved = await page.evaluate(() => window.harness.save())
  expect(saved.kind).toBe('ok')
  await page.evaluate((id) => window.harness.open(id), saved.id!)
  await page.evaluate(() => window.harness.change('ทริป', 80_000))
  await page.waitForFunction(() => window.harness.status() === 'stored')

  await page.reload()
  await page.waitForFunction(() => 'harness' in window)
  expect(await page.evaluate((id) => window.harness.open(id), saved.id!)).toEqual({
    saved: 50_000,
    working: 80_000,
  })
  expect(await page.evaluate(() => window.harness.blocked)).toEqual([])
  expect(problems).toEqual([])
  expect(new Set(requests)).toEqual(new Set([PAGE, SCRIPT]))
  // Proves that the policy is in force here, so the empty violation list above means something.
  expect(await page.evaluate(() => window.harness.probe())).toBe('blocked')
})

test('AC22 two tabs saving for the last slot add exactly one plan', async ({ context }) => {
  await serve(context)
  const left = await openTab(context)
  const right = await openTab(context)
  for (let i = 1; i <= 4; i++) {
    await left.page.evaluate(() => window.harness.start())
    await left.page.evaluate(() => window.harness.change('แผน', 1))
    expect((await left.page.evaluate(() => window.harness.save())).kind).toBe('ok')
  }
  // Both tabs hold a new plan before either writes a draft into the shared slot.
  for (const { page } of [left, right])
    expect(await page.evaluate(() => window.harness.start())).toBe('ok')
  for (const { page } of [left, right]) await page.evaluate(() => window.harness.change('ที่ห้า', 2))
  const results = await Promise.all(
    [left, right].map(({ page }) => page.evaluate(() => window.harness.save())),
  )
  expect(results.map((result) => result.kind).sort()).toEqual(['limit', 'ok'])
  expect(await right.page.evaluate(() => window.harness.count())).toBe(5)
  expect([...left.problems, ...right.problems]).toEqual([])
})

test('a second tab cannot overwrite the draft of a new plan', async ({ context }) => {
  await serve(context)
  const left = await openTab(context)
  const right = await openTab(context)
  for (const { page } of [left, right])
    expect(await page.evaluate(() => window.harness.start())).toBe('ok')
  await left.page.evaluate(() => window.harness.change('ซ้าย', 1))
  await left.page.waitForFunction(() => window.harness.status() === 'stored')
  await right.page.evaluate(() => window.harness.change('ขวา', 2))
  await right.page.waitForFunction(() => window.harness.status() === 'failed')
  expect(await right.page.evaluate(() => window.harness.start())).toBe('draft-exists')
})
