// `npm run screenshots`: the pictures in the install dialog (manifest `screenshots`, vite.config.ts),
// taken from the public edition in the dev server. Not part of the E2E tests.
import { defineConfig, devices } from '@playwright/test'
import { fileURLToPath } from 'node:url'

const port = 5182

export default defineConfig({
  testDir: '.',
  testMatch: 'screenshots.spec.ts',
  timeout: 120_000,
  workers: 1,
  use: { baseURL: `http://localhost:${port}`, serviceWorkers: 'block' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `npx vite --mode public --port ${port} --strictPort`,
    cwd: fileURLToPath(new URL('../..', import.meta.url)),
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
  },
})
