// Builds and uploads the editions (src/edition.ts) and the website (website/, docs/website.md) to
// Cloudflare Pages, each into its own project:
//
//   npm run deploy            all three: private app, public app, website
//   npm run deploy:private    only the owner's instance
//   npm run deploy:public     only the public app
//   npm run deploy:website    only the website (the page with the QR code)
//
// Options (after `--`, e.g. `npm run deploy -- --dry-run`):
//   --dry-run        build and check, upload nothing
//   --allow-branch   deploy from a branch other than main
//   --allow-dirty    deploy with uncommitted changes
//
// The project names stay out of the repo (it is public): .env holds
//   CF_PAGES_PROJECT_PRIVATE=<projekt>
//   CF_PAGES_PROJECT_PUBLIC=<projekt>
//   CF_PAGES_PROJECT_WEBSITE=<projekt>
// (or the same variables in the environment). A target without a name is skipped with a note (for
// example before the public project exists).
//
// Every run builds fresh, from the .env files only: VITE_* and the website's and imprint's variables
// of the calling shell are dropped (BUILD_ONLY_FROM_FILES), so a test build (VITE_GOOGLE_CLIENT_ID=e2e-client…,
// PUBLIC_APP_URL of the website E2E tests, see CLAUDE.md) can never be uploaded by accident. A check
// afterwards makes sure of that once more. It also refuses a build whose legal pages lack the
// operator's details (IMPRESSUM_* in .env.public, server/pages.ts marks the gap), and a website whose
// QR code, links or sitemap would point to a local address (PUBLIC_APP_URL, PUBLIC_SITE_URL missing).

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'

const APP_PAGES = ['datenschutz.html', 'lizenzen.html']
const WEBSITE_PAGES = ['index.html', '404.html', 'datenschutz/index.html', 'impressum/index.html', 'lizenzen/index.html', '_headers', 'robots.txt', 'sitemap.xml']
const TARGETS = {
  private: { script: 'build', dir: 'dist', projectVar: 'CF_PAGES_PROJECT_PRIVATE', label: 'private Ausgabe', pages: APP_PAGES, app: true },
  public: { script: 'build:public', dir: 'dist-public', projectVar: 'CF_PAGES_PROJECT_PUBLIC', label: 'öffentliche Ausgabe', pages: APP_PAGES, app: true },
  website: { script: 'build:website', dir: 'dist-website', projectVar: 'CF_PAGES_PROJECT_WEBSITE', label: 'Website', pages: WEBSITE_PAGES, app: false },
}
/** read from .env / .env.public only, never from the calling shell */
const BUILD_ONLY_FROM_FILES = /^(VITE_|IMPRESSUM_|PUBLIC_APP_URL$|PUBLIC_SITE_URL$|SOURCE_URL$)/
/** what website/prerender.ts falls back to without PUBLIC_APP_URL / PUBLIC_SITE_URL */
const LOCAL_ADDRESS = /\b(localhost|127\.0\.0\.1)\b/
const E2E_CLIENT_ID = 'e2e-client.apps.googleusercontent.com'
/** MISSING_IMPRINT in server/pages.ts (tests/pages.test.ts keeps both the same) */
const MISSING_IMPRINT = 'data-missing="impressum"'

const args = process.argv.slice(2)
const flags = new Set(args.filter(a => a.startsWith('--')))
const names = args.filter(a => !a.startsWith('--'))
for (const f of flags)
  if (!['--dry-run', '--allow-branch', '--allow-dirty'].includes(f)) fail(`Unbekannte Option ${f}`)
for (const n of names) if (!(n in TARGETS)) fail(`Unbekanntes Ziel „${n}“ (private, public oder website)`)
const chosen = names.length ? names : ['private', 'public', 'website']
const dryRun = flags.has('--dry-run')

function fail(message) {
  console.error(`\n✗ ${message}`)
  process.exit(1)
}

const git = (...a) => execFileSync('git', a, { encoding: 'utf8' }).trim()

/** project names from .env, without putting the rest of .env into the build's environment */
function projectNames() {
  if (!existsSync('.env')) return {}
  return parseEnv(readFileSync('.env', 'utf8'))
}

/** the calling environment minus what the build must read from the .env files only */
function buildEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !BUILD_ONLY_FROM_FILES.test(k)))
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else yield path
  }
}

/** the website must point to the real app and to itself, not to the local fallbacks of prerender.ts */
function checkWebsite(dir) {
  const build = JSON.parse(readFileSync('website/_build/build.json', 'utf8'))
  for (const [key, variable] of [['appUrl', 'PUBLIC_APP_URL'], ['siteUrl', 'PUBLIC_SITE_URL']])
    if (!build[key]?.startsWith('https://') || LOCAL_ADDRESS.test(build[key]))
      fail(`Website: ${variable} fehlt oder ist keine https-Adresse (${build[key]}), in .env.public eintragen. Nichts hochgeladen.`)
  if (new URL(build.appUrl).host === new URL(build.siteUrl).host)
    fail('Website: PUBLIC_APP_URL und PUBLIC_SITE_URL zeigen auf dieselbe Adresse (App gehört nach app.<domain>). Nichts hochgeladen.')
  for (const file of files(dir))
    if (/\.(html|xml|txt|svg)$/.test(file) && LOCAL_ADDRESS.test(readFileSync(file, 'utf8')))
      fail(`${file} enthält eine lokale Adresse. Nichts hochgeladen.`)
  console.log(`– Website zeigt auf die App ${build.appUrl}, Adresse ${build.siteUrl}`)
}

function run(cmd, cmdArgs) {
  const result = spawnSync(cmd, cmdArgs, { stdio: 'inherit', env: buildEnv() })
  if (result.status !== 0) fail(`${cmd} ${cmdArgs.join(' ')} ist fehlgeschlagen`)
}

// --- checks before anything is built ---
const branch = git('rev-parse', '--abbrev-ref', 'HEAD')
if (branch !== 'main' && !flags.has('--allow-branch'))
  fail(`Deploy nur von main (aktuell: ${branch}). Absichtlich von hier? Dann mit -- --allow-branch.`)
const dirty = git('status', '--porcelain') !== ''
if (dirty && !flags.has('--allow-dirty'))
  fail('Es gibt nicht committete Änderungen. Erst committen (oder mit -- --allow-dirty).')
if (chosen.some(n => TARGETS[n].app) && !existsSync('public/dict/en-de/index.json'))
  fail('Das Wörterbuch fehlt (public/dict/). Einmal `npm run build:dict` ausführen.')

const env = projectNames()
const commit = git('rev-parse', 'HEAD')
const message = git('log', '-1', '--format=%s')

for (const name of chosen) {
  const target = TARGETS[name]
  const project = (env[target.projectVar] ?? process.env[target.projectVar])?.trim()
  console.log(`\n=== ${target.label} ===`)
  if (!project) {
    console.log(`– übersprungen: ${target.projectVar} fehlt in .env (siehe docs/veroeffentlichen.md)`)
    continue
  }
  run('npm', ['run', target.script])
  for (const file of files(target.dir)) {
    if (!/\.(js|mjs|html)$/.test(file)) continue
    const text = readFileSync(file, 'utf8')
    if (text.includes(E2E_CLIENT_ID)) fail(`${file} enthält die E2E-Test-Client-ID. Nichts hochgeladen.`)
    if (text.includes(MISSING_IMPRINT))
      fail(`${file}: Impressum-Angaben fehlen (IMPRESSUM_* in .env.public, docs/veroeffentlichen.md). Nichts hochgeladen.`)
  }
  for (const page of target.pages)
    if (!existsSync(join(target.dir, page))) fail(`${target.dir}/${page} fehlt. Nichts hochgeladen.`)
  if (!target.app) checkWebsite(target.dir)
  if (dryRun) {
    console.log(`– Probelauf: ${target.dir}/ gebaut, nicht hochgeladen (Projekt ${project})`)
    continue
  }
  run('npx', [
    'wrangler',
    'pages',
    'deploy',
    target.dir,
    '--project-name',
    project,
    '--branch',
    'main',
    '--commit-hash',
    commit,
    '--commit-message',
    message,
    `--commit-dirty=${dirty}`,
  ])
  console.log(`✓ ${target.label} hochgeladen`)
}
