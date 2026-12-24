import sharp from 'sharp'
import { readFileSync, mkdirSync } from 'node:fs'
const dest = new URL('../apps/web/public/icons/', import.meta.url)
mkdirSync(dest, { recursive: true })
const css = readFileSync(new URL('../docs/ux/tokens.css', import.meta.url), 'utf8')
const colors = Object.fromEntries(
  Array.from(css.matchAll(/--([a-z]+): (#[0-9a-f]{6});/g), (m) => [m[1], m[2]]),
)
const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 32 32">
 <path fill="${colors.brand}" d="M0 0H32V32H0Z"/>
 <path d="M7 12 Q16 29 25 12" stroke-linecap="round" fill="none" stroke="${colors.surface}" stroke-width="3"/>
 <circle cx="16" cy="10" r="4" fill="${colors.sun}"/></svg>`
for (const size of [180, 192, 512]) {
  const path = new URL(size + '.png', dest)
  await sharp(Buffer.from(logo)).resize(size).png().toFile(decodeURIComponent(path.pathname))
}
