import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

test('the web workspace can import the public core entry without a DOM', () => {
  const result = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "await import('@bonus/core');process.stdout.write(typeof document)",
    ],
    { cwd: 'apps/web', encoding: 'utf8' },
  )
  expect(result).toBe('undefined')
})
test('only the service worker can connect to local assets', () => {
  const config = JSON.parse(readFileSync('vercel.json', 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[]
  }
  for (const path of ['/', '/index.html', '/sw.js', '/icons/192.png']) {
    const rules = config.headers
      .filter((rule) => new RegExp('^' + rule.source + '$').test(path))
      .flatMap((r) => r.headers)
      .filter((h) => h.key === 'Content-Security-Policy')
    expect(rules).toHaveLength(1)
    expect(rules[0]?.value).toContain(
      path === '/sw.js' ? "connect-src 'self'" : "connect-src 'none'",
    )
    expect(rules[0]?.value).not.toContain('unsafe-')
  }
})
