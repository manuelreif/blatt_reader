/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { authGate, type AuthEnv } from './server/auth.ts'
import { memoryAttemptStore } from './server/loginLimit.ts'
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
// Gemini API for the optional live AI (src/enrich/gemini.ts).
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval' https://accounts.google.com/gsi/client",
  "style-src 'self' 'unsafe-inline' blob:",
  "img-src 'self' blob: data:",
  "font-src 'self' blob: data:",
  "connect-src 'self' blob: data: https://www.googleapis.com https://accounts.google.com/gsi/ https://generativelanguage.googleapis.com",
  "frame-src 'self' blob: https://accounts.google.com/gsi/",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
].join('; ')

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

const cspPlugin = (): Plugin => ({
  name: 'csp-meta',
  apply: 'build',
  transformIndexHtml: () => [
    { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP }, injectTo: 'head-prepend' },
  ],
})

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  // `--mode public` builds the public edition (src/edition.ts); VITE_EDITION=public does the same for the dev server
  const edition = parseEdition(mode === 'public' ? 'public' : env.VITE_EDITION)
  const isPublic = edition === 'public'
  return {
    define: {
      'import.meta.env.VITE_EDITION': JSON.stringify(edition),
      // The public edition has its own Google Cloud project (only the scope drive.file, see
      // docs/veroeffentlichen.md). Its IDs live under VITE_PUBLIC_*, so the private client ID from .env
      // never ends up in the public build; the app itself only reads VITE_GOOGLE_CLIENT_ID.
      ...(isPublic ? { 'import.meta.env.VITE_GOOGLE_CLIENT_ID': JSON.stringify(env.VITE_PUBLIC_GOOGLE_CLIENT_ID ?? '') } : {}),
    },
    // two editions side by side: `vite preview --mode public` serves dist-public
    build: { outDir: isPublic ? 'dist-public' : 'dist' },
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
      cspPlugin(),
      pagesFilesPlugin(edition),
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
          // /login, /logout and /datenschutz are answered by the password gate on the server, never from the cache
          navigateFallbackDenylist: [/^\/api\//, /^\/foliate-js\//, /^\/dict\//, /^\/login/, /^\/logout/, /^\/datenschutz/],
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
