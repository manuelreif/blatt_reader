// Builds and uploads the editions (src/edition.ts) to Cloudflare Pages, each into its own project:
//
//   npm run deploy            both, the private one first
//   npm run deploy:private    only the owner's instance
//   npm run deploy:public     only the public one
//
// Options (after `--`, e.g. `npm run deploy -- --dry-run`):
//   --dry-run        build and check, upload nothing
//   --allow-branch   deploy from a branch other than main
//   --allow-dirty    deploy with uncommitted changes
//
// The project names stay out of the repo (it is public): .env holds
//   CF_PAGES_PROJECT_PRIVATE=<projekt>
//   CF_PAGES_PROJECT_PUBLIC=<projekt>
// (or the same variables in the environment). A target without a name is skipped with a note (for
// example before the public project exists).
//
// Every run builds fresh, from the .env files only: VITE_* variables of the calling shell are dropped,
// so a test build (VITE_GOOGLE_CLIENT_ID=e2e-client…, see CLAUDE.md) can never be uploaded by accident.
// A check afterwards makes sure of that once more. It also refuses a build whose legal pages lack the
// operator's details (IMPRESSUM_* in .env.public, server/pages.ts marks the gap).

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'

const TARGETS = {
  private: { script: 'build', dir: 'dist', projectVar: 'CF_PAGES_PROJECT_PRIVATE', label: 'private Ausgabe' },
  public: { script: 'build:public', dir: 'dist-public', projectVar: 'CF_PAGES_PROJECT_PUBLIC', label: 'öffentliche Ausgabe' },
}
const E2E_CLIENT_ID = 'e2e-client.apps.googleusercontent.com'
/** MISSING_IMPRINT in server/pages.ts (tests/pages.test.ts keeps both the same) */
const MISSING_IMPRINT = 'data-missing="impressum"'

const args = process.argv.slice(2)
const flags = new Set(args.filter(a => a.startsWith('--')))
const names = args.filter(a => !a.startsWith('--'))
for (const f of flags)
  if (!['--dry-run', '--allow-branch', '--allow-dirty'].includes(f)) fail(`Unbekannte Option ${f}`)
for (const n of names) if (!(n in TARGETS)) fail(`Unbekanntes Ziel „${n}“ (private oder public)`)
const chosen = names.length ? names : ['private', 'public']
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

/** the calling environment minus VITE_* (the build reads those from the .env files only) */
function buildEnv() {
  return Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('VITE_')))
}

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) yield* files(path)
    else yield path
  }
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
if (!existsSync('public/dict/en-de/index.json'))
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
  for (const page of ['datenschutz.html', 'lizenzen.html'])
    if (!existsSync(join(target.dir, page))) fail(`${target.dir}/${page} fehlt. Nichts hochgeladen.`)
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
