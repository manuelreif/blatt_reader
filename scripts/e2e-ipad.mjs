// Runs e2e/ipad.spec.ts in the WebKit versions iPads really have:
//
//   npm run e2e:ipad                    all versions below
//   npm run e2e:ipad -- 18.5            only one
//   npm run e2e:ipad -- 26.0 -g PDF     everything after the version goes to `playwright test`
//   E2E_PREVIEW=1 npm run e2e:ipad      against dist-public/ (npm run build:public first)
//
// Every browser on an iPad (Chrome too) is WebKit in the version of iPadOS. The installed Playwright
// only brings the newest one, which has things older iPads lack (the missing Map.getOrInsertComputed that
// kept PDFs from opening). So an older Playwright runs in its official container, with the repo mounted and
// its own @playwright/test laid over node_modules. Needs podman (or docker, CONTAINER=docker), no sudo.
//
// Downloads once: the image (about 1 GB), the packages and the older WebKit into .cache/ipad/.
// It is WebKit on Linux, not iPadOS: no home screen, no Files app, no native text selection by finger.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * WebKit version → first Playwright release that ships it (release notes, "Browser Versions"). The first
 * one, because Playwright builds WebKit from its development branch: later releases that still say 26.0
 * already have parts of 26.2.
 */
const VERSIONS = {
  18.5: '1.53.2',
  '26.0': '1.54.2',
}
const IMAGE = 'mcr.microsoft.com/playwright:v1.58.0-noble'

const root = fileURLToPath(new URL('..', import.meta.url))
const container = process.env.CONTAINER ?? 'podman'
const args = process.argv.slice(2)
const chosen = args[0] in VERSIONS ? [args.shift()] : Object.keys(VERSIONS)

const cache = resolve(root, '.cache/ipad')

/** @playwright/test in the version of that WebKit */
function packages(version) {
  const dir = join(cache, `pw-${version}`)
  if (!existsSync(join(dir, 'node_modules/@playwright/test'))) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'package.json'), '{ "private": true }\n')
    execFileSync('npm', ['install', '--no-audit', '--no-fund', `@playwright/test@${version}`], { cwd: dir, stdio: 'inherit' })
  }
  return join(dir, 'node_modules')
}

/** Runs a command in the container; resolves with its exit code and what it printed. */
function run(version, command) {
  const modules = packages(version)
  // a folder per version: `playwright install` clears away browsers of other versions
  const browsers = join(cache, `browsers-${version}`)
  mkdirSync(browsers, { recursive: true })
  const overlay = ['@playwright', 'playwright', 'playwright-core'].flatMap(p => ['-v', `${join(modules, p)}:/work/node_modules/${p}:ro`])
  const env = ['E2E_IPAD=1', 'PLAYWRIGHT_BROWSERS_PATH=/browsers', ...(process.env.E2E_PREVIEW ? ['E2E_PREVIEW=1'] : [])]
  const child = spawn(
    container,
    [
      'run', '--rm', '--init', '--ipc=host',
      '-v', `${root}:/work`,
      ...overlay,
      '-v', `${browsers}:/browsers`,
      // Vite's prebundled dependencies: not the ones of a dev server running on the host
      '--tmpfs', '/work/node_modules/.vite',
      ...env.flatMap(e => ['-e', e]),
      '-w', '/work',
      IMAGE,
      ...command,
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let output = ''
  child.stdout.on('data', d => (output += d))
  child.stderr.on('data', d => (output += d))
  return new Promise(done => {
    child.on('error', e => done({ status: 1, output: `${container}: ${e.message}` }))
    child.on('close', status => done({ status, output }))
  })
}

const cli = ['node', 'node_modules/@playwright/test/cli.js']
for (const webkit of chosen) packages(VERSIONS[webkit])

// side by side, each version in its own container; its output comes in one piece at the end
const results = await Promise.all(
  chosen.map(async webkit => {
    const version = VERSIONS[webkit]
    let result = await run(version, [...cli, 'install', 'webkit'])
    if (!result.status) result = await run(version, [...cli, 'test', '--workers=3', '--output', `test-results/ipad-${webkit}`, ...args])
    console.log(`\n▶ iPad, WebKit ${webkit} (Playwright ${version})\n${result.output}`)
    return { webkit, ok: !result.status }
  }),
)
const failed = results.filter(r => !r.ok).map(r => r.webkit)
if (failed.length) {
  console.error(`\n✗ iPad-Tests fehlgeschlagen: WebKit ${failed.join(', ')}`)
  process.exit(1)
}
console.log(`\n✓ iPad-Tests bestanden: WebKit ${chosen.join(', ')}`)
