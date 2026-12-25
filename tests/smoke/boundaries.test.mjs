import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ESLint } from 'eslint'

const lint = new ESLint()
const core = 'packages/core/src/domain/amount.ts'
const ui = 'apps/web/src/features/demo/row.tsx'
const adapter = 'apps/web/src/adapters/indexeddb/db.ts'
for (const [path, code, blocked] of [
  [core, 'performance.now()', true],
  [core, 'globalThis.Date.now()', true],
  [core, 'globalThis.document', true],
  [core, 'globalThis.crypto.randomUUID()', true],
  [core, 'Math.random()', true],
  [ui, "location.href = '/x'", true],
  [ui, "new Image().src = '/x'", true],
  [ui, 'const w = window; w[k]()', true],
  [core, "import 'react'", true],
  [core, "import 'dexie'", true],
  [core, "import 'zod/v3'", true],
  [core, "import { z } from 'zod'; export const s = z.string()", false],
  [core, "export * from '../application/actions'", true],
  [core, 'export const total = 1 + 1', false],
  [ui, "import 'dexie'", true],
  [ui, "import '@bonus/core/private'", true],
  [ui, "import '../../adapters/indexeddb/db'", true],
  [ui, "window['fetch']('/plan')", true],
  [ui, 'const {localStorage: store} = window; store.clear()', true],
  [ui, "import '@bonus/core'", false],
  [adapter, "import 'dexie'", false],
  [adapter, "import 'react'", true],
]) {
  test(path + ' ' + code, async () => {
    const [result] = await lint.lintText(code, { filePath: path })
    assert.equal(
      result.messages.some((m) =>
        ['project/boundaries', 'no-restricted-globals'].includes(m.ruleId),
      ),
      blocked,
    )
    if (!blocked) assert.deepEqual(result.messages, [])
  })
}
