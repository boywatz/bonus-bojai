import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwind from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

const tokens = readFileSync(new URL('../../docs/ux/tokens.css', import.meta.url), 'utf8')
function paletteValue(name: string) {
  const line = tokens.split('\n').find((s) => s.trim().startsWith('--' + name + ':'))
  if (!line) throw new Error('Missing palette token ' + name)
  return line.slice(line.indexOf(':') + 1, line.indexOf(';')).trim()
}
export default defineConfig({
  build: { assetsInlineLimit: 0 },
  plugins: [
    react(),
    tailwind(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src/pwa',
      filename: 'sw.ts',
      injectRegister: false,
      includeManifestIcons: false,
      injectManifest: {
        globPatterns: ['index.html', 'assets/*.{js,css}', 'icons/*.png'],
        rollupFormat: 'iife',
        manifestTransforms: [
          async (entries) => {
            const headers = readFileSync(new URL('../../vercel.json', import.meta.url))
            const manifest = entries.map((entry) =>
              entry.url === 'index.html'
                ? {
                    ...entry,
                    revision: createHash('sha256')
                      .update(entry.revision ?? '')
                      .update(headers)
                      .digest('hex'),
                  }
                : entry,
            )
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
