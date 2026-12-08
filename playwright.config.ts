import { defineConfig, devices } from '@playwright/test'

// E2E_PREVIEW=1 runs the tests against the production build (with CSP and service worker).
// E2E_EDITION=public runs e2e/public.spec.ts against the public edition (src/edition.ts) instead of
// e2e/app.spec.ts against the private one, on its own ports so a running private dev server is never reused.
const preview = !!process.env.E2E_PREVIEW
export const E2E_PUBLIC = process.env.E2E_EDITION === 'public'
const port = (preview ? 4179 : 5179) + (E2E_PUBLIC ? 1 : 0)
/** the private production build runs behind the password gate (server/auth.ts) */
export const E2E_PASSWORD = 'e2e-password'
/** shows the Google Drive features in the dev server; the tests replace Google with a stub (e2e/drive.spec.ts) */
const E2E_GOOGLE_CLIENT_ID = 'e2e-client.apps.googleusercontent.com'

const mode = E2E_PUBLIC ? ' --mode public' : ''
/** operator details for the legal pages of the public dev server (server/pages.ts); they win over .env.public */
export const E2E_IMPRINT = { IMPRESSUM_NAME: 'E2E Betreiberin', IMPRESSUM_ADDRESS: 'Testweg 1 | 1000 Prüfstadt', IMPRESSUM_EMAIL: 'e2e@example.org' }

const serverEnv = (): Record<string, string> => {
  // the preview serves the build as it is: Drive tests only run if that build had a client ID
  if (preview) return E2E_PUBLIC ? {} : { APP_PASSWORD: E2E_PASSWORD }
  return E2E_PUBLIC
    ? { VITE_PUBLIC_GOOGLE_CLIENT_ID: process.env.VITE_PUBLIC_GOOGLE_CLIENT_ID ?? E2E_GOOGLE_CLIENT_ID, ...E2E_IMPRINT }
    : { VITE_GOOGLE_CLIENT_ID: process.env.VITE_GOOGLE_CLIENT_ID ?? E2E_GOOGLE_CLIENT_ID }
}

export default defineConfig({
  testDir: 'e2e',
  testIgnore: E2E_PUBLIC ? 'app.spec.ts' : 'public.spec.ts',
  globalSetup: './e2e/make-fixtures.mjs',
  timeout: 60_000,
  use: {
    baseURL: `http://localhost:${port}`,
    permissions: ['clipboard-read', 'clipboard-write'],
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } }],
  webServer: {
    command: `npx vite${preview ? ' preview' : ''}${mode} --port ${port} --strictPort`,
    url: `http://localhost:${port}`,
    reuseExistingServer: !preview,
    env: serverEnv(),
  },
})
