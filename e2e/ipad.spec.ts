// The public edition in WebKit, set up as an iPad: `npm run e2e:ipad` (scripts/e2e-ipad.mjs runs it in the
// WebKit versions of older iPads). What only Chromium can do (real touch drags, clipboard) stays in
// app.spec.ts; here the finger's press-and-drag is sent as TouchEvents to the book document.
import { readFileSync } from 'node:fs'
import { expect, test as base, type BrowserContext, type Frame, type Page } from '@playwright/test'
import { makeEpub } from './epub.mjs'
import { bookFrame, fixture, GAPI_STUB, handleOffsets, HANDLES_AT_TEXT, highlightSize, noSideScroll, skipSetup, wordPoint } from './helpers'

const firstPage = async (context: BrowserContext) => context.pages()[0] ?? (await context.newPage())

// WebKit stores no files in IndexedDB in a private window, which is what Playwright's usual contexts are:
// every test gets a profile of its own on disk instead.
const test = base.extend<{ launch: () => Promise<BrowserContext> }>({
  /** Starts the browser with the test's profile; once more after `context.close()`, like an app opened again. */
  launch: async ({ playwright, baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, serviceWorkers }, use, info) => {
    const started: BrowserContext[] = []
    await use(async () => {
      const context = await playwright.webkit.launchPersistentContext(info.outputPath('profile'), {
        baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, serviceWorkers,
      })
      started.push(context)
      // as on a real iPad; WebKit on Linux says 0 in spite of `hasTouch` (src/util/platform.ts)
      await context.addInitScript(() => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 }))
      return context
    })
    for (const context of started) await context.close()
  },
  context: async ({ launch }, use) => use(await launch()),
  page: async ({ context }, use) => use(await firstPage(context)),
})

test.beforeEach(async ({ page }) => {
  page.on('pageerror', e => console.log(`pageerror: ${e.message}`))
  await skipSetup(page)
})

async function openBook(page: Page, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByTestId('book-input').setInputFiles(typeof file === 'string' ? fixture(file) : file)
  // the app's message, if the book did not open, instead of a mere timeout
  const error = page.locator('.library .error')
  const outcome = async () => ((await error.count()) ? await error.textContent() : page.url().includes('#/read/') ? 'open' : '')
  await expect.poll(outcome, { timeout: 20_000 }).not.toBe('')
  expect(await outcome()).toBe('open')
}

async function tapWord(page: Page, frame: Frame, word: string, occurrence = 0, charOffset?: number) {
  const { x, y } = await wordPoint(frame, word, occurrence, charOffset)
  await page.touchscreen.tap(x, y)
}

test('PDF: opens from a file, a tap looks a word up, a mark comes back after a reload', async ({ page }) => {
  await openBook(page, 'sample.pdf')
  let frame = await bookFrame(page, 'tical model')
  const sheet = page.getByTestId('lookup-sheet')
  await tapWord(page, frame, 'tical model', 0, 2)
  await expect(sheet).toContainText('We fit a statistical model to the survey data.')
  await page.screenshot({ path: test.info().outputPath('pdf-lookup.png') })
  await page.keyboard.press('Escape')
  await expect(sheet).toHaveCount(0)

  await page.getByTestId('mode-switch').tap()
  await expect(page.getByTestId('mode-switch')).toContainText('Markieren')
  await tapWord(page, frame, 'survey')
  await expect(page.getByTestId('mark-sheet')).toContainText('survey')
  await expect.poll(() => highlightSize(frame, 'vr-hl-yellow')).toBe(1)
  await page.reload()
  frame = await bookFrame(page, 'tical model')
  await expect.poll(() => highlightSize(frame, 'vr-hl-yellow')).toBe(1)
  await page.waitForTimeout(500)
  await page.screenshot({ path: test.info().outputPath('pdf-mark.png') })

  // the first page is only text: the library shows a binding with the title instead
  await page.goto('/#/')
  await expect(page.locator('.book .cover-title')).toHaveText('A Statistical Paper')
  await page.screenshot({ path: test.info().outputPath('pdf-library.png') })
})

test('books survive being opened again and again, with page turns and reloads', async ({ page }) => {
  // WebKit loses the file of a row in IndexedDB that is written again; it took two reloads to show
  await openBook(page, 'sample.pdf')
  await bookFrame(page, 'tical model')
  await page.goto('/#/')
  await openBook(page, 'sample.epub')
  for (let i = 0; i < 4; i++) {
    await page.reload()
    await bookFrame(page, 'unbiased estimator')
    await page.waitForTimeout(700) // (the reading position is saved 600 ms after a move)
  }
  await page.goto('/#/')
  await page.locator('.book', { hasText: 'A Statistical Paper' }).locator('.book-open').tap()
  await bookFrame(page, 'tical model')
  await page.reload()
  await bookFrame(page, 'tical model')
})

test('the library shows the cover and misses no file after the browser was closed', async ({ page, context, launch }) => {
  // From memory: a book with a path is found there again by WebKit on Linux, which hides the fault.
  await openBook(page, { name: 'cover.pdf', mimeType: 'application/pdf', buffer: readFileSync(fixture('cover.pdf')) })
  await bookFrame(page, '')
  // Only a new browser has nothing but what is on the disk; after a mere reload the old one still knows the files.
  await context.close()
  const library = await firstPage(await launch())
  await library.goto('/#/')
  const cover = library.locator('.book img.cover')
  await expect(cover).toBeVisible()
  await expect.poll(() => cover.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true)
  await library.waitForTimeout(500) // (the files are checked after the list is there)
  await library.screenshot({ path: test.info().outputPath('library.png') })
  await expect(library.locator('.book')).not.toContainText('Datei fehlt')
  await library.locator('.book-open').tap()
  await expect(library).toHaveURL(/#\/read\//)
  await bookFrame(library, '')
})

test('EPUB: a tapped word is found in the dictionary, saved and asked in the quiz', async ({ page }) => {
  await openBook(page, 'sample.epub')
  const frame = await bookFrame(page, 'unbiased estimator')
  await tapWord(page, frame, 'estimator', 1)
  const sheet = page.getByTestId('lookup-sheet')
  await expect(sheet).toContainText('The unbiased estimator was surprisingly reliable.')
  await expect(sheet).toContainText('Schätzfunktion')
  await page.screenshot({ path: test.info().outputPath('epub-lookup.png') })
  await page.getByTestId('save-term').tap()
  await expect(page.getByTestId('saved-state')).toHaveText('✓ Gespeichert')

  await page.goto('/#/quiz')
  await page.getByTestId('reveal').tap()
  await expect(page.getByTestId('card-back')).toContainText('Kalkulationsingenieur') // Ding's first sense
})

/**
 * A finger pressed on one word and dragged to another, sent to the book document as events (Playwright
 * has no touch drags in WebKit). On the way the browser selects something by itself, as iPadOS might.
 */
const pressAndDrag = (frame: Frame, from: string, to: string) =>
  frame.evaluate(
    async ([a, b]) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      const find = (word: string) => {
        walker.currentNode = document.body
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          const at = (n as Text).data.indexOf(word)
          if (at < 0) continue
          const range = document.createRange()
          range.setStart(n, at)
          range.setEnd(n, at + word.length)
          const r = range.getBoundingClientRect()
          return { node: n, x: r.left + r.width / 2, y: r.top + r.height / 2 }
        }
        throw new Error(`„${word}“ not found`)
      }
      const [start, end] = [find(a), find(b)]
      const target = start.node.parentElement!
      const pause = (ms: number) => new Promise(r => setTimeout(r, ms))
      const send = (type: string, p: { x: number; y: number }) => {
        const touch = { identifier: 1, target, clientX: p.x, clientY: p.y }
        const e = new Event(type, { bubbles: true, cancelable: true })
        Object.defineProperties(e, { touches: { value: type === 'touchend' ? [] : [touch] }, changedTouches: { value: [touch] } })
        target.dispatchEvent(e)
        return e.defaultPrevented
      }
      const pointer = (type: string, p: { x: number; y: number }) =>
        target.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', bubbles: true, button: 0, clientX: p.x, clientY: p.y }))
      pointer('pointerdown', start)
      send('touchstart', start)
      await pause(600)
      const select = new Event('selectstart', { bubbles: true, cancelable: true })
      start.node.dispatchEvent(select)
      getSelection()!.selectAllChildren(target)
      const held: boolean[] = []
      for (let i = 1; i <= 5; i++) {
        held.push(send('touchmove', { x: start.x + ((end.x - start.x) * i) / 5, y: start.y + ((end.y - start.y) * i) / 5 }))
        await pause(30)
      }
      const native = String(getSelection())
      send('touchend', end)
      pointer('pointerup', end)
      return { selectRefused: select.defaultPrevented, pageHeld: held.every(Boolean), native }
    },
    [from, to] as const,
  )

for (const [kind, file, from, to, passage] of [
  ['EPUB', 'sample.epub', 'looked', 'dictionary', 'looked the word up in a dictionary'],
  ['PDF', 'sample.pdf', 'fit', 'survey', 'fit a statistical model to the survey'],
] as const)
  test(`${kind}: press and drag selects whole words, the browser's own selection goes away`, async ({ page }) => {
    await openBook(page, file)
    const frame = await bookFrame(page, passage.slice(-6))
    await page.getByTestId('mode-switch').tap()
    await expect(page.getByTestId('mode-switch')).toContainText('Markieren')
    await page.waitForTimeout(700)
    // iPadOS, zoomed in: innerWidth and innerHeight are only the part on screen (and client rects count from
    // there, which public.spec.ts imitates in Chromium, „Chrome on an iPad“)
    await page.evaluate(() => Object.defineProperties(window, { innerWidth: { get: () => 40 }, innerHeight: { get: () => 40 } }))
    expect(await pressAndDrag(frame, from, to)).toEqual({ selectRefused: true, pageHeld: true, native: '' })
    const sheet = page.getByTestId('mark-sheet')
    await expect(sheet).toContainText(passage)
    // both ends have their handle, right at the text
    await expect.poll(() => handleOffsets(page, frame)).toEqual(HANDLES_AT_TEXT)
    await page.screenshot({ path: test.info().outputPath('selection.png') })
    await sheet.getByRole('button', { name: 'Grün' }).tap()
    await expect.poll(() => highlightSize(frame, 'vr-hl-green')).toBe(1)
  })

test('EPUB: read mode turns pages with taps on the sides', async ({ page }) => {
  const paragraphs = Array.from({ length: 80 }, (_, i) => `<p>Paragraph ${i} tells how the river found its way to the sea, slowly and without any hurry at all.</p>`)
  const chapter = `<?xml version="1.0" encoding="UTF-8"?><html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en"><head><title>Long</title></head><body>${paragraphs.join('')}</body></html>`
  await openBook(page, { name: 'long.epub', mimeType: 'application/epub+zip', buffer: makeEpub('A Long Book', chapter) })
  await bookFrame(page, 'Paragraph 0 tells')
  await page.keyboard.press('l')
  await expect(page.getByTestId('mode-switch')).toContainText('Lesen')
  const position = page.getByLabel('Position im Buch')
  const before = Number(await position.inputValue())
  const host = (await page.getByTestId('reader-host').boundingBox())!
  await page.touchscreen.tap(host.x + host.width * 0.9, host.y + host.height / 2)
  await expect.poll(async () => Number(await position.inputValue())).toBeGreaterThan(before)
  const second = Number(await position.inputValue())
  await page.waitForTimeout(600)
  await page.screenshot({ path: test.info().outputPath('epub-page-2.png') })
  await page.touchscreen.tap(host.x + host.width * 0.1, host.y + host.height / 2)
  await expect.poll(async () => Number(await position.inputValue())).toBeLessThan(second)
})

test('every view fits upright and sideways', async ({ page }) => {
  await openBook(page, 'sample.pdf')
  await bookFrame(page, 'tical model')
  const book = page.url().replace(/^[^#]*/, '/')
  for (const [name, size] of [
    ['hoch', { width: 820, height: 1180 }],
    ['quer', { width: 1180, height: 820 }],
  ] as const) {
    await page.setViewportSize(size)
    for (const path of ['/#/', book, '/#/vocab', '/#/quiz', '/#/enrich', '/#/settings', '/#/setup']) {
      await page.goto(path)
      if (path === book) await bookFrame(page, 'tical model')
      await page.waitForTimeout(300)
      expect(await noSideScroll(page), `${path} ${name}`).toBe(true)
      await page.screenshot({ path: test.info().outputPath(`${name}-${path === book ? 'read' : path.slice(3) || 'library'}.png`) })
    }
  }
})

test.describe('Google Drive (Google replaced by stubs)', () => {
  test.use({ serviceWorkers: 'block' })

  /** Google's login page: answers at once, or waits for the test (`answer` null). Returns the addresses asked for. */
  async function stubGoogle(page: Page, answer: Record<string, string> | null) {
    const logins: URL[] = []
    await page.route('https://accounts.google.com/**', route => {
      const url = new URL(route.request().url())
      if (url.pathname !== '/o/oauth2/v2/auth') return route.abort()
      logins.push(url)
      const back = `${url.searchParams.get('redirect_uri')}#${new URLSearchParams({ state: url.searchParams.get('state')!, ...answer })}`
      return route.fulfill({ contentType: 'text/html', body: answer ? `<script>location.replace(${JSON.stringify(back)})</script>` : '<h1>Google</h1>' })
    })
    await page.route('https://apis.google.com/js/api.js', route => route.fulfill({ contentType: 'text/javascript', body: GAPI_STUB }))
    await page.route('https://www.googleapis.com/**', async route => {
      const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization' }
      if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
      const ok = (await route.request().allHeaders())['authorization'] === 'Bearer e2e-token'
      return route.fulfill(ok ? { headers: cors, contentType: 'application/pdf', body: readFileSync(fixture('sample.pdf')) } : { status: 401, headers: cors, body: '{}' })
    })
    return logins
  }
  const granted = { access_token: 'e2e-token', token_type: 'Bearer', expires_in: '3599', scope: 'https://www.googleapis.com/auth/drive.file' }

  test('login without a popup: to Google and back, then the picker opens by itself and the book arrives', async ({ page, context }) => {
    const logins = await stubGoogle(page, granted)
    await page.addInitScript(() => {
      ;(window as unknown as { __pick: unknown }).__pick = { action: 'picked', docs: [{ id: 'paper', name: 'paper.pdf', mimeType: 'application/pdf' }] }
    })
    const button = page.getByTestId('drive-pick')
    test.skip(!!process.env.E2E_PREVIEW && (await button.count()) === 0, 'built without VITE_PUBLIC_GOOGLE_*')
    await button.tap()
    // two page loads, and the dev server hands out every module on its own
    await expect(page).toHaveURL(/#\/read\//, { timeout: 20_000 })
    await bookFrame(page, 'tical model')
    expect(logins).toHaveLength(1)
    expect(logins[0].searchParams.get('scope')).toBe(granted.scope)
    expect(logins[0].searchParams.get('redirect_uri')).toBe(new URL('/', page.url()).href)
    expect(context.pages()).toHaveLength(1)
    // the token is nowhere in the address or its history
    await page.goBack()
    expect(page.url()).not.toContain('token')

    // the token still counts: no second login
    await page.goto('/#/')
    await button.tap()
    await expect(page).toHaveURL(/#\/read\//)
    expect(logins).toHaveLength(1)
  })

  test('refused or left at Google: the app says so and the button works again', async ({ page }) => {
    await stubGoogle(page, { error: 'access_denied' })
    const button = page.getByTestId('drive-pick')
    test.skip(!!process.env.E2E_PREVIEW && (await button.count()) === 0, 'built without VITE_PUBLIC_GOOGLE_*')
    await button.tap()
    await expect(page.locator('.library .error')).toHaveText('Google-Anmeldung abgebrochen', { timeout: 20_000 })
    await expect(button).toBeEnabled()

    await page.unrouteAll()
    await stubGoogle(page, null)
    await button.tap()
    await expect(page.getByRole('heading', { name: 'Google' })).toBeVisible()
    await page.goBack()
    await expect(button).toBeEnabled()
    await expect(button).toHaveText('Aus Google Drive')
  })
})

test('in a browser tab the library points to the home screen, until closed; the setup knows the way too', async ({ page }) => {
  const hint = page.getByTestId('home-screen-hint')
  await expect(hint).toContainText('Zum Home-Bildschirm')
  await page.screenshot({ path: test.info().outputPath('hint.png') })
  await hint.getByRole('button', { name: 'Verstanden' }).tap()
  await expect(hint).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
  await page.waitForTimeout(300)
  await expect(hint).toHaveCount(0)
  await page.goto('/#/settings')
  await expect(page.getByTestId('install-hint').locator('li').first()).toContainText('iPad, iPhone')
})
