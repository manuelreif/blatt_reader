// The public edition (src/edition.ts): `E2E_EDITION=public npm run e2e`, against the production build
// with `npm run build:public && E2E_PREVIEW=1 E2E_EDITION=public npm run e2e`. The private edition's
// tests (password gate, folder sync …) are in app.spec.ts.
import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { E2E_IMPRINT, E2E_PICKER } from '../playwright.config'
import { FakeDrive } from '../tests/fake-drive'
import { bookFrame, clickWord, fixture, GAPI_STUB, handleOffsets, HANDLES_AT_TEXT, noSideScroll, skipSetup, wordPoint } from './helpers'

interface GeminiBody {
  contents: { parts: { text: string }[] }[]
}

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

/**
 * Google replaced by stubs: the login hands out a token, the picker "picks" what `window.__pick` says and
 * records how it was built in `window.__picker`. Both merge into window.google like the real scripts.
 */
const GIS_STUB = `window.google = Object.assign(window.google || {}, { accounts: { oauth2: {
  initTokenClient: cfg => ({ requestAccessToken: () => { window.__scopes = cfg.scope; setTimeout(() => cfg.callback({ access_token: 'e2e-token', expires_in: 3599, scope: cfg.scope }), 50) } }),
  hasGrantedAllScopes: () => true,
  revoke: (_token, done) => { window.__revoked = true; done && done() },
} } })`

test.describe('Google Drive through the picker (Google replaced by stubs)', () => {
  // page.route does not see requests that a service worker makes
  test.use({ serviceWorkers: 'block' })

  test('picked books land in the library; only drive.file is asked for; sign-out in the settings', async ({ page }) => {
    const epub = readFileSync(fixture('sample.epub'))
    const downloads: string[] = []
    // Google's scripts: requested only once the user chooses Drive (privacy text), counted here
    const scriptLoads: string[] = []
    await page.route('https://accounts.google.com/gsi/client', route => {
      scriptLoads.push('gis')
      return route.fulfill({ contentType: 'text/javascript', body: GIS_STUB })
    })
    await page.route('https://apis.google.com/js/api.js', route => {
      scriptLoads.push('gapi')
      return route.fulfill({ contentType: 'text/javascript', body: GAPI_STUB })
    })
    await page.route('https://www.googleapis.com/**', async route => {
      const req = route.request()
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      downloads.push(`${new URL(req.url()).pathname} ${(await req.allHeaders())['authorization']}`)
      if (req.url().includes('/files/book1?alt=media')) return route.fulfill({ headers: cors, contentType: 'application/epub+zip', body: epub })
      return route.fulfill({ status: 404, headers: cors, contentType: 'application/json', body: '{"error":{"message":"not found"}}' })
    })
    await skipSetup(page)

    const button = page.getByTestId('drive-pick')
    // the preview serves the build as it is: only with the picker IDs from .env.public
    test.skip(!!process.env.E2E_PREVIEW && (await button.count()) === 0, 'built without VITE_PUBLIC_GOOGLE_*')
    await expect(button).toHaveText('Aus Google Drive')
    // never signed in on this device: library and settings send nothing to Google
    await page.goto('/#/settings')
    await expect(page.getByTestId('drive-settings')).toBeVisible()
    await page.goto('/')
    await expect(button).toBeVisible()
    expect(scriptLoads).toEqual([])
    // closed without picking: nothing happens; the first tap loads the scripts and still opens the popup
    await button.click()
    await expect(button).toHaveText('Aus Google Drive')
    await expect(page.locator('.book')).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { __scopes: string }).__scopes)).toBe('https://www.googleapis.com/auth/drive.file')
    const picker = await page.evaluate(() => (window as unknown as { __picker: Record<string, unknown> }).__picker)
    expect(picker).toMatchObject(
      process.env.E2E_PREVIEW
        ? { token: 'e2e-token', key: expect.stringMatching(/.+/), appId: expect.stringMatching(/^\d+$/) }
        : { token: 'e2e-token', key: E2E_PICKER.VITE_PUBLIC_GOOGLE_API_KEY, appId: E2E_PICKER.VITE_PUBLIC_GOOGLE_APP_ID },
    )
    expect(picker.features).toContain('multiselectEnabled')
    expect(picker.mimeTypes).toContain('application/epub+zip')

    // one book picked: downloaded with the token, imported, opened
    await page.evaluate(() => {
      ;(window as unknown as { __pick: unknown }).__pick = {
        action: 'picked',
        docs: [{ id: 'book1', name: 'The Test Book.epub', mimeType: 'application/epub+zip', sizeBytes: 1000 }],
      }
    })
    await button.click()
    await expect(page).toHaveURL(/#\/read\//)
    expect(downloads).toEqual(['/drive/v3/files/book1 Bearer e2e-token'])
    await page.goto('/')
    await expect(page.locator('.book')).toHaveCount(1)

    // two picked, one of them gone at Google: the other still arrives, with a message
    await page.evaluate(() => {
      ;(window as unknown as { __pick: unknown }).__pick = {
        action: 'picked',
        docs: [
          { id: 'gone', name: 'Gone.epub', mimeType: 'application/epub+zip' },
          { id: 'book1', name: 'The Test Book.epub', mimeType: 'application/epub+zip' },
        ],
      }
    })
    await page.getByTestId('drive-pick').click()
    await expect(page.locator('.library .error')).toContainText('Gone.epub')
    // the same file again: still one book
    await expect(page.locator('.book')).toHaveCount(1)

    await page.goto('/#/settings')
    const section = page.getByTestId('drive-settings')
    await expect(section).toContainText('Googles Auswahlfenster')
    // the sync between devices is off until switched on
    await expect(section.getByRole('button', { name: 'Mit Google verbinden' })).toBeVisible()
    await section.getByRole('button', { name: 'Google-Zugriff auf diesem Gerät beenden' }).click()
    await expect(section.getByRole('button', { name: 'Google-Zugriff auf diesem Gerät beenden' })).toHaveCount(0)
    expect(await page.evaluate(() => (window as unknown as { __revoked?: boolean }).__revoked)).toBe(true)
    // signed out: the library no longer loads Google's scripts ahead
    scriptLoads.length = 0
    await page.goto('/')
    await expect(page.getByTestId('drive-pick')).toBeVisible()
    expect(scriptLoads).toEqual([])
  })

  test('sync between devices: words and picked books arrive, new picks and removals go up', async ({ page }) => {
    // Drive API from the unit tests' FakeDrive, Google's scripts from the stubs above
    const fake = new FakeDrive()
    fake.token = 'e2e-token'
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({ contentType: 'text/javascript', body: GIS_STUB }))
    await page.route('https://apis.google.com/js/api.js', route => route.fulfill({ contentType: 'text/javascript', body: GAPI_STUB }))
    await page.route('https://www.googleapis.com/**', async route => {
      const req = route.request()
      const cors = {
        'access-control-allow-origin': '*',
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'GET, POST, PATCH, PUT',
        'access-control-expose-headers': 'location',
      }
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const res = fake.handle({ method: req.method(), url: req.url(), body: req.postDataBuffer(), authorization: (await req.allHeaders())['authorization'] })
      await route.fulfill({ status: res.status, headers: { ...res.headers, ...cors }, body: typeof res.body === 'string' ? res.body : Buffer.from(res.body) })
    })

    // "another device" switched the sync on before: app folder, a picked book elsewhere in Drive, the sync
    // file with one word and that book on its list
    const app = fake.folder('Blatt-Reader', 'root', { vokabelReader: 'root' })
    const novels = fake.folder('Romane')
    const book = fake.add({ name: 'The Test Book.epub', parents: [novels.id], mimeType: 'application/epub+zip', content: readFileSync(fixture('sample.epub')) })
    const paper = fake.add({ name: 'paper.pdf', parents: [novels.id], mimeType: 'application/pdf', content: readFileSync(fixture('sample.pdf')) })
    const now = Date.now() - 60_000
    const serendipity = { id: 'serendipity', lemma: 'serendipity', forms: ['serendipity'], translation: 'glücklicher Zufall', dictSenses: [], status: 1, tags: [], createdAt: now, updatedAt: now }
    const syncFile = fake.add({
      name: 'vokabel-reader-sync.json',
      parents: [app.id],
      mimeType: 'application/json',
      content: JSON.stringify({
        app: 'vokabel-reader',
        version: 1,
        exportedAt: new Date(now).toISOString(),
        terms: [serendipity],
        contexts: [],
        cards: [],
        reviewLogs: [],
        settings: [],
        driveBooks: [{ id: book.id, name: book.name, addedAt: now }],
      }),
    })
    type Entry = { id: string; addedAt: number; removedAt?: number }
    const synced = () => JSON.parse(fake.text(syncFile.id)) as { terms: { id: string }[]; driveBooks: Entry[] }

    await page.setViewportSize({ width: 400, height: 800 })
    await skipSetup(page)
    await page.goto('/#/settings/drive')
    const section = page.getByTestId('drive-settings')
    await expect(section).toBeVisible()
    test.skip((await section.textContent())!.includes('nicht eingerichtet'), 'built without VITE_PUBLIC_GOOGLE_*')
    await expect(section).toContainText('Abgleich zwischen deinen Geräten')
    await section.getByRole('button', { name: 'Mit Google verbinden' }).click()
    await expect(page.getByTestId('drive-sync-status')).toContainText('1 neues Buch, 1 neues Wort')
    await expect(section.getByRole('link', { name: 'Blatt-Reader' })).toHaveAttribute('href', `https://drive.google.com/drive/folders/${app.id}`)
    expect(await noSideScroll(page)).toBe(true)
    await section.screenshot({ path: test.info().outputPath('drive-settings-400.png') })
    // the app folder was found, not created again
    expect([...fake.files.values()].filter(f => f.name === 'Blatt-Reader')).toHaveLength(1)

    await page.goto('/#/vocab')
    await expect(page.getByTestId('term-list')).toContainText('serendipity')
    await page.goto('/')
    await expect(page.locator('.book-title')).toHaveText(['The Test Book'])
    await expect(page.getByTestId('drive-bar')).toContainText('Google Drive: Abgleich an')

    // a book picked here goes on the list right away
    await page.evaluate(id => {
      ;(window as unknown as { __pick: unknown }).__pick = { action: 'picked', docs: [{ id, name: 'paper.pdf', mimeType: 'application/pdf' }] }
    }, paper.id)
    await page.getByTestId('drive-pick').click()
    await expect(page).toHaveURL(/#\/read\//)
    await expect.poll(() => synced().driveBooks.map(e => e.id).sort()).toEqual([book.id, paper.id].sort())

    // removed here: the list notes it, so new devices skip it
    await page.goto('/')
    await expect(page.locator('.book')).toHaveCount(2)
    const dialog = page.waitForEvent('dialog')
    void page.locator('.book', { hasText: 'The Test Book' }).getByTitle('Buch entfernen').click()
    const d = await dialog
    expect(d.message()).toContain('neue Geräte laden es nicht mehr')
    await d.accept()
    await expect(page.locator('.book')).toHaveCount(1)
    await page.goto('/#/settings/drive')
    await page.getByRole('button', { name: 'Jetzt abgleichen' }).click()
    await expect.poll(() => synced().driveBooks.find(e => e.id === book.id)?.removedAt ?? 0).toBeGreaterThan(now)
    expect(synced().terms.map(t => t.id)).toEqual(['serendipity'])

    // disconnect: the library bar goes, books and words stay
    page.once('dialog', dialog => void dialog.accept())
    await section.getByRole('button', { name: 'Trennen' }).click()
    await expect(section.getByRole('button', { name: 'Mit Google verbinden' })).toBeVisible()
    await page.goto('/')
    await expect(page.getByTestId('drive-bar')).toHaveCount(0)
    await expect(page.locator('.book')).toHaveCount(1)
  })
})

test.describe('a browser as old as many iPads', () => {
  test.use({ serviceWorkers: 'block' })

  test('PDFs open without the newer JavaScript PDF.js uses, in the page and in its worker', async ({ page }) => {
    // public/compat/polyfills.mjs runs first in both: there the built-in versions are taken away before it
    const without = `for (const [o, ...names] of [
      [Map.prototype, 'getOrInsert', 'getOrInsertComputed'], [WeakMap.prototype, 'getOrInsert', 'getOrInsertComputed'],
      [ReadableStream.prototype, Symbol.asyncIterator], [Iterator.prototype, 'find', 'some'], [Promise, 'try'],
      [Uint8Array.prototype, 'toHex', 'toBase64'], [Uint8Array, 'fromBase64'], [URL, 'parse'], [Response.prototype, 'bytes'],
    ]) for (const n of names) delete o[n];\n`
    let loads = 0
    await page.route('**/compat/polyfills.mjs', async route => {
      loads++
      const response = await route.fetch()
      await route.fulfill({ response, body: without + (await response.text()) })
    })
    await skipSetup(page)
    await page.setInputFiles('[data-testid=book-input]', fixture('sample.pdf'))
    const frame = await bookFrame(page, 'tical model')
    await clickWord(page, frame, 'survey')
    await expect(page.getByTestId('lookup-sheet')).toContainText('We fit a statistical model to the survey data.')
    // once for the page, once for the worker of every document opened
    expect(loads).toBeGreaterThan(1)
  })
})

test.describe('Chrome on an iPad', () => {
  test.use({ serviceWorkers: 'block', isMobile: true, hasTouch: true, viewport: { width: 820, height: 1180 } })

  test('with larger text, the text layer of a PDF stays on the printed words', async ({ page }) => {
    // WebKit only knows the property with its prefix, so what PDF.js writes does not count there
    await page.route('**/text_layer_builder.css', async route => {
      const css = await (await route.fetch()).text()
      expect(css).toContain('text-size-adjust: none;')
      await route.fulfill({ contentType: 'text/css', body: css.replace('text-size-adjust: none;', '') })
    })
    await skipSetup(page)
    await page.setInputFiles('[data-testid=book-input]', fixture('sample.pdf'))
    const frame = await bookFrame(page, 'tical model')
    const widthOfLine = () =>
      frame.evaluate(() => [...document.querySelectorAll('.textLayer span')].find(s => s.textContent!.includes('tical model'))!.getBoundingClientRect().width)
    const printed = await widthOfLine()
    // Chrome on iOS does this in every frame when the text size of the device or of the page is not 100 %
    await frame.evaluate(() => document.body.style.setProperty('-webkit-text-size-adjust', '150%'))
    expect(await widthOfLine()).toBeCloseTo(printed, 1)
    // the check itself: a layer that allows it does grow
    await frame.evaluate(() => document.querySelector<HTMLElement>('.textLayer')!.style.setProperty('-webkit-text-size-adjust', 'inherit'))
    expect(await widthOfLine()).toBeGreaterThan(printed * 1.2)
  })

  /**
   * Zooms in with two fingers around a point, then lets client rects count as in WebKit: from the part on
   * screen, not from the whole page (LocalFrameView::documentToClientOffset). WebKit itself cannot be
   * pinched in a test, so `npm run e2e:ipad` never sees this.
   */
  async function pinchLikeWebKit(page: Page, x: number, y: number, scaleFactor: number) {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.synthesizePinchGesture', { x, y, scaleFactor })
    await cdp.detach()
    await expect.poll(() => page.evaluate(() => Math.round(visualViewport!.scale * 10) / 10)).toBe(scaleFactor)
    await page.evaluate(() => {
      const native = Element.prototype.getBoundingClientRect
      Element.prototype.getBoundingClientRect = function () {
        const r = native.call(this)
        return new DOMRect(r.x - visualViewport!.offsetLeft, r.y - visualViewport!.offsetTop, r.width, r.height)
      }
    })
  }

  test('zoomed in, the handles sit at the word, and the sheet takes the whole width on the side that leaves it free', async ({ page }) => {
    await skipSetup(page)
    await page.setInputFiles('[data-testid=book-input]', fixture('page.pdf'))
    const frame = await bookFrame(page, 'Line 40 tells')
    await pinchLikeWebKit(page, 410, 700, 2)
    const lookup = page.getByTestId('lookup-sheet')
    // (Playwright's boxes count from the part on screen too: 410 × 590 of the 820 × 1180 pixels)
    for (const [line, half] of [
      [20, 'upper'],
      [32, 'lower'],
    ] as const) {
      const word = await wordPoint(frame, 'river', line - 1)
      expect(word.y > 295 ? 'lower' : 'upper').toBe(half)
      await page.touchscreen.tap(word.x, word.y)
      await expect(lookup).toContainText(`Line ${line} tells how the river found its way to the sea.`)
      await expect.poll(() => handleOffsets(page, frame)).toEqual(HANDLES_AT_TEXT)
      await page.screenshot({ path: test.info().outputPath(`zoomed-${half}.png`) })
      const sheet = (await lookup.boundingBox())!
      expect([Math.round(sheet.x), Math.round(sheet.width)]).toEqual([0, 410])
      if (half === 'upper') expect(sheet.y).toBeGreaterThan(word.y)
      else expect(sheet.y + sheet.height).toBeLessThan(word.y)
      await page.keyboard.press('Escape')
      await expect(lookup).toHaveCount(0)
    }
  })
})

test('library: a PDF that starts with text gets a binding with its title, one with a cover keeps the picture', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 })
  await skipSetup(page)
  await page.getByTestId('book-input').setInputFiles(['sample.pdf', 'cover.pdf', 'sample.epub'].map(fixture))
  const book = (title: string) => page.locator('.book', { hasText: title })
  const check = async () => {
    const picture = book('The Picture Book').locator('img.cover')
    await expect(picture).toBeVisible()
    expect(await picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
    // the EPUB has no cover at all
    for (const title of ['A Statistical Paper', 'The Test Book']) {
      await expect(book(title).locator('.cover-title')).toHaveText(title)
      await expect(book(title).locator('.cover-author')).toHaveText('Ada Tester')
      await expect(book(title).locator('img')).toHaveCount(0)
      // title, author and leaf fit: the binding is as high as the picture
      expect((await book(title).locator('.cover').boundingBox())!.height).toBeCloseTo((await picture.boundingBox())!.height, 0)
    }
    expect(await noSideScroll(page)).toBe(true)
  }
  await check()
  await page.screenshot({ path: test.info().outputPath('library.png') })
  // nothing about it is stored: it is found out again
  await page.reload()
  await check()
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

test('with only a Gemini key, Gemini translates in context, straight from the browser', async ({ page }) => {
  const deepl: string[] = []
  await page.route('**/api/translate', async route => {
    deepl.push(route.request().url())
    await route.fulfill({ status: 500, json: { error: 'should not be called' } })
  })
  const prompts: string[] = []
  await page.route('https://generativelanguage.googleapis.com/**', async route => {
    prompts.push((JSON.parse(route.request().postData() ?? '{}') as GeminiBody).contents[0].parts[0].text)
    await route.fulfill({ json: { candidates: [{ content: { parts: [{ text: '{"translation": "Schätzer"}' }] } }] } })
  })
  await skipSetup(page)
  await page.goto('/#/settings/deepl')
  await page.getByTestId('gemini-key').fill('AIza-test')
  await page.getByTestId('gemini-test').click()
  await expect(page.getByTestId('gemini-test-result')).toHaveText('OK: „bank“ → „Schätzer“')
  await page.goto('/#/')

  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  await expect(page).toHaveURL(/#\/read\//)
  const frame = await bookFrame(page, 'unbiased estimator')
  await clickWord(page, frame, 'estimator', 1)
  await expect(page.getByTestId('deepl-nokey')).toHaveCount(0)
  const button = page.getByTestId('deepl-request')
  await expect(button).toHaveText('+ Gemini')
  await button.click()
  await expect(page.getByTestId('translation-input')).toHaveValue('Schätzer')
  await expect(page.getByTestId('lookup-sheet')).toContainText('Übersetzung (Gemini)')
  expect(prompts.at(-1)).toContain('Translate only "estimator"')
  expect(deepl).toEqual([]) // nothing went through the app's server
})

test('with only a Gemini key, Gemini translates sentences too, and its errors show', async ({ page }) => {
  let answer: () => Promise<{ status?: number; json: unknown }> = async () => ({
    json: { candidates: [{ content: { parts: [{ text: '{"translation": "Jeder Schätzer hat eine Varianz."}' }] } }] },
  })
  const prompts: string[] = []
  await page.route('https://generativelanguage.googleapis.com/**', async route => {
    prompts.push((JSON.parse(route.request().postData() ?? '{}') as GeminiBody).contents[0].parts[0].text)
    await route.fulfill(await answer())
  })
  await skipSetup(page)
  await page.goto('/#/settings/deepl')
  await page.getByTestId('gemini-key').fill('AIza-test')
  await page.goto('/#/')
  await page.setInputFiles('[data-testid=book-input]', fixture('sample.epub'))
  const frame = await bookFrame(page, 'unbiased estimator')
  await frame.evaluate(() => {
    const r = document.createRange()
    r.selectNodeContents(document.getElementById('p2')!)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(r)
  })
  const sheet = page.getByTestId('passage-sheet')
  await expect(sheet).toContainText('an Gemini geschickt')
  await expect(page.getByTestId('passage-nokey')).toHaveCount(0)
  const button = page.getByTestId('passage-deepl')
  await expect(button).toHaveText('+ Mit Gemini übersetzen')
  await button.click()
  await expect(page.getByTestId('passage-translation')).toHaveText('Jeder Schätzer hat eine Varianz.')
  await expect(sheet).toContainText('Übersetzung (Gemini)')
  expect(prompts.at(-1)).toContain('Passage: "Every estimator has a variance.')
  await page.keyboard.press('Escape')

  // a used-up Gemini quota: a message and a retry button
  answer = async () => ({ status: 429, json: {} })
  await clickWord(page, frame, 'variance')
  await page.getByTestId('deepl-request').click()
  await expect(page.getByTestId('lookup-sheet')).toContainText('Kontingent von Gemini erreicht')
  await expect(page.getByTestId('deepl-request')).toHaveText('↻ Gemini')
})

// Inputs bound to a setting used to lose keystrokes and the caret (the value came back from IndexedDB only
// after each write), the DeepL guide folded away under the finger at the first character, and "Überspringen"
// navigated only after its writes, pulling a quickly opened settings page back to the library.
test('settings inputs keep what is typed: fast typing, caret, guide stays open, numbers', async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 800 })
  await page.goto('/')
  await page.getByTestId('setup-skip').click()
  await page.goto('/#/settings/deepl') // right away, before the skip has stored anything
  await expect(page.getByRole('heading', { name: 'Einstellungen' })).toBeVisible()
  await page.waitForTimeout(500)
  await expect(page).toHaveURL(/#\/settings\/deepl$/)
  // the section heading is scrolled to and shows below the sticky nav, not behind it
  const nav = (await page.locator('.nav').boundingBox())!
  const heading = (await page.getByRole('heading', { name: 'Übersetzung' }).boundingBox())!
  expect(heading.y).toBeGreaterThan(0)
  expect(heading.y).toBeGreaterThanOrEqual(nav.y + nav.height)

  const key = page.getByTestId('deepl-key')
  const guide = page.getByTestId('deepl-help').locator('details')
  await expect(guide).toHaveAttribute('open', '')
  const top = (await key.boundingBox())!.y
  await key.pressSequentially('abcdefghijklmnopqrstuvwxyz-0123456789:fx') // no delay: faster than the database
  await expect(key).toHaveValue('abcdefghijklmnopqrstuvwxyz-0123456789:fx')
  await expect(guide).toHaveAttribute('open', '') // stays open while typing
  expect((await key.boundingBox())!.y).toBe(top) // the input does not move
  // typing in the middle keeps the caret there
  await key.fill('1234:fx')
  await key.press('Home')
  await key.press('ArrowRight')
  await key.press('ArrowRight')
  await key.pressSequentially('XY')
  await expect(key).toHaveValue('12XY34:fx')

  const gemini = page.getByTestId('gemini-key')
  await gemini.pressSequentially('AIza-abcdefghijklmnopqrstuvwxyz')
  await expect(gemini).toHaveValue('AIza-abcdefghijklmnopqrstuvwxyz')
  const model = page.getByTestId('gemini-model')
  await model.fill('')
  await model.pressSequentially('gemini-flash-latest')
  await expect(model).toHaveValue('gemini-flash-latest')

  // a number can be cleared and typed anew; out of range it is stored clamped
  const perDay = page.getByTestId('new-cards-per-day')
  await expect(perDay).toHaveValue('20')
  await perDay.fill('')
  await expect(perDay).toHaveValue('')
  await perDay.pressSequentially('35')
  await expect(perDay).toHaveValue('35')
  await perDay.blur()
  await expect(perDay).toHaveValue('35')
  await perDay.fill('999')
  await perDay.blur()
  await expect(perDay).toHaveValue('200')
  await perDay.fill('')
  await perDay.blur()
  await expect(perDay).toHaveValue('200') // empty is no value: the stored one comes back
  await perDay.fill('35')

  // all of it was stored; with a key the DeepL guide starts folded
  await page.reload()
  await expect(key).toHaveValue('12XY34:fx')
  await expect(gemini).toHaveValue('AIza-abcdefghijklmnopqrstuvwxyz')
  await expect(model).toHaveValue('gemini-flash-latest')
  await expect(perDay).toHaveValue('35')
  await expect(guide).not.toHaveAttribute('open', '')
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
