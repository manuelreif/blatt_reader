import { describe, expect, it } from 'vitest'
import { isAppleTouch } from '../src/util/platform'

const SAFARI = 'AppleWebKit/605.1.15 (KHTML, like Gecko)'

describe('isAppleTouch', () => {
  it.each([
    ['iPad, Safari (calls itself a Mac)', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAFARI} Version/18.5 Safari/605.1.15`, 5, true],
    ['iPad, Chrome', `Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) ${SAFARI} CriOS/143.0.0.0 Mobile/15E148 Safari/604.1`, 5, true],
    ['iPhone', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) ${SAFARI} Version/18.5 Mobile/15E148 Safari/604.1`, 5, true],
    ['Mac', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAFARI} Version/18.5 Safari/605.1.15`, 0, false],
    ['Android', 'Mozilla/5.0 (Linux; Android 16; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 5, false],
    ['Windows with a touch screen', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', 10, false],
  ])('%s', (_name, userAgent, maxTouchPoints, expected) => {
    expect(isAppleTouch({ userAgent, maxTouchPoints })).toBe(expected)
  })
})
