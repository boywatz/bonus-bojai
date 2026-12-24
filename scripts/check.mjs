// Dependency-free baseline. Never print matched content.
import { execFileSync } from 'node:child_process'
import { readFileSync, lstatSync, existsSync } from 'node:fs'
import { dirname, resolve, relative } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

const files = new Set(execFileSync('git', ['ls-files','-z','--cached','--others','--exclude-standard'],
  { encoding:'utf8' }).split('\0').filter(Boolean))
const required = ['docs/ux/DESIGN-SYSTEM.md','docs/ux/tokens.css','docs/ux/preview.html','AGENTS.md','README.md','PRODUCT.md','docs/PLAN.md','docs/business/REQUIREMENTS.md',
  'docs/technical/DESIGN.md','docs/technical/SECURITY.md','docs/work/TEMPLATE.md']
const issues = []
// Owner-locked palette. Only an explicit owner color CR can change this baseline.
const palettePath = 'docs/ux/tokens.css'
const palette = /--(?:canvas|surface|ink|muted|brand|pressed|tint|pop|mint|sun|caution|warm|line|control|focus)\s*:[^;}]*[;}]/gi
const expected = 'e59f1ca5435f525c01ccb6d4ed1c40ec2234521e579a25d766821513f6ff2a8d'
const digest = value => createHash('sha256').update(value).digest('hex')
function checkPalette(path, body) {
  const declarations = body.match(palette) ?? []
  if (path === palettePath) {
    if (digest(declarations.join('\n')) !== expected) return 'locked palette changed'
  } else if (declarations.length || /setProperty\(\s*['"]--(?:canvas|surface|ink|muted|brand|pressed|tint|pop|mint|sun|caution|warm|line|control|focus)['"]/i.test(body)) {
    return 'palette override'
  }
  const other = body.replace(palette,'')
  if (/#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})\b|\b(?:rgba?|hsla?|hwb|(?:ok)?l(?:ab|ch)|color(?:-mix)?)\s*\(/i.test(other)
    || /(?:color|background|fill|stroke)\s*[:=]\s*['"]?(?!none\b|transparent\b|currentcolor\b|inherit\b|initial\b|unset\b)[a-z]+\s*['"]?\s*[;}>]/i.test(other)) return 'use only locked color tokens'
}
assert.ok(checkPalette(palettePath,'--brand: #123456;'))
assert.ok(checkPalette('sample.css','a{--brand:var(--ink)}'))
assert.ok(checkPalette('sample.css','a{color:red}'))
assert.ok(checkPalette('sample.css','a{color:rgb(0 0 0)}'))
assert.equal(checkPalette('sample.css','a{color:var(--brand)}'),undefined)
function inspect(file, body) {
  const errors = []
  if (/\.(?:css|scss|html?|svg|[cm]?[jt]sx?)$/i.test(file) && !/^(scripts|tests|e2e)\//.test(file)) {
    const issue = checkPalette(file,body)
    if (issue) errors.push(issue)
  }
  if (/(^|\/)(\.env(?:\..*)?|bonusbojai-plan-.*\.json|.*\.(pem|key|p12))$/i.test(file)) errors.push('private file')
  if (/-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----|gh[pousr]_[\w]{30,}|github_pat_[\w]{40,}|AKIA[A-Z0-9]{16}|sk-(?:proj-)?[\w-]{32,}/.test(body)) errors.push('possible credential')
  if (/\.(?:[cm]?[jt]sx?|html?|css|svg)$/i.test(file) && !/^(?:scripts|tests|e2e)\//.test(file)) {
    for (const [rule, re] of [
      ['network', /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|WebTransport|RTCPeerConnection|axios)\b/],
      ['HTML or code execution', /\b(?:dangerouslySetInnerHTML|innerHTML|outerHTML|insertAdjacentHTML|eval|Function)\b/],
      ['logging', /\bconsole\s*[.[]/],
      ['remote asset', /(?:https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9.-]+\.[a-z]{2,}/i],
      ['storage boundary', /\b(?:localStorage|sessionStorage|indexedDB|document\.cookie)\b/]
    ]) {
      if (rule === 'network' && file === 'apps/web/src/pwa/sw.ts') {
        if (re.test(body.replace("fetch(new URL(path, self.location.origin), { redirect: 'error' })", ''))) errors.push(rule)
      } else if (re.test(body)) errors.push(rule)
    }
  }
  return errors
}
const workerPath = 'apps/web/src/pwa/sw.ts'
const workerFallback = "fetch(new URL(path, self.location.origin), { redirect: 'error' })"
assert.deepEqual(inspect(workerPath, workerFallback), [])
assert.deepEqual(inspect(workerPath, workerFallback + '; fetch(otherPath)'), ['network'])
assert.deepEqual(inspect('src/ui.tsx','fetch(url); node.innerHTML = data; console.log(data); localStorage'), ['network','HTML or code execution','logging','storage boundary'])
assert.deepEqual(inspect('src/lib/storage.ts','localStorage.getItem(key)'), ['storage boundary'])
assert.deepEqual(inspect('docs/test.md','gh'+'p_'+'x'.repeat(36)), ['possible credential'])
assert.deepEqual(inspect('bonusbojai-plan-test.json','{}'), ['private file'])
for (const path of required) if (!files.has(path) || !existsSync(path)) issues.push(path+' missing')
for (const file of files) {
  if (!existsSync(file)) continue
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.size > 5*1024*1024) { issues.push(file+' unsupported file or >5 MiB'); continue }
  const body = readFileSync(file,'utf8')
  for (const error of inspect(file,body)) issues.push(file+' '+error)
  if (file.endsWith('.md')) {
    for (const [,url] of body.matchAll(/\]\(([^\s)#]+)(?:#[^)]*)?\)/g)) {
      if (/^https?:\/\//.test(url)) continue
      const target = relative('.',resolve(dirname(file),url))
      if (target.startsWith('..') || !existsSync(target)) issues.push(file+' broken link '+url)
    }
  }
}
// Check the shared palette and actual token references in the design specimen.
const css = readFileSync('docs/ux/tokens.css', 'utf8')
const specimen = readFileSync('docs/ux/preview.html', 'utf8')
const tokens = new Map([...css.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(([,k,v])=>[k,v]))
for (const [,key] of specimen.matchAll(/var\(--([\w-]+)\)/g)) {
  if (!tokens.has(key)) issues.push('undefined UI token '+key)
}
if (!specimen.includes('href="tokens.css"') || /#[\da-f]{6}\b/i.test(specimen)) issues.push('use shared palette in preview')
function luminance(key) {
  const value = tokens.get(key)
  if (!/^#[\da-f]{6}$/i.test(value)) throw Error('missing hex token '+key)
  return value.slice(1).match(/../g).reduce((sum,hex,i)=>{
    const c = parseInt(hex,16)/255
    const channel = c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4
    return sum + channel * [0.2126,0.7152,0.0722][i]
  },0)
}
for (const [fg,bg,min=4.5] of [
  ['brand','surface'],['pressed','surface'],['ink','tint'],['ink','warm'],
  ['ink','surface'],['ink','canvas'],['muted','canvas'],['muted','surface'],
  ['caution','warm'],['control','surface',3],['focus','surface',3],['focus','tint',3]
]) {
  const a = luminance(fg), b = luminance(bg)
  if ((Math.max(a,b)+0.05)/(Math.min(a,b)+0.05) < min) issues.push('contrast '+fg+'/'+bg)
}
if (issues.length) { console.error(issues.join('\n')); process.exitCode = 1 }
else console.log('Baseline checks passed ('+files.size+' files, including self-tests and UI palette)')
