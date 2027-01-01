import { defineConfig, devices } from '@playwright/test'

// E2E_PREVIEW=1 runs against the production build, and there only the tests for what the build changes: CSP,
// service worker, password gate, legal pages, and the parts loaded without the bundler. They carry the tag
// @build (also run against the dev server) or @build-only (pointless there). E2E_PREVIEW=all runs every test
// against the build, e.g. after an update of Vite or the PWA plugin.
// E2E_EDITION=public runs e2e/public.spec.ts against the public edition (src/edition.ts) instead of
// e2e/app.spec.ts against the private one, on its own ports so a running private dev server is never reused.
// E2E_EDITION=website builds the website (website/, Quarto) with test addresses and runs e2e/website.spec.ts
// against it, served with its _headers like Cloudflare Pages (e2e/serve-website.mjs, port 4181).
// E2E_IPAD=1 runs e2e/ipad.spec.ts in WebKit as an iPad, against the public edition. Set by
// `npm run e2e:ipad` (scripts/e2e-ipad.mjs), which brings the WebKit versions iPads really have.
const preview = !!process.env.E2E_PREVIEW
const E2E_IPAD = !!process.env.E2E_IPAD
export const E2E_PUBLIC = E2E_IPAD || process.env.E2E_EDITION === 'public'
const E2E_WEBSITE = process.env.E2E_EDITION === 'website'
const port = E2E_WEBSITE ? 4181 : (preview ? 4179 : 5179) + (E2E_PUBLIC ? 1 : 0)
/** the private production build runs behind the password gate (server/auth.ts) */
export const E2E_PASSWORD = 'e2e-password'
/** shows the Google Drive features in the dev server; the tests replace Google with a stub */
const E2E_GOOGLE_CLIENT_ID = 'e2e-client.apps.googleusercontent.com'
/** what the public dev server hands Google's picker (src/drive/picker.ts); e2e/public.spec.ts checks it arrives */
export const E2E_PICKER = { VITE_PUBLIC_GOOGLE_API_KEY: 'e2e-picker-key', VITE_PUBLIC_GOOGLE_APP_ID: '123456789' }

const mode = E2E_PUBLIC ? ' --mode public' : ''
/** operator details for the legal pages of the public dev server (server/pages.ts); they win over .env.public */
export const E2E_IMPRINT = { IMPRESSUM_NAME: 'E2E Betreiberin', IMPRESSUM_ADDRESS: 'Testweg 1 | 1000 Prüfstadt', IMPRESSUM_EMAIL: 'e2e@example.org' }
/** addresses the website is built with in its tests (website/prerender.ts; the shell wins over .env.public) */
export const E2E_SITE = { PUBLIC_APP_URL: 'https://app.example.org/', PUBLIC_SITE_URL: `http://localhost:${port}/`, SOURCE_URL: 'https://example.org/blatt-reader' }

const serverEnv = (): Record<string, string> => {
  // the preview serves the build as it is: Drive tests only run if that build had a client ID
  if (preview) return E2E_PUBLIC ? {} : { APP_PASSWORD: E2E_PASSWORD }
  return E2E_PUBLIC
    ? { VITE_PUBLIC_GOOGLE_CLIENT_ID: process.env.VITE_PUBLIC_GOOGLE_CLIENT_ID ?? E2E_GOOGLE_CLIENT_ID, ...E2E_PICKER, ...E2E_IMPRINT }
    : { VITE_GOOGLE_CLIENT_ID: process.env.VITE_GOOGLE_CLIENT_ID ?? E2E_GOOGLE_CLIENT_ID }
}

const webServer = E2E_WEBSITE
  ? {
      // always a fresh build with the test addresses, never a running preview with the real ones
      command: `npm run build:website && node e2e/serve-website.mjs dist-website ${port}`,
      url: `http://localhost:${port}/`,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { ...E2E_SITE, ...E2E_IMPRINT },
    }
  : {
      command: `npx vite${preview ? ' preview' : ''}${mode} --port ${port} --strictPort`,
      url: `http://localhost:${port}`,
      reuseExistingServer: !preview,
      env: serverEnv(),
    }

const chromium = {
  name: 'chromium',
  use: {
    ...devices['Desktop Chrome'],
    viewport: { width: 1280, height: 800 },
    // (WebKit does not know these permissions and refuses to start with them)
    permissions: ['clipboard-read', 'clipboard-write'],
  },
}
const ipad = {
  name: 'ipad',
  use: {
    ...devices['iPad Pro 11'],
    viewport: { width: 820, height: 1180 },
    // Safari on the iPad calls itself a Mac; only the touch screen tells them apart
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
  },
}

export default defineConfig({
  testDir: 'e2e',
  testMatch: E2E_WEBSITE ? 'website.spec.ts' : E2E_IPAD ? 'ipad.spec.ts' : E2E_PUBLIC ? 'public.spec.ts' : 'app.spec.ts',
  // (the website is always built, and the iPad suite runs completely in both cases)
  grep: preview && process.env.E2E_PREVIEW !== 'all' && !E2E_IPAD ? /@build/ : undefined,
  grepInvert: preview ? undefined : /@build-only/,
  globalSetup: E2E_WEBSITE ? undefined : './e2e/make-fixtures.mjs',
  timeout: 60_000,
  // every iPad test has its own browser profile, so they can run side by side
  fullyParallel: E2E_IPAD,
  use: {
    baseURL: `http://localhost:${port}`,
    trace: 'retain-on-failure',
  },
  projects: [E2E_IPAD ? ipad : chromium],
  webServer,
})
