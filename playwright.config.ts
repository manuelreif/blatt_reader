import { defineConfig, devices } from '@playwright/test'

// E2E_PREVIEW=1 runs the tests against the production build (with CSP and service worker).
// E2E_EDITION=public runs e2e/public.spec.ts against the public edition (src/edition.ts) instead of
// e2e/app.spec.ts against the private one, on its own ports so a running private dev server is never reused.
// E2E_EDITION=website builds the website (website/, Quarto) with test addresses and runs e2e/website.spec.ts
// against it, served with its _headers like Cloudflare Pages (e2e/serve-website.mjs, port 4181).
const preview = !!process.env.E2E_PREVIEW
export const E2E_PUBLIC = process.env.E2E_EDITION === 'public'
const E2E_WEBSITE = process.env.E2E_EDITION === 'website'
const port = E2E_WEBSITE ? 4181 : (preview ? 4179 : 5179) + (E2E_PUBLIC ? 1 : 0)
/** the private production build runs behind the password gate (server/auth.ts) */
export const E2E_PASSWORD = 'e2e-password'
/** shows the Google Drive features in the dev server; the tests replace Google with a stub (e2e/drive.spec.ts) */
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

export default defineConfig({
  testDir: 'e2e',
  testMatch: E2E_WEBSITE ? 'website.spec.ts' : E2E_PUBLIC ? 'public.spec.ts' : 'app.spec.ts',
  globalSetup: E2E_WEBSITE ? undefined : './e2e/make-fixtures.mjs',
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${port}`,
    permissions: ['clipboard-read', 'clipboard-write'],
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
  webServer,
})
