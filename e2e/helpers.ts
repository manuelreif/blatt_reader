// Shared by app.spec.ts (private edition) and public.spec.ts (public edition).
import { expect, type Frame, type Page } from '@playwright/test'
import { fileURLToPath } from 'node:url'

export const fixture = (name: string) => fileURLToPath(new URL(`./fixtures/generated/${name}`, import.meta.url))

export async function bookFrame(page: Page, needle: string): Promise<Frame> {
  await expect
    .poll(async () => {
      for (const f of page.frames())
        if (f.url().startsWith('blob:') && (await f.evaluate(n => document.body?.textContent?.includes(n) ?? false, needle).catch(() => false)))
          return f.url()
      return ''
    })
    .not.toBe('')
  for (const f of page.frames())
    if (f.url().startsWith('blob:') && (await f.evaluate(n => document.body?.textContent?.includes(n) ?? false, needle))) return f
  throw new Error('frame not found')
}

/** The middle of `word` (n-th occurrence) inside the book frame, in page coordinates. */
export async function wordPoint(frame: Frame, word: string, occurrence = 0, charOffset?: number) {
  const point = await frame.evaluate(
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
  if (!point) throw new Error(`word ${word} not found`)
  const box = (await (await frame.frameElement()).boundingBox())!
  return { x: box.x + point.x, y: box.y + point.y }
}

/** Clicks in the middle of `word` (n-th occurrence) inside the book frame. */
export async function clickWord(page: Page, frame: Frame, word: string, occurrence = 0, charOffset?: number) {
  const { x, y } = await wordPoint(frame, word, occurrence, charOffset)
  await page.mouse.click(x, y)
}
