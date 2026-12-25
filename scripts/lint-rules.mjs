import js from '@eslint/js'
import ts from 'typescript-eslint'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const source = [
  'apps/web/src/**/*.{ts,tsx,js,jsx,mjs}',
  'packages/core/src/**/*.{ts,tsx,js,jsx,mjs}',
]
const adapter = 'apps/web/src/adapters/indexeddb/'
const blocked = [
  'location',
  'Image',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'WebTransport',
  'sendBeacon',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'console',
  'eval',
  'Function',
  'innerHTML',
  'outerHTML',
  'insertAdjacentHTML',
  'cookie',
  'dangerouslySetInnerHTML',
]
const boundaries = {
  meta: { type: 'problem', schema: [] },
  create(context) {
    const file = relative(root, context.filename)
    const core = file.startsWith('packages/core/')
    const coreOnly = [
      'Date',
      'document',
      'window',
      'self',
      'navigator',
      'crypto',
      'performance',
      'random',
    ]
    const domain = file.startsWith('packages/core/src/domain/')
    function reject(node, message) {
      context.report({ node, message })
    }
    function check(node) {
      const id = node.source?.value
      if (typeof id !== 'string') {
        reject(node, 'Use a static module path')
        return
      }
      const path = id.startsWith('.') ? relative(root, resolve(dirname(context.filename), id)) : id
      if (core) {
        // Zod defines the stored schemas and is the only package core may use (ADR-009).
        if (id !== 'zod' && (!id.startsWith('.') || !path.startsWith('packages/core/src/')))
          reject(node, 'Core can only import its own source and zod')
        if (domain && id !== 'zod' && !path.startsWith('packages/core/src/domain/'))
          reject(node, 'Domain cannot depend on application')
      } else {
        if (id.startsWith('@bonus/core/') || path.startsWith('packages/'))
          reject(node, 'Use @bonus/core public exports')
        if (/^dexie(?:\/|$)/.test(id) && !file.startsWith(adapter))
          reject(node, 'Dexie belongs to the IndexedDB adapter')
        if (
          path.startsWith('apps/web/src/adapters/') &&
          !file.startsWith(adapter) &&
          !file.startsWith('apps/web/src/app/') &&
          file !== 'apps/web/src/main.tsx'
        )
          reject(node, 'Only bootstrap can wire adapters')
        if (
          file.startsWith(adapter) &&
          (/^(?:react|react-dom)(?:\/|$)/.test(id) ||
            /^apps\/web\/src\/(?:app|features|components)\//.test(path))
        )
          reject(node, 'Adapter cannot depend on UI')
        if (/^workbox-/.test(id) && file !== 'apps/web/src/pwa/sw.ts')
          reject(node, 'Workbox belongs to the worker')
      }
    }
    return {
      ImportDeclaration: check,
      ExportNamedDeclaration(n) {
        if (n.source) check(n)
      },
      ExportAllDeclaration: check,
      ImportExpression: check,
      MemberExpression(node) {
        const key = node.computed ? node.property.value : node.property.name
        if (key === 'location' && file === 'apps/web/src/pwa/sw.ts' && node.object.name === 'self')
          return
        if (blocked.includes(key) || (core && coreOnly.includes(key)))
          reject(node, 'Forbidden browser or execution sink')
        if (
          node.computed &&
          typeof key !== 'string' &&
          ['window', 'globalThis', 'self', 'document', 'navigator'].includes(node.object.name)
        )
          reject(node, 'Dynamic browser access')
      },
      VariableDeclarator(node) {
        if (
          ['window', 'globalThis', 'self', 'document', 'navigator'].includes(node.init?.name) &&
          node.id.type === 'Identifier'
        )
          reject(node, 'Do not alias browser globals')
        if (node.id.type === 'ObjectPattern')
          for (const prop of node.id.properties) {
            if (
              blocked.includes(prop.key?.name ?? prop.key?.value) ||
              (core && coreOnly.includes(prop.key?.name ?? prop.key?.value))
            )
              reject(prop, 'Forbidden browser alias')
          }
      },
    }
  },
}
export default [
  { ignores: ['**/dist/**', '**/coverage/**', '**/test-results/**', '**/playwright-report/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: { process: 'readonly', URL: 'readonly', console: 'readonly', Buffer: 'readonly' },
    },
  },
  {
    files: source,
    plugins: { project: { rules: { boundaries } } },
    rules: {
      'project/boundaries': 'error',
      'no-restricted-globals': ['error', ...blocked],
      'no-eval': 'error',
      'no-implied-eval': 'error',
    },
  },
  {
    files: ['packages/core/src/**/*.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...blocked,
        'document',
        'window',
        'self',
        'navigator',
        'crypto',
        'Date',
        'performance',
      ],
    },
  },
  {
    files: ['apps/web/src/pwa/sw.ts'],
    rules: { 'no-restricted-globals': ['error', ...blocked.filter((name) => name !== 'fetch')] },
  },
]
