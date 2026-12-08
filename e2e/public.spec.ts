// The public edition (src/edition.ts): `E2E_EDITION=public npm run e2e`, against the production build
// with `npm run build:public && E2E_PREVIEW=1 E2E_EDITION=public npm run e2e`. The private edition's
// tests (password gate, folder sync …) are in app.spec.ts.
import { expect, test, type Page } from '@playwright/test'
import { E2E_IMPRINT } from '../playwright.config'
import { bookFrame, clickWord, fixture } from './helpers'

/** A fresh device starts in the setup assistant; most tests skip it. */
async function skipSetup(page: Page) {
  await page.goto('/')
  await page.getByTestId('setup-skip').click()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
}

const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

test('opens without a password, in the setup assistant', async ({ page }) => {
  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  expect(page.url()).not.toContain('/login')
  await expect(page.getByRole('heading', { name: 'Willkommen beim Blatt-Reader' })).toBeVisible()
})

test('setup assistant: keys with guides, install help, finish; again from the settings', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 })
  const deepl: (string | undefined)[] = []
  await page.route('**/api/translate', async route => {
    deepl.push(route.request().headers()['x-deepl-key'])
    await route.fulfill({ json: { translation: 'Ufer', billedCharacters: 4, keySource: 'own' } })
  })
  const gemini: (string | undefined)[] = []
  await page.route('https://generativelanguage.googleapis.com/**', async route => {
    gemini.push(route.request().headers()['x-goog-api-key'])
    await route.fulfill({ json: { candidates: [{ content: { parts: [{ text: 'Ufer' }] } }] } })
  })

  await page.goto('/')
  const steps = page.locator('.setup-steps')
  await expect(steps).toHaveAttribute('aria-label', 'Schritt 1 von 5')
  await expect(page.getByRole('link', { name: 'Datenschutz' })).toHaveAttribute('href', '/datenschutz')
  expect(await noSideScroll(page)).toBe(true)
  await page.getByTestId('setup-next').click()

  // DeepL: the guide is open, its links open in a new tab
  await expect(page.getByRole('heading', { name: 'Übersetzung mit DeepL' })).toBeVisible()
  await expect(steps).toHaveAttribute('aria-label', 'Schritt 2 von 5')
  const deeplGuide = page.getByTestId('deepl-help').locator('details')
  await expect(deeplGuide).toHaveAttribute('open', '')
  await expect(deeplGuide.getByRole('link', { name: 'deepl.com/pro-api' })).toHaveAttribute('target', '_blank')
  await expect(deeplGuide.getByRole('link', { name: 'Konto → API-Schlüssel' })).toHaveAttribute(
    'href',
    'https://www.deepl.com/your-account/keys',
  )
  await expect(page.getByTestId('setup-next')).toHaveText('Später')
  expect(await noSideScroll(page)).toBe(true)
  await page.getByTestId('deepl-key').fill('1234abcd-ef:fx')
  await page.getByTestId('deepl-test').click()
  await expect(page.getByTestId('deepl-test-result')).toHaveText('OK: „bank“ → „Ufer“ (abgerechnet: 4 Zeichen, eigener Key)')
  expect(deepl).toEqual(['1234abcd-ef:fx'])
  await expect(page.getByTestId('setup-next')).toHaveText('Weiter')
  await page.getByTestId('setup-next').click()

  // Gemini: test with the key, then go back and forth (the keys stay)
  await expect(page.getByRole('heading', { name: 'Live-KI mit Gemini' })).toBeVisible()
  await expect(page.getByTestId('gemini-help').getByRole('link', { name: 'aistudio.google.com/apikey' })).toBeVisible()
  await page.getByTestId('gemini-key').fill('AIza-test')
  await page.getByTestId('gemini-test').click()
  await expect(page.getByTestId('gemini-test-result')).toHaveText('OK: „bank“ → „Ufer“')
  expect(gemini).toEqual(['AIza-test'])
  await page.getByTestId('setup-back').click()
  await expect(page.getByTestId('deepl-key')).toHaveValue('1234abcd-ef:fx')
  await page.getByTestId('setup-next').click()
  await page.getByTestId('setup-next').click()

  // install: headless Chromium does not offer installation, so the menu guide is open
  await expect(page.getByRole('heading', { name: 'App installieren' })).toBeVisible()
  await expect(page.getByTestId('install-hint')).toHaveAttribute('open', '')
  await expect(page.getByTestId('install-hint')).toContainText('Im Browser öffnen')
  await expect(page.getByTestId('install-hint')).not.toContainText('Anmelden')
  expect(await noSideScroll(page)).toBe(true)
  // the browser offers it after all (Chrome's engagement check passed): the button appears right here
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true }) as Event & Record<string, unknown>
    e.prompt = async () => {}
    e.userChoice = Promise.resolve({ outcome: 'accepted' })
    window.dispatchEvent(e)
  })
  await page.getByTestId('install-app').click()
  await expect(page.getByTestId('setup-installed')).toBeVisible()

  // a reload (like opening the installed app) stays on this step
  await page.reload()
  await expect(page.getByRole('heading', { name: 'App installieren' })).toBeVisible()
  await page.getByTestId('setup-next').click()
  await expect(page.getByTestId('setup-summary')).toContainText('✓ DeepL: eigener Key eingetragen')
  await expect(page.getByTestId('setup-summary')).toContainText('✓ Gemini: eigener Key eingetragen')
  await expect(page.getByTestId('setup-skip')).toHaveCount(0)
  await page.getByTestId('setup-finish').click()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()

  await page.goto('/#/settings')
  await page.getByTestId('setup-restart').click()
  await expect(page).toHaveURL(/#\/setup$/)
  await expect(page.getByRole('heading', { name: 'Willkommen beim Blatt-Reader' })).toBeVisible()
  await page.getByTestId('setup-skip').click()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
})

test('the DeepL proxy never uses a server key: without an own key it asks for one', async ({ request }) => {
  const res = await request.post('/api/translate', { data: { text: 'bank', context: 'the river bank' } })
  expect(res.status()).toBe(403)
  expect(((await res.json()) as { error: string }).error).toContain('eigenen DeepL-Key')
})

test('Google Drive stays hidden until the picker mode exists', async ({ page }) => {
  await skipSetup(page)
  await page.goto('/#/settings')
  await expect(page.getByRole('heading', { name: 'Google Drive' })).toBeVisible()
  await expect(page.getByText('Mit Google verbinden')).toHaveCount(0)
})

test('without an own DeepL key the popups offer to enter one; with a key DeepL works', async ({ page }) => {
  const sent: (string | undefined)[] = []
  await page.route('**/api/translate', async route => {
    sent.push(route.request().headers()['x-deepl-key'])
    await route.fulfill({ json: { translation: 'Schätzer', billedCharacters: 9, keySource: 'own' } })
  })
  await skipSetup(page)
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  await expect(page).toHaveURL(/#\/read\//)
  const frame = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, frame, 'estimator', 1)
  const sheet = page.getByTestId('lookup-sheet')
  await expect(sheet).toContainText('Schätzfunktion') // the offline dictionary works without any key
  await expect(page.getByTestId('deepl-request')).toHaveCount(0)
  const link = page.getByTestId('deepl-nokey')
  await expect(link).toHaveText('DeepL-Key eintragen')
  expect(sent).toEqual([]) // nothing went to the server

  await link.click()
  await expect(page).toHaveURL(/#\/settings\/deepl$/)
  await expect(page.getByRole('heading', { name: 'Übersetzung' })).toBeInViewport()
  await expect(page.getByTestId('deepl-test')).toBeDisabled()
  // the public edition has no app token and no server key
  await expect(page.getByText('App-Token')).toHaveCount(0)
  await expect(page.getByTestId('deepl-key')).toHaveAttribute('placeholder', /:fx/)
  await page.getByTestId('deepl-key').fill('1234abcd-ef:fx')
  await page.getByTestId('deepl-test').click()
  await expect(page.getByText('OK: „bank“ → „Schätzer“')).toBeVisible()
  expect(sent).toEqual(['1234abcd-ef:fx'])

  await page.goBack() // back into the book
  await expect(page).toHaveURL(/#\/read\//)
  const again = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, again, 'estimator', 1)
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('translation-input')).toHaveValue('Schätzer')
})

test("Chrome's own check: installable, manifest without errors", async ({ page }) => {
  test.skip(!process.env.E2E_PREVIEW, 'needs the service worker of the production build')
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  const cdp = await page.context().newCDPSession(page)
  const manifest = await cdp.send('Page.getAppManifest')
  expect(manifest.errors).toEqual([])
  const parsed = JSON.parse(manifest.data ?? '{}') as { id?: string; screenshots?: { src: string }[] }
  expect(parsed.id).toBe('/')
  for (const shot of parsed.screenshots ?? []) {
    const res = await page.request.get(`/${shot.src}`)
    expect(res.status(), shot.src).toBe(200)
    expect(res.headers()['content-type'], shot.src).toContain('image/jpeg')
  }
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  // Playwright's browser contexts count as incognito, where Chrome never installs; everything else must pass
  expect(installabilityErrors.map(e => e.errorId).filter(id => id !== 'in-incognito')).toEqual([])
})

test('legal pages: static files, linked from the app, every license text there', async ({ page, request }) => {
  await skipSetup(page)
  // production build: the service worker must let the pages through instead of answering with the app
  if (process.env.E2E_PREVIEW) await page.evaluate(() => navigator.serviceWorker.ready)
  await page.goto('/#/settings')
  const links = page.getByTestId('legal-links')
  await expect(links.getByRole('link')).toHaveText(['Datenschutz', 'Impressum', 'Lizenzen und Quellcode'])

  await links.getByRole('link', { name: 'Impressum' }).click()
  await expect(page).toHaveURL(/\/impressum$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Impressum' })).toBeVisible()
  // the dev server gets the test details; a production build has whatever .env.public held
  if (!process.env.E2E_PREVIEW) {
    await expect(page.locator('article')).toContainText(E2E_IMPRINT.IMPRESSUM_NAME)
    await expect(page.locator('article')).toContainText('Testweg 1')
    await expect(page.locator('[data-missing]')).toHaveCount(0)
  }

  await page.getByRole('link', { name: 'Datenschutz' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Datenschutz' })).toBeVisible()
  await expect(page.locator('article')).toContainText('Cookies setzt die App keine')
  await expect(page.locator('article')).not.toContainText('Passwort')

  await page.getByRole('link', { name: 'Lizenzen' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Lizenzen' })).toBeVisible()
  await expect(page.locator('article')).toContainText('GNU General Public License')
  await expect(page.locator('article')).toContainText('foliate-js')
  const local = await page.locator('article a[href^="/"]').evaluateAll(as => as.map(a => a.getAttribute('href')!))
  expect(local.length).toBeGreaterThan(5)
  for (const href of local) {
    const res = await request.get(href)
    expect(res.status(), href).toBe(200)
    expect(await res.text(), href).not.toContain('<div id="root">') // a file of its own, not the app
  }
  expect(await (await request.get('/third-party-licenses.txt')).text()).toContain('Permission is hereby granted')

  await page.getByRole('link', { name: 'Zur App' }).click()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
})


test('backup reminder: after a month without a backup, until one is downloaded', async ({ page }) => {
  await skipSetup(page)
  await expect(page.getByTestId('backup-reminder')).toHaveCount(0)
  // a word saved 40 days ago, written straight into the app's database
  await page.evaluate(
    ([days]) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('vokabel-reader')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const at = Date.now() - days * 24 * 60 * 60 * 1000
          const tx = open.result.transaction('terms', 'readwrite')
          tx.objectStore('terms').put({ id: 'bank', lemma: 'bank', forms: ['bank'], translation: 'Ufer', dictSenses: [], status: 1, tags: [], createdAt: at, updatedAt: at })
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
      }),
    [40],
  )
  await page.reload()
  const reminder = page.getByTestId('backup-reminder')
  await expect(reminder).toContainText('Dein Wort und dein Lernstand liegen nur in diesem Browser, bisher ohne Sicherung')

  await reminder.getByRole('button', { name: 'Später' }).click()
  await expect(reminder).toHaveCount(0)
  await page.goto('/#/settings')
  await expect(page.getByTestId('backup-last')).toHaveText('Von diesem Gerät noch keine Sicherung.')
  const download = page.waitForEvent('download')
  await page.getByTestId('backup-download').click()
  expect((await download).suggestedFilename()).toMatch(/^vokabeln-backup-\d{4}-\d{2}-\d{2}\.json$/)
  await expect(page.getByTestId('backup-last')).toContainText('Letzte Sicherung von diesem Gerät:')
})

test('production build: scripts inside an EPUB are blocked by the CSP', async ({ page }) => {
  test.skip(!process.env.E2E_PREVIEW, 'CSP is only set in the production build')
  await skipSetup(page)
  await page.setInputFiles('[data-testid=book-input]', fixture('scripted.epub'))
  await expect(page).toHaveURL(/#\/read\//)
  await bookFrame(page, 'unbiased estimator')
  await page.waitForTimeout(500) // time for the book's inline script, if it ran
  expect(await page.evaluate(() => document.body.dataset.pwned)).toBeUndefined()
})
