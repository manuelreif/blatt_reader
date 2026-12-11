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
