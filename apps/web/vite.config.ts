import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA, type VitePluginPWAAPI } from 'vite-plugin-pwa'

const dist = new URL('./dist/', import.meta.url)
const tokens = readFileSync(new URL('../../docs/ux/tokens.css', import.meta.url), 'utf8')
function paletteValue(name: string) {
  const line = tokens.split('\n').find((s) => s.trim().startsWith('--' + name + ':'))
  if (!line) throw new Error('Missing palette token ' + name)
  return line.slice(line.indexOf(':') + 1, line.indexOf(';')).trim()
}
let manifestApi: VitePluginPWAAPI | undefined
export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    tailwind(),
    {
      // Hash the web manifest with the other built files instead of adding it afterwards.
      name: 'bonusbojai-manifest-entry',
      configResolved({ plugins }) {
        const pwa = plugins.find((plugin) => plugin.name === 'vite-plugin-pwa')
        const api = pwa?.api as VitePluginPWAAPI | undefined
        if (!api) throw new Error('PWA plugin unavailable')
        manifestApi = api
      },
      writeBundle() {
        manifestApi?.extendManifestEntries(() => [])
      },
    },
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      injectRegister: false,
      includeManifestIcons: false,
      injectManifest: {
        globPatterns: ['index.html', 'manifest.webmanifest', 'assets/*.{js,css}', 'icons/*.png'],
        rollupFormat: 'iife',
        manifestTransforms: [
          async (entries) => {
            const headers = readFileSync(new URL('../../vercel.json', import.meta.url))
            const manifest = entries.map((entry) => ({
              ...entry,
              // The worker checks these bytes before it restores an evicted file.
              sha256: createHash('sha256')
                .update(readFileSync(new URL(entry.url, dist)))
                .digest('hex'),
              revision:
                entry.url === 'index.html'
                  ? createHash('sha256')
                      .update(entry.revision ?? '')
                      .update(headers)
                      .digest('hex')
                  : entry.revision,
            }))
            return { manifest, warnings: [] }
          },
        ],
      },
      manifest: {
        id: '/',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        lang: 'th',
        name: 'โบนัสโบใจ',
        short_name: 'โบนัสโบใจ',
        background_color: paletteValue('canvas'),
        theme_color: paletteValue('canvas'),
        icons: [
          { src: '/icons/192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icons/512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
})
