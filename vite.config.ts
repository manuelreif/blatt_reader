/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { authGate, type AuthEnv } from './server/auth.ts'
import { collectLicenses, packageDirOf, thirdPartyText, type PackageLicense } from './server/licenses.ts'
import { memoryAttemptStore } from './server/loginLimit.ts'
import { imprintFromEnv, legalPages, repoWebUrl, type SiteInfo } from './server/pages.ts'
import { headersFile, routesJson } from './server/pagesConfig.ts'
import { handleTranslate, type TranslateEnv } from './server/translate.ts'
import { parseEdition, type Edition } from './src/edition.ts'

const readBody = async (req: IncomingMessage) => {
  const chunks: Buffer[] = []
  for await (const chunk of req) chunks.push(chunk as Buffer)
  return Buffer.concat(chunks)
}

const toRequest = async (req: IncomingMessage, withBody: boolean) => {
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
  return new Request(`http://${req.headers.host ?? 'localhost'}${req.url ?? '/'}`, {
    method: req.method,
    headers,
    body: withBody && req.method === 'POST' ? await readBody(req) : undefined,
  })
}

const send = async (res: ServerResponse, response: Response) => {
  res.statusCode = response.status
  response.headers.forEach((value, key) => {
    if (key !== 'set-cookie') res.setHeader(key, value)
  })
  const cookies = response.headers.getSetCookie()
  if (cookies.length) res.setHeader('set-cookie', cookies)
  res.end(Buffer.from(await response.arrayBuffer()))
}

// Same handlers as the Cloudflare Pages Functions, mounted in the dev and preview server.
function devServerApi(env: TranslateEnv & AuthEnv): Plugin {
  const gate: Connect.NextHandleFunction = (req, res, next) => {
    // runs without APP_PASSWORD too: the gate also serves the public privacy page
    // only the login form needs the body; other requests (e.g. /api/translate) keep their stream
    const isLogin = (req.url ?? '').split('?')[0] === '/login'
    void toRequest(req, isLogin)
      .then(request => authGate(request, env, { ip: req.socket.remoteAddress }))
      .then(async decision => {
        if ('response' in decision) return send(res, decision.response)
        if (decision.setCookie) res.setHeader('set-cookie', decision.setCookie)
        next()
      })
      .catch(next)
  }
  const translate: Connect.NextHandleFunction = (req, res, next) => {
    void toRequest(req, true)
      .then(request => handleTranslate(request, env))
      .then(response => send(res, response))
      .catch(next)
  }
  return {
    name: 'dev-server-api',
    configureServer(server) {
      server.middlewares.use(gate)
      server.middlewares.use('/api/translate', translate)
    },
    configurePreviewServer(server) {
      server.middlewares.use(gate)
      server.middlewares.use('/api/translate', translate)
    },
  }
}

// foliate-js renders book content in same-origin blob: iframes. A strict CSP keeps
// scripts embedded in EPUBs from running (see foliate-js README, "Security").
// Only in production: the Vite dev server needs inline scripts for hot reload.
// Google: login script (Identity Services) and the Drive REST API (src/drive/);
// Gemini API for the optional live AI (src/enrich/gemini.ts). The public edition also loads
// Google's file picker (src/drive/picker.ts): its loader and scripts from apis.google.com, the
// picker itself is a frame from docs.google.com.
const cspFor = (edition: Edition) => {
  const picker = edition === 'public'
  return [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client${picker ? ' https://apis.google.com' : ''}`,
    "style-src 'self' 'unsafe-inline' blob:",
    "img-src 'self' blob: data:",
    "font-src 'self' blob: data:",
    "connect-src 'self' blob: data: https://www.googleapis.com https://accounts.google.com/gsi/ https://generativelanguage.googleapis.com",
    `frame-src 'self' blob: https://accounts.google.com/gsi/${picker ? ' https://docs.google.com' : ''}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
  ].join('; ')
}

// Cloudflare Pages files that differ per edition (server/pagesConfig.ts), written into the build output.
const pagesFilesPlugin = (edition: Edition): Plugin => ({
  name: 'pages-files',
  apply: 'build',
  generateBundle() {
    const routes = routesJson(edition)
    if (routes) this.emitFile({ type: 'asset', fileName: '_routes.json', source: routes })
    this.emitFile({ type: 'asset', fileName: '_headers', source: headersFile(edition) })
  },
})

/** The service worker is built by workbox-build outside the app bundle; its runtime comes from these. */
const SW_PACKAGES = ['workbox-core', 'workbox-precaching', 'workbox-routing', 'workbox-strategies', 'workbox-expiration']

function siteInfo(edition: Edition, env: Record<string, string>, packages: PackageLicense[]): SiteInfo {
  const copyright = readFileSync('LICENSE', 'utf8').match(/^Copyright .*$/m)?.[0] ?? 'Copyright der Autorinnen und Autoren'
  let dictionary: SiteInfo['dictionary']
  try {
    const index = JSON.parse(readFileSync('public/dict/en-de/index.json', 'utf8')) as { source: string; license: string }
    dictionary = { source: index.source, license: index.license }
  } catch {
    // no dictionary built (npm run build:dict): the page names Ding without its version
  }
  let remote: string | undefined
  try {
    remote = execFileSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  } catch {
    // not a git checkout, or no remote: SOURCE_URL in .env, else no link
  }
  return {
    edition,
    imprint: imprintFromEnv(env),
    sourceUrl: env.SOURCE_URL?.trim() || repoWebUrl(remote),
    copyright,
    dictionary,
    packages,
  }
}

const LEGAL_ROUTES: Record<string, string> = {
  '/datenschutz': 'datenschutz.html',
  '/impressum': 'impressum.html',
  '/lizenzen': 'lizenzen.html',
  '/third-party-licenses.txt': 'third-party-licenses.txt',
}

// Privacy notice, imprint and licenses (server/pages.ts) as static files of the build. The license list
// is what the bundle really contains: the packages of every rendered module. The dev server renders the
// pages on request (with the direct dependencies), the preview server serves the files of the build.
function legalPagesPlugin(edition: Edition, env: Record<string, string>, outDir: string): Plugin {
  const files = (packages: PackageLicense[]): Record<string, string> => ({
    ...legalPages(siteInfo(edition, env, packages)),
    'third-party-licenses.txt': thirdPartyText(packages),
  })
  const serve =
    (get: (file: string) => string | undefined): Connect.NextHandleFunction =>
    (req, res, next) => {
      const file = LEGAL_ROUTES[(req.url ?? '').split('?')[0]]
      const body = file ? get(file) : undefined
      if (body === undefined) return next()
      res.setHeader('content-type', file.endsWith('.txt') ? 'text/plain; charset=utf-8' : 'text/html; charset=utf-8')
      res.end(body)
    }
  return {
    name: 'legal-pages',
    generateBundle(_options, bundle) {
      const dirs = new Set<string>()
      for (const output of Object.values(bundle)) {
        if (output.type !== 'chunk') continue
        for (const [id, module] of Object.entries(output.modules)) {
          const dir = module.renderedLength > 0 ? packageDirOf(id) : null
          if (dir) dirs.add(dir)
        }
      }
      for (const name of SW_PACKAGES) dirs.add(join(process.cwd(), 'node_modules', name))
      for (const [fileName, source] of Object.entries(files(collectLicenses(dirs))))
        this.emitFile({ type: 'asset', fileName, source })
    },
    configureServer(server) {
      const deps = Object.keys((JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: object }).dependencies)
      server.middlewares.use(serve(file => files(collectLicenses(deps.map(d => join('node_modules', d))))[file]))
    },
    configurePreviewServer(server) {
      server.middlewares.use(
        serve(file => (existsSync(join(outDir, file)) ? readFileSync(join(outDir, file), 'utf8') : undefined)),
      )
    },
  }
}

const cspPlugin = (edition: Edition): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: cspFor(edition) }, injectTo: 'head-prepend' },
  ],
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // `--mode public` builds the public edition (src/edition.ts); VITE_EDITION=public does the same for the dev server
  const edition = parseEdition(mode === 'public' ? 'public' : env.VITE_EDITION)
  const isPublic = edition === 'public'
  const outDir = isPublic ? 'dist-public' : 'dist'
  return {
    define: {
      'import.meta.env.VITE_EDITION': JSON.stringify(edition),
      // The public edition has its own Google Cloud project (only the scope drive.file, see
      // docs/veroeffentlichen.md). Its IDs live under VITE_PUBLIC_*, so the private client ID from .env
      // never ends up in the public build; the app itself only reads VITE_GOOGLE_CLIENT_ID.
      // The picker (src/drive/picker.ts) also needs the project's API key and number.
      ...(isPublic
        ? {
            'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(env.VITE_PUBLIC_GOOGLE_CLIENT_ID ?? ''),
            'import.meta.env.VITE_GOOGLE_API_KEY': JSON.stringify(env.VITE_PUBLIC_GOOGLE_API_KEY ?? ''),
            'import.meta.env.VITE_GOOGLE_APP_ID': JSON.stringify(env.VITE_PUBLIC_GOOGLE_APP_ID ?? ''),
          }
        : {}),
    },
    // two editions side by side: `vite preview --mode public` serves dist-public
    build: { outDir },
    plugins: [
      react(),
      devServerApi(
        isPublic
          ? // the public edition as it runs on Cloudflare: no password, no server key, every device brings its own
            { DEEPL_API_URL: env.DEEPL_API_URL, DEEPL_REQUIRE_OWN_KEY: '1' }
          : {
              DEEPL_API_KEY: env.DEEPL_API_KEY,
              APP_TOKEN: env.APP_TOKEN,
              DEEPL_API_URL: env.DEEPL_API_URL,
              DEEPL_REQUIRE_OWN_KEY: env.DEEPL_REQUIRE_OWN_KEY,
              APP_PASSWORD: env.APP_PASSWORD,
              // counts failed logins while the server runs (Cloudflare: KV binding)
              LOGIN_ATTEMPTS: memoryAttemptStore(),
            },
      ),
      cspPlugin(edition),
      pagesFilesPlugin(edition),
      legalPagesPlugin(edition, env, outDir),
      VitePWA({
        registerType: 'autoUpdate',
        // registered by src/pwa/update.ts, which also reloads into a new version
        injectRegister: false,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'brand/*.svg'],
        manifest: {
          // id: without one Chrome derives it from start_url ('/'), so apps installed before keep their identity
          id: '/',
          name: 'Blatt-Reader',
          short_name: 'Blatt-Reader',
          description:
            'Englische Bücher lesen und Vokabeln lernen: Wort antippen, Übersetzung passend zum Satz, speichern und im Quiz wiederholen.',
          lang: 'de',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          categories: ['education', 'books'],
          background_color: '#f4efe3',
          theme_color: '#141f2d',
          icons: [
            { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
            { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
            { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
          // the larger install dialog on Android and desktop (`npm run screenshots` takes them anew; per
          // form_factor one aspect ratio, between 320 and 3840 px)
          screenshots: [
            {
              src: 'screenshots/narrow-1.jpg',
              sizes: '720x1280',
              type: 'image/jpeg',
              form_factor: 'narrow',
              label: 'Wort antippen: Wörterbuch und DeepL passend zum Satz',
            },
            {
              src: 'screenshots/narrow-2.jpg',
              sizes: '720x1280',
              type: 'image/jpeg',
              form_factor: 'narrow',
              label: 'Quiz: gespeicherte Wörter mit ihrem Satz wiederholen',
            },
            {
              src: 'screenshots/wide-1.jpg',
              sizes: '1920x1080',
              type: 'image/jpeg',
              form_factor: 'wide',
              label: 'Lesen und Nachschlagen am Computer',
            },
          ],
        },
        workbox: {
          // a new version takes over at once (src/pwa/update.ts then reloads); vite-plugin-pwa sets
          // these itself only while it injects its own registerSW.js, which injectRegister: false turns off
          skipWaiting: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,mjs,css,html,svg,png,webmanifest,bcmap,pfb,ttf}'],
          // screenshots: only the install dialog needs them, no reason to store them on every device
          globIgnores: ['dict/**', 'foliate-js/tests/**', 'foliate-js/rollup/**', '**/*.map', 'screenshots/**'],
          maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
          // /login and /logout are answered by the password gate, the legal pages are files of their own
          // (server/pages.ts): never the cached app instead
          navigateFallbackDenylist: [
            /^\/api\//,
            /^\/foliate-js\//,
            /^\/dict\//,
            /^\/login/,
            /^\/logout/,
            /^\/datenschutz/,
            /^\/impressum/,
            /^\/lizenzen/,
            /^\/licenses\//,
            /^\/third-party-licenses\.txt/,
          ],
          runtimeCaching: [
            {
              urlPattern: ({ url }) => url.pathname.startsWith('/dict/'),
              handler: 'CacheFirst',
              options: { cacheName: 'dict', expiration: { maxEntries: 800 } },
            },
          ],
        },
      }),
    ],
    server: { host: true },
    test: {
      environment: 'node',
      include: ['tests/**/*.test.ts'],
    },
  }
})
