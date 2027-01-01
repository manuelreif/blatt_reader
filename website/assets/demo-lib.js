// Pure helpers of the demo (assets/site.js), without DOM, so tests/website.test.ts can check them.

/**
 * The sentence of `text` that contains the characters from `start` to `end`.
 * @param {string} text
 * @param {number} start
 * @param {number} end
 * @returns {string}
 */
export function sentenceAround(text, start, end) {
  // Intl.Segmenter ends sentences at every line break (see findSentence in the app): replace them by spaces
  // of the same length, so the offsets still fit
  const flat = text.replace(/[\r\n]/g, ' ')
  const tidy = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim()
  for (const { segment, index } of new Intl.Segmenter('en', { granularity: 'sentence' }).segment(flat))
    if (index <= start && end <= index + segment.length) return tidy(segment)
  return tidy(flat)
}

/**
 * The sentence split around the first whole-word match: [before, word, after].
 * @param {string} sentence
 * @param {string} word
 * @returns {[string, string, string]}
 */
export function splitAt(sentence, word) {
  const m = new RegExp(`\\b${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').exec(sentence)
  if (!m) return [sentence, '', '']
  return [sentence.slice(0, m.index), m[0], sentence.slice(m.index + m[0].length)]
}

/**
 * senses="Glück; Vermögen, Reichtum" → ['Glück', 'Vermögen, Reichtum']
 * @param {string | undefined} value
 * @returns {string[]}
 */
export function parseSenses(value) {
  return (value ?? '')
    .split(';')
    .map(s => s.trim())
    .filter(Boolean)
}

/**
 * The mode after `current` in `modes`, round and round (like nextMode in src/reader/modes.ts).
 * @param {string[]} modes
 * @param {string} current
 * @returns {string}
 */
export function nextMode(modes, current) {
  return modes[(modes.indexOf(current) + 1) % modes.length]
}

/**
 * @typedef {{ touches: number, points: { id: number, x: number, y: number }[], t: number }} TouchSample
 * touches: fingers on the screen after the event; points: the fingers that changed
 */

const TAP_MS = 350
const TAP_MOVE = 12

/**
 * Detects a two-finger tap, with the thresholds of createGestureTracker in src/reader/modes.ts (the website
 * has no build step and cannot import from src/). `multi` tells whether a multi-finger gesture is running or
 * just ended: the clicks of its fingers are no taps on a word.
 */
export function createTwoFingerTap() {
  let start = 0
  let maxFingers = 0
  let moved = false
  /** @type {Map<number, { x: number, y: number }>} */
  const origin = new Map()
  let lastMultiEnd = -Infinity

  /** @param {TouchSample} s */
  const track = s => {
    for (const p of s.points) {
      const o = origin.get(p.id)
      if (o && Math.hypot(p.x - o.x, p.y - o.y) > TAP_MOVE) moved = true
    }
  }

  return {
    /** @param {TouchSample} s */
    start(s) {
      if (origin.size === 0) {
        start = s.t
        maxFingers = 0
        moved = false
      }
      for (const p of s.points) origin.set(p.id, { x: p.x, y: p.y })
      maxFingers = Math.max(maxFingers, s.touches, origin.size)
    },
    move: track,
    /**
     * true when this touchend finishes a two-finger tap
     * @param {TouchSample} s
     */
    end(s) {
      track(s)
      if (s.touches > 0) return false
      origin.clear()
      if (maxFingers < 2) return false
      lastMultiEnd = s.t
      return maxFingers === 2 && !moved && s.t - start <= TAP_MS
    },
    /**
     * touchcancel: the gesture is off
     * @param {number} t
     */
    cancel(t) {
      origin.clear()
      if (maxFingers > 1) lastMultiEnd = t
    },
    /**
     * a multi-finger gesture is running or ended just now
     * @param {number} t
     */
    multi(t) {
      return maxFingers > 1 && (origin.size > 0 || t - lastMultiEnd < 400)
    },
  }
}

/**
 * Which install tab fits the visitor's device. An iPad usually calls itself a Mac; no Mac has a touch
 * screen, that tells them apart (like isAppleTouch in the app, src/util/platform.ts).
 * @param {{ userAgent: string, maxTouchPoints?: number }} nav
 * @returns {'ios' | 'android' | 'desktop'}
 */
export function visitorDevice({ userAgent, maxTouchPoints = 0 }) {
  if (/iPhone|iPad|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1)) return 'ios'
  return /Android/.test(userAgent) ? 'android' : 'desktop'
}
