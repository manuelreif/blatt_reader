// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { layoutBox, sheetPlacement, trackVisualViewport } from '../src/util/visualViewport'

class FakeViewport extends EventTarget {
  offsetLeft = 0
  offsetTop = 0
  width = 400
  height = 800
  scale = 1
}

const vars = (el: HTMLElement) =>
  Object.fromEntries(['--vv-left', '--vv-top', '--vv-width', '--vv-height', '--vv-scale'].map(v => [v, el.style.getPropertyValue(v)]))

describe('trackVisualViewport', () => {
  afterEach(() => vi.useRealTimers())

  it('mirrors the visual viewport into CSS variables and follows pinch zoom', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] })
    const root = document.createElement('div')
    const vv = new FakeViewport()
    const stop = trackVisualViewport(root, vv as unknown as VisualViewport)
    expect(vars(root)).toEqual({ '--vv-left': '0px', '--vv-top': '0px', '--vv-width': '400px', '--vv-height': '800px', '--vv-scale': '1' })

    Object.assign(vv, { scale: 2.5, width: 160, height: 320, offsetLeft: 120, offsetTop: 300 })
    vv.dispatchEvent(new Event('resize'))
    vv.dispatchEvent(new Event('scroll'))
    vi.advanceTimersToNextFrame()
    expect(vars(root)).toEqual({ '--vv-left': '120px', '--vv-top': '300px', '--vv-width': '160px', '--vv-height': '320px', '--vv-scale': '2.5' })

    stop()
    expect(vars(root)).toEqual({ '--vv-left': '', '--vv-top': '', '--vv-width': '', '--vv-height': '', '--vv-scale': '' })
    vv.offsetLeft = 5
    vv.dispatchEvent(new Event('scroll'))
    vi.advanceTimersToNextFrame()
    expect(root.style.getPropertyValue('--vv-left')).toBe('')
  })

  it('does nothing without a visual viewport', () => {
    const root = document.createElement('div')
    trackVisualViewport(root, undefined)()
    expect(root.getAttribute('style')).toBeNull()
  })
})

describe('sheetPlacement', () => {
  const vv = { offsetTop: 0, height: 800 }
  it('puts the sheets on top for text in the lower half of the part on screen', () => {
    expect(sheetPlacement({ top: 290, bottom: 310 }, vv).top).toBe(false)
    expect(sheetPlacement({ top: 490, bottom: 510 }, vv).top).toBe(true)
    // pinch-zoomed in and panned down: the lower half of what is on screen counts
    expect(sheetPlacement({ top: 490, bottom: 510 }, { offsetTop: 300, height: 400 }).top).toBe(false)
    expect(sheetPlacement({ top: 540, bottom: 560 }, { offsetTop: 300, height: 400 }).top).toBe(true)
    expect(sheetPlacement({ top: 490, bottom: 510 }, { offsetTop: 0, height: 0 })).toEqual({ top: false, room: 0.55 })
  })

  it('keeps the sheets out of the text near the middle, but not smaller than 30 %', () => {
    // text far away: the usual 55 %
    expect(sheetPlacement({ top: 50, bottom: 70 }, vv).room).toBe(0.55)
    // just below the middle: the sheet on top ends 12 px above it
    expect(sheetPlacement({ top: 420, bottom: 440 }, vv).room).toBeCloseTo(408 / 800)
    // just above the middle: the sheet at the bottom starts 12 px below it
    expect(sheetPlacement({ top: 360, bottom: 380 }, vv).room).toBeCloseTo(408 / 800)
    // a tall passage across the middle: 30 % at least
    expect(sheetPlacement({ top: 100, bottom: 760 }, vv).room).toBe(0.3)
  })
})

describe('layoutBox', () => {
  /** an element with position: fixed; inset: 0 whose client rect starts at left/top */
  const fixedAt = (left: number, top: number) => ({ getBoundingClientRect: () => ({ left, top }) }) as Element
  const word = { left: 110, top: 333, right: 170, bottom: 353 }

  it('changes nothing where client rects count from the whole page (Chrome, or not zoomed in)', () => {
    expect(layoutBox(word, fixedAt(0, 0))).toEqual(word)
  })

  it('moves boxes that count from the part on screen (WebKit, pinch-zoomed in)', () => {
    expect(layoutBox(word, fixedAt(-130, -240))).toEqual({ left: 240, top: 573, right: 300, bottom: 593 })
  })

  it('so the sheets leave a word in the lower half free there too', () => {
    // as on a real iPad: zoomed in to 1.63, the word a little below the middle of the part on screen
    const vv = { offsetTop: 240, height: 648 }
    expect(sheetPlacement(layoutBox(word, fixedAt(-130, -240)), vv).top).toBe(true)
  })
})
