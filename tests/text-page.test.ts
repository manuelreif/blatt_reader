// Which first pages of a PDF are no cover (src/library/textPage.ts): the library then shows a binding with the title.
import { describe, expect, it } from 'vitest'
import { isTextPage } from '../src/library/textPage'

type Colour = [number, number, number]
const WHITE: Colour = [255, 255, 255]
const BLACK: Colour = [0, 0, 0]

/** A page of 306 × 396 pixels (US letter, half size) on `paper`. */
function page(paper: Colour = WHITE, width = 306, height = 396) {
  const data = new Uint8ClampedArray(width * height * 4)
  const rect = (x: number, y: number, w: number, h: number, [r, g, b]: Colour, every = 1) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if ((i + j) % every === 0) data.set([r, g, b, 255], (j * width + i) * 4)
  }
  rect(0, 0, width, height, paper)
  const it = {
    data, width, height, rect,
    /** lines of print: every third pixel of a line is ink, then a gap as high as the line */
    lines: (from: number, to: number, ink = BLACK) => {
      for (let y = from; y < to; y += 7) rect(36, y, width - 72, 3, ink, 3)
      return it
    },
  }
  return it
}

describe('isTextPage', () => {
  it('a page full of lines, with a heading, a coloured link and a small logo', () => {
    const p = page()
    p.rect(60, 40, 180, 10, BLACK, 2)
    p.lines(70, 350)
    p.rect(40, 200, 80, 3, [0, 0, 220], 2)
    p.rect(36, 20, 14, 12, [180, 20, 20])
    expect(isTextPage(p)).toBe(true)
  })

  it('an empty page and one on slightly grey or cream paper', () => {
    expect(isTextPage(page())).toBe(true)
    expect(isTextPage(page([236, 236, 234]).lines(40, 350))).toBe(true)
    expect(isTextPage(page([250, 245, 228]).lines(40, 350))).toBe(true)
  })

  it('a cover in colour, a dark one, and a photo above the text are pictures', () => {
    expect(isTextPage(page([40, 60, 115]))).toBe(false)
    expect(isTextPage(page([20, 20, 20]).lines(40, 350, WHITE))).toBe(false)
    const photo = page().lines(200, 350)
    photo.rect(60, 30, 180, 130, [120, 140, 90])
    expect(isTextPage(photo)).toBe(false)
  })

  it('a white cover with very large type or a coloured band is a picture', () => {
    const type = page()
    for (let i = 0; i < 5; i++) type.rect(40 + i * 46, 120, 22, 60, BLACK)
    expect(isTextPage(type)).toBe(false)
    const band = page().lines(200, 350)
    band.rect(0, 30, 306, 40, [250, 140, 20])
    expect(isTextPage(band)).toBe(false)
  })

  it('an old, yellowed title page stays as it is', () => {
    expect(isTextPage(page([222, 200, 150]).lines(40, 200))).toBe(false)
  })

  it('works for any size', () => {
    expect(isTextPage(page(WHITE, 20, 30))).toBe(true)
    expect(isTextPage(page(WHITE, 600, 40).lines(5, 30))).toBe(true)
    expect(isTextPage(page([200, 30, 30], 1, 1))).toBe(false)
  })
})
