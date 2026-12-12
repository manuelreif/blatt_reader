// Runs before every `quarto render` / `quarto preview` (pre-render in _quarto.yml), in plain Node.
// Writes what index.qmd needs but must not be in the repo or comes from elsewhere in it:
//   _variables.yml   app address (PUBLIC_APP_URL from .env.public), dictionary size, source link
//   _generated/      QR code, app icon, app screenshots, self-hosted Inter font (copied to the output)
//   _build/          meta.html (extra head lines: canonical, preview for shared links, JSON-LD) and
//                    build.json for postrender.ts; not copied to the output
// Both are gitignored. Real addresses never go into the repo (CLAUDE.md).
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { qrSvg } from './qr.ts'
import { appUrlFrom, headMeta, pageTextFrom, repoWebUrl, siteVariables, variablesYaml, type BuildInfo } from './site.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const repo = fileURLToPath(new URL('..', import.meta.url))
const out = here + '_generated/'
const buildDir = here + '_build/'
/** the public app's dev server (npm run dev with VITE_EDITION=public, or E2E_EDITION=public) */
const DEV_APP_URL = 'http://localhost:5180/'
/** quarto preview (npm run dev:website) */
const DEV_SITE_URL = 'http://localhost:5181/'

// .env and .env.public, as for the public app; the shell wins
const env = { ...loadEnv('public', repo, ''), ...process.env } as Record<string, string>

let appUrl = appUrlFrom(env.PUBLIC_APP_URL)
if (!appUrl) {
  console.warn(`⚠ PUBLIC_APP_URL fehlt oder ist keine Adresse (.env.public): QR-Code und Links zeigen auf ${DEV_APP_URL}`)
  appUrl = DEV_APP_URL
}

let siteUrl = appUrlFrom(env.PUBLIC_SITE_URL)
if (!siteUrl) {
  console.warn(`⚠ PUBLIC_SITE_URL fehlt oder ist keine Adresse (.env.public): Vorschau für geteilte Links und Sitemap zeigen auf ${DEV_SITE_URL}`)
  siteUrl = DEV_SITE_URL
}

let dictEntries: number | undefined
try {
  dictEntries = (JSON.parse(readFileSync(repo + 'public/dict/en-de/index.json', 'utf8')) as { entries?: number }).entries
} catch {
  // not built (npm run build:dict): the page says "Hunderttausende"
}

let sourceUrl = env.SOURCE_URL?.trim() || undefined
if (!sourceUrl) {
  try {
    sourceUrl = repoWebUrl(execFileSync('git', ['remote', 'get-url', 'origin'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
  } catch {
    // no git remote: the link goes to the app's license page
  }
}

writeFileSync(here + '_variables.yml', variablesYaml(siteVariables({ appUrl, dictEntries, sourceUrl })))

rmSync(out, { recursive: true, force: true })
mkdirSync(out + 'img', { recursive: true })
mkdirSync(out + 'fonts', { recursive: true })

const icon = readFileSync(repo + 'public/icon.svg', 'utf8')
writeFileSync(out + 'icon.svg', icon)
writeFileSync(out + 'qr.svg', qrSvg(appUrl, icon))
const build: BuildInfo = { appUrl, siteUrl, sourceUrl }
mkdirSync(buildDir, { recursive: true })
writeFileSync(buildDir + 'build.json', JSON.stringify(build, null, 2) + '\n')
writeFileSync(buildDir + 'meta.html', headMeta(build, pageTextFrom(readFileSync(here + 'index.qmd', 'utf8'))))
for (const shot of ['narrow-1.jpg', 'narrow-2.jpg']) copyFileSync(repo + 'public/screenshots/' + shot, out + 'img/' + shot)

// Inter, latin and latin-ext only: the browser loads a file only for characters of its unicode-range
const fontDir = repo + 'node_modules/@fontsource-variable/inter/'
const fontCss = readFileSync(fontDir + 'wght.css', 'utf8')
const faces = [...fontCss.matchAll(/\/\* inter-(latin(?:-ext)?)-wght-normal \*\/\s*(@font-face \{[^}]*\})/g)]
if (faces.length !== 2) throw new Error('prerender: @font-face für Inter latin/latin-ext nicht gefunden (Paket geändert?)')
let css = ''
for (const [, subset, face] of faces) {
  const file = `inter-${subset}-wght-normal.woff2`
  copyFileSync(fontDir + 'files/' + file, out + 'fonts/' + file)
  css += face!.replace(/url\(\.\/files\//, 'url(fonts/') + '\n'
}
writeFileSync(out + 'fonts.css', css)

console.log(`Website: ${siteUrl}, App-Adresse ${appUrl}, Wörterbuch ${dictEntries ?? '–'}, Quellcode ${sourceUrl ?? '–'}`)
