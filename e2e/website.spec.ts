// The website (website/, docs/website.md), built with the test addresses of playwright.config.ts (E2E_SITE)
// and served with its _headers like Cloudflare Pages. Run with E2E_EDITION=website npm run e2e.
import { expect, test, type Page } from '@playwright/test'
import jsQR from 'jsqr'
import { E2E_IMPRINT, E2E_SITE } from '../playwright.config'

const PAGES = ['/', '/datenschutz/', '/impressum/', '/lizenzen/']
const APP = E2E_SITE.PUBLIC_APP_URL
const PHONE = {
  viewport: { width: 400, height: 860 },
  isMobile: true,
  hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
}

/** Everything that goes wrong while a page loads: requests elsewhere, failed or 4xx/5xx answers, CSP and script errors. */
function watch(page: Page, origin: string) {
  const problems: string[] = []
  page.on('request', r => {
    const url = r.url()
    if (!url.startsWith(origin) && !url.startsWith('data:')) problems.push(`Anfrage an fremden Server: ${url}`)
  })
  page.on('requestfailed', r => problems.push(`fehlgeschlagen: ${r.url()} ${r.failure()?.errorText ?? ''}`))
  page.on('response', r => {
    if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`)
  })
  page.on('console', m => {
    if (m.type() === 'error' || m.type() === 'warning') problems.push(`Konsole: ${m.text()}`)
  })
  page.on('pageerror', e => problems.push(`Fehler: ${e.message}`))
  return problems
}

/** Reads the QR code image as the browser draws it, on white with a quiet zone, and decodes it. */
async function decodeQr(page: Page): Promise<string | undefined> {
  const size = 480
  const pixels = await page.evaluate(async size => {
    const img = document.querySelector<HTMLImageElement>('img.qr')!
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, size, size)
    ctx.drawImage(img, size * 0.1, size * 0.1, size * 0.8, size * 0.8)
    return Array.from(ctx.getImageData(0, 0, size, size).data)
  }, size)
  return jsQR(Uint8ClampedArray.from(pixels), size, size)?.data
}

test.describe('computer', () => {
  test.use({ viewport: { width: 1440, height: 900 } })

  test('shows the QR code, which opens the app; no buttons instead', async ({ page }) => {
    await page.goto('/')
    const qr = page.locator('img.qr')
    await expect(qr).toBeVisible()
    expect(await decodeQr(page)).toBe(APP)
    const address = page.locator('.scan a.addr')
    await expect(address).toHaveText(new URL(APP).host)
    await expect(address).toHaveAttribute('href', APP)
    await expect(page.locator('.cta-row.for-touch')).toBeHidden()
  })

  test('every page: nothing from other servers, no CSP or script errors, no failed requests', async ({ page, baseURL }) => {
    const problems = watch(page, baseURL!)
    for (const path of PAGES) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      // the CSP header from _headers is really there
      const response = await page.request.get(path)
      expect(response.headers()['content-security-policy'], path).toContain("default-src 'none'")
    }
    expect(problems).toEqual([])
  })

  test('every link works: pages and files answer, anchors exist, outside links are https', async ({ page, request, baseURL }) => {
    const checked = new Set<string>()
    for (const path of PAGES) {
      await page.goto(path)
      const links = await page.locator('a[href]').evaluateAll(as => as.map(a => (a as HTMLAnchorElement).href))
      expect(links.length, path).toBeGreaterThan(0)
      for (const href of links) {
        const url = new URL(href)
        if (url.protocol === 'mailto:') {
          expect(href, path).toBe(`mailto:${E2E_IMPRINT.IMPRESSUM_EMAIL}`)
          continue
        }
        if (url.origin !== new URL(baseURL!).origin) {
          expect(url.protocol, href).toBe('https:')
          continue
        }
        if (url.hash && url.pathname === new URL(path, baseURL).pathname) {
          const id = decodeURIComponent(url.hash.slice(1))
          expect(await page.locator(`[id="${id}"]`).count(), `${path}: Anker ${url.hash}`).toBe(1)
          continue
        }
        const target = url.origin + url.pathname
        if (checked.has(target)) continue
        checked.add(target)
        const response = await request.get(target, { maxRedirects: 0 })
        expect(response.status(), `${path} → ${target}`).toBe(200)
      }
    }
    // the app is linked where the visitor needs it
    await page.goto('/')
    expect(await page.locator(`a[href="${APP}"]`).count()).toBeGreaterThanOrEqual(3)
  })

  test('unknown address: own error page with status 404, without CSP errors, way back to the start', async ({ page, baseURL }) => {
    const problems = watch(page, baseURL!)
    const response = await page.goto('/gibt/es/nicht')
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Seite nicht gefunden')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex')
    await expect(page.locator(`a[href="${APP}"]`).first()).toBeVisible()
    // only the expected 404 of the page itself (once as response, once in the console), nothing else broken
    expect(problems.filter(p => !p.includes('/gibt/es/nicht') && !p.includes('status of 404'))).toEqual([])
    expect(problems.filter(p => p.includes('404'))).toHaveLength(2)
    await page.getByRole('link', { name: 'Zur Startseite' }).first().click()
    await expect(page).toHaveURL(`${baseURL}/`)
  })

  test('legal pages carry the operator details and link back', async ({ page }) => {
    await page.goto('/impressum/')
    await expect(page.locator('body')).toContainText(E2E_IMPRINT.IMPRESSUM_NAME)
    await expect(page.locator('body')).toContainText(E2E_IMPRINT.IMPRESSUM_EMAIL)
    await expect(page.locator('[data-missing]')).toHaveCount(0)
    await page.getByRole('link', { name: 'Zur Startseite' }).first().click()
    await expect(page).toHaveURL(/\/$/)
  })

  test('demo, install tabs and questions work with the keyboard', async ({ page }) => {
    await page.goto('/')

    // demo: a word is a button; Enter opens the card, Escape closes it and gives the focus back
    const word = page.locator('.demo button.w').first()
    await word.focus()
    await page.keyboard.press('Enter')
    await expect(word).toHaveAttribute('aria-pressed', 'true')
    const card = page.locator('.demo-card')
    await expect(card.getByRole('button', { name: 'Speichern' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(word).toHaveAttribute('aria-pressed', 'false')
    await expect(word).toBeFocused()

    // save → quiz card → reveal, all by keyboard
    await page.keyboard.press('Enter')
    await card.getByRole('button', { name: 'Speichern' }).focus()
    await page.keyboard.press('Enter')
    await expect(card.getByRole('button', { name: 'Aufdecken' })).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(card.locator('.solution')).toBeVisible()
    await expect(card.getByRole('button', { name: 'Weiterlesen' })).toBeFocused()

    // tabs: the computer tab is chosen on a computer; arrow keys move between tabs
    const tabs = page.getByRole('tab')
    const count = await tabs.count()
    expect(count).toBeGreaterThan(1)
    const selected = page.getByRole('tab', { selected: true })
    await expect(selected).toHaveCount(1)
    const first = await selected.getAttribute('id')
    await selected.focus()
    await page.keyboard.press('ArrowRight')
    const next = page.getByRole('tab', { selected: true })
    await expect(next).toBeFocused()
    expect(await next.getAttribute('id')).not.toBe(first)
    await expect(page.locator(`#${await next.getAttribute('aria-controls')}`)).toBeVisible()
    await expect(page.getByRole('tabpanel')).toHaveCount(1) // the others are hidden
    await page.keyboard.press('Home')
    await expect(tabs.first()).toBeFocused()
    await page.keyboard.press('End')
    await expect(tabs.last()).toBeFocused()

    // questions: Enter on a question opens its answer
    const question = page.locator('.faq details').first()
    await expect(question).not.toHaveAttribute('open')
    await question.locator('summary').focus()
    await page.keyboard.press('Enter')
    await expect(question).toHaveAttribute('open')
  })
  test('demo: reader modes by button and key, read mode looks nothing up, mark mode marks', async ({ page }) => {
    await page.goto('/')
    const demo = page.locator('.demo')
    const mode = (name: string) => page.locator('.modes').getByRole('button', { name })
    const word = demo.locator('button.w').first()
    const card = page.locator('.demo-card')
    await expect(mode('Übersetzen')).toHaveAttribute('aria-pressed', 'true')

    // read: a tap looks nothing up
    await mode('Lesen').click()
    await expect(demo).toHaveAttribute('data-mode', 'read')
    await expect(page.locator('.demo-toast')).toContainText('Modus: Lesen')
    await word.click({ force: true }) // aria-disabled: Playwright would wait for it
    await expect(word).toHaveAttribute('aria-pressed', 'false')
    await expect(card.getByRole('button', { name: 'Speichern' })).toHaveCount(0)

    // mark: a tap marks the word, the card changes its color or removes it
    await mode('Markieren').click()
    await word.click()
    await expect(word).toHaveAttribute('data-color', 'yellow')
    await card.getByRole('button', { name: 'Grün' }).click()
    await expect(word).toHaveAttribute('data-color', 'green')
    await card.getByRole('button', { name: 'Fertig' }).click()
    await expect(word).toHaveAttribute('data-color', 'green') // marks stay in every mode
    await word.click()
    await card.getByRole('button', { name: 'Entfernen' }).click()
    await expect(word).not.toHaveAttribute('data-color')

    // keys only while the focus is in the demo: u = translate, l = read
    await word.focus()
    await page.keyboard.press('u')
    await expect(mode('Übersetzen')).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Enter')
    await expect(card.getByRole('button', { name: 'Speichern' })).toBeVisible()
    await page.keyboard.press('l') // closes the card
    await expect(demo).toHaveAttribute('data-mode', 'read')
    await expect(card.getByRole('button', { name: 'Speichern' })).toHaveCount(0)
    await page.locator('h1').click()
    await page.keyboard.press('m')
    await expect(demo).toHaveAttribute('data-mode', 'read')
  })
})

test.describe('iPad', () => {
  // Safari on the iPad asks for the computer version of a page: it calls itself a Mac
  test.use({
    viewport: { width: 820, height: 1180 },
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15',
  })

  test('chooses the install tab for iPad and iPhone', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'maxTouchPoints', { get: () => 5 }))
    await page.goto('/')
    await expect(page.getByRole('tab', { selected: true })).toHaveText('iPad, iPhone')
    await expect(page.getByRole('tabpanel')).toContainText('Zum Home-Bildschirm')
  })
})

test.describe('phone', () => {
  test.use(PHONE)

  test('shows the button to open the app instead of the QR code', async ({ page }) => {
    await page.goto('/')
    await expect(page.locator('img.qr')).toBeHidden()
    const open = page.locator('.cta-row.for-touch').getByRole('link', { name: /App öffnen/ })
    await expect(open).toBeVisible()
    await expect(open).toHaveAttribute('href', APP)
    // the install tab for the visitor's device is chosen
    await expect(page.getByRole('tab', { selected: true })).toHaveText('Android')
  })

  test('no page scrolls sideways at 400 px', async ({ page }) => {
    for (const path of PAGES) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      const width = await page.evaluate(() => document.documentElement.scrollWidth)
      expect(width, path).toBeLessThanOrEqual(400)
    }
    // also with the demo card open
    await page.goto('/')
    await page.locator('.demo button.w').first().tap()
    await expect(page.locator('.demo-card .flip')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400)
  })

  test('a two-finger tap on the book switches the mode, its fingers tap no word', async ({ page }) => {
    await page.goto('/')
    const demo = page.locator('.demo')
    const word = demo.locator('button.w').first()
    await word.scrollIntoViewIfNeeded()
    await expect(page.locator('.modes .mode')).toHaveCount(3)
    const box = (await word.boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const points = [
      { x: box.x + box.width / 2, y: box.y + box.height / 2, id: 1 },
      { x: box.x + box.width / 2 + 120, y: box.y + box.height / 2 + 40, id: 2 },
    ]
    const twoFingerTap = async () => {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points })
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    }
    await expect(demo).toHaveAttribute('data-mode', 'translate')
    await twoFingerTap()
    await expect(demo).toHaveAttribute('data-mode', 'mark')
    await expect(page.locator('.demo-toast')).toContainText('Modus: Markieren')
    await expect(word).not.toHaveAttribute('data-color')
    await twoFingerTap()
    await expect(demo).toHaveAttribute('data-mode', 'read')
    await twoFingerTap()
    await expect(demo).toHaveAttribute('data-mode', 'translate')
    await expect(page.locator('.demo-card .flip')).toHaveCount(0)

    // a single tap still looks up
    await page.waitForTimeout(450)
    await word.tap()
    await expect(page.locator('.demo-card .flip')).toBeVisible()
    // the mode bar fits at 400 px
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(400)
  })
})
