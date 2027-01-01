// Shared by app.spec.ts (private edition), public.spec.ts (public edition) and ipad.spec.ts (WebKit).
import { expect, type Frame, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/generated/${name}`, import.meta.url))

export async function bookFrame(page: Page, needle: string): Promise<Frame> {
  let found: Frame | undefined
  await expect
    .poll(async () => {
      for (const f of page.frames())
        if (f.url().startsWith('blob:') && (await f.evaluate(n => document.body?.textContent?.includes(n) ?? false, needle).catch(() => false))) {
          found = f
          return true
        }
      return false
    })
    .toBe(true)
  return found!
}

/** The middle of `word` (n-th occurrence) inside the book frame, in page coordinates. */
export async function wordPoint(frame: Frame, word: string, occurrence = 0, charOffset?: number) {
  const find = () => frame.evaluate(
    ({ word, occurrence, charOffset }) => {
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      let seen = 0
      for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
        let i = n.data.indexOf(word)
        while (i >= 0) {
          if (seen++ === occurrence) {
            const r = document.createRange()
            const at = i + (charOffset ?? Math.floor(word.length / 2))
            r.setStart(n, at)
            r.setEnd(n, at + 1)
            const b = r.getBoundingClientRect()
            return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
          }
          i = n.data.indexOf(word, i + 1)
        }
      }
      return null
    },
    { word, occurrence, charOffset },
  )
  // a PDF page is emptied and drawn again after loading and zooming (src/reader/pdfLayers.ts)
  let point = await find()
  await expect.poll(async () => (point ??= await find()), { message: `word ${word} not found` }).not.toBeNull()
  if (!point) throw new Error(`word ${word} not found`)
  const box = (await (await frame.frameElement()).boundingBox())!
  return { x: box.x + point.x, y: box.y + point.y }
}

/** Clicks in the middle of `word` (n-th occurrence) inside the book frame. */
export async function clickWord(page: Page, frame: Frame, word: string, occurrence = 0, charOffset?: number) {
  const { x, y } = await wordPoint(frame, word, occurrence, charOffset)
  await page.mouse.click(x, y)
}

/** Selects the whole paragraph `id` in the book frame, as dragging the selection handles would. */
export const selectParagraph = (frame: Frame, id: string) =>
  frame.evaluate(pid => {
    const r = document.createRange()
    r.selectNodeContents(document.getElementById(pid)!)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(r)
  }, id)

/**
 * "ResizeObserver loop" errors within a moment. A closed book whose observer was left behind reports one
 * every frame, for as long as the app runs (src/reader/ReaderView.tsx).
 */
export const observerErrors = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>(done => {
        let n = 0
        const count = (e: ErrorEvent) => {
          if (e.message.includes('ResizeObserver')) n++
        }
        addEventListener('error', count)
        setTimeout(() => {
          removeEventListener('error', count)
          done(n)
        }, 400)
      }),
  )

/** How many ranges the CSS highlight `name` has in the book frame (0 if none). */
export const highlightSize = (frame: Frame, name: string) =>
  frame.evaluate(n => (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get(n)?.size ?? 0, name)

/**
 * How far the handles of the touch selection are from the ends of the selected text (the bottom left corner of
 * its first line, the bottom right one of its last), in CSS pixels; null for a handle that is not drawn.
 */
export async function handleOffsets(page: Page, frame: Frame) {
  const text = await frame.evaluate(() => {
    const [range] = (CSS as unknown as { highlights: Map<string, Set<Range>> }).highlights.get('vr-lookup') ?? []
    const lines = Array.from(range?.getClientRects() ?? []).filter(r => r.width > 0 && r.height > 0)
    if (!lines.length) return null
    const [first, last] = [lines[0], lines[lines.length - 1]]
    return { start: { x: first.left, y: first.bottom }, end: { x: last.right, y: last.bottom } }
  })
  const box = await (await frame.frameElement()).boundingBox()
  const offset = async (end: 'start' | 'end') => {
    const handle = page.locator(`.selection-handle.${end}`)
    if (!text || !box || !(await handle.count())) return null
    const b = (await handle.boundingBox())!
    // the drop hangs beside its corner of the text
    const margin = await handle.evaluate(el => parseFloat(getComputedStyle(el).marginLeft))
    // (+ 0: no -0, which toEqual tells apart)
    return { x: Math.round(b.x - margin - box.x - text[end].x) + 0, y: Math.round(b.y - box.y - text[end].y) + 0 }
  }
  return { start: await offset('start'), end: await offset('end') }
}
/** what handleOffsets returns when both handles are where they belong */
export const HANDLES_AT_TEXT = { start: { x: 0, y: 0 }, end: { x: 0, y: 0 } }

/** A fresh device starts in the setup assistant; most tests skip it. */
export async function skipSetup(page: Page) {
  await page.goto('/')
  await page.getByTestId('setup-skip').click()
  await expect(page.getByRole('heading', { name: 'Bibliothek' })).toBeVisible()
}

export const noSideScroll = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)

/** Stands in for Google's api.js; `window.__pick` is what the picker answers, `window.__picker` how it was opened. */
export const GAPI_STUB = `window.gapi = { load: (name, cfg) => {
  const rec = window.__picker = { features: [] }
  class DocsView { setMimeTypes(t) { rec.mimeTypes = t; return this } setIncludeFolders() { return this } setSelectFolderEnabled() { return this } setMode(m) { rec.mode = m; return this } }
  class PickerBuilder {
    addView() { return this } enableFeature(f) { rec.features.push(f); return this }
    setOAuthToken(t) { rec.token = t; return this } setDeveloperKey(k) { rec.key = k; return this } setAppId(id) { rec.appId = id; return this }
    setLocale() { return this } setTitle() { return this } setOrigin() { return this } setCallback(cb) { this.cb = cb; return this }
    build() { const cb = this.cb; return { setVisible: () => { setTimeout(() => cb({ action: 'loaded' }), 10); setTimeout(() => cb(window.__pick || { action: 'cancel' }), 50) } } }
  }
  window.google = Object.assign(window.google || {}, { picker: {
    DocsView, PickerBuilder, ViewId: { DOCS: 'all' }, DocsViewMode: { LIST: 'list' }, Feature: { MULTISELECT_ENABLED: 'multiselectEnabled' },
    Action: { PICKED: 'picked', CANCEL: 'cancel' }, Response: { ACTION: 'action', DOCUMENTS: 'docs' },
    Document: { ID: 'id', NAME: 'name', MIME_TYPE: 'mimeType', SIZE_BYTES: 'sizeBytes' },
  } })
  setTimeout(cfg.callback, 10)
} }`
