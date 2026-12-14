// Saved words underlined in the book text (setting "markVocab"), colored by learning status:
// "new" for status 1–2, "learning" for 3–5; known (6) and ignored (0) words stay plain. Drawn with
// the CSS Custom Highlight API like the marks (highlights.ts), styles in prepareDocument (selection.ts).
import { STATUS_IGNORED, STATUS_KNOWN, type Term } from '../db/schema'
import { inflectionBases } from '../nlp/lemmatize'
import { hyphenatedWords, normalizeWord, PARAGRAPH_BREAK, wordSpans, type Span } from '../nlp/sentence'
import { rangeFromOffsets, type BlockText } from './selection'

export type VocabLevel = 'new' | 'learning'
export const VOCAB_LEVELS: VocabLevel[] = ['new', 'learning']
/** name of the CSS highlight for a level */
export const vocabHighlightName = (level: VocabLevel) => `vr-vocab-${level}`

export const vocabLevel = (status: number): VocabLevel | null =>
  status === STATUS_IGNORED || status >= STATUS_KNOWN || status < 1 ? null : status <= 2 ? 'new' : 'learning'

interface Phrase {
  /** the words after the first one */
  rest: string[]
  level: VocabLevel
}

export interface VocabIndex {
  /** single words: lemma, id and every form seen while reading */
  words: Map<string, VocabLevel>
  /** words of several parts ("look up"), by their first word, longest first */
  phrases: Map<string, Phrase[]>
}

/** How a word is compared: like the forms saved by saveLookup (normalizeWord, lower case). */
const keyOf = (word: string) => normalizeWord(word).toLowerCase()

/** "new" wins over "learning": the less known word is the one worth noticing. */
const stronger = (a: VocabLevel | undefined, b: VocabLevel): VocabLevel => (a === 'new' || b === 'new' ? 'new' : b)

export function buildVocabIndex(terms: Pick<Term, 'id' | 'lemma' | 'forms' | 'status'>[]): VocabIndex {
  const words = new Map<string, VocabLevel>()
  const phraseLevels = new Map<string, VocabLevel>()
  for (const t of terms) {
    const level = vocabLevel(t.status)
    if (!level) continue
    for (const raw of [t.id, t.lemma, ...t.forms]) {
      const k = keyOf(raw ?? '')
      if (!k) continue
      if (/\s/.test(k)) phraseLevels.set(k, stronger(phraseLevels.get(k), level))
      else words.set(k, stronger(words.get(k), level))
    }
  }
  const phrases = new Map<string, Phrase[]>()
  for (const [k, level] of phraseLevels) {
    const [first, ...rest] = k.split(/\s+/)
    phrases.set(first, [...(phrases.get(first) ?? []), { rest, level }])
  }
  for (const list of phrases.values()) list.sort((a, b) => b.rest.length - a.rest.length)
  return { words, phrases }
}

export const isEmptyIndex = (index: VocabIndex) => index.words.size === 0 && index.phrases.size === 0

/** A word of the text, normalized for comparing. */
export interface TextWord extends Span {
  key: string
}

/** The words of a text, ready for matchVocab (the costly part: keep it while the text stays the same). */
export function textWords(text: string): TextWord[] {
  const keep = hyphenatedWords(text)
  return wordSpans(text).map(w => ({ start: w.start, end: w.end, key: normalizeWord(w.word, keep).toLowerCase() }))
}

export type VocabHit = Span & { level: VocabLevel }

/** The saved words among `words` (from textWords(text)): phrases first, then words and their inflections. */
export function matchVocab(text: string, words: TextWord[], index: VocabIndex): VocabHit[] {
  const out: VocabHit[] = []
  if (isEmptyIndex(index)) return out
  // the next word continues the phrase only within the same paragraph
  const follows = (i: number) => i < words.length && !text.slice(words[i - 1].end, words[i].start).includes(PARAGRAPH_BREAK)
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    if (!w.key) continue
    const bases = inflectionBases(w.key)
    let hit: VocabHit | null = null
    if (index.phrases.size) {
      const candidates = [w.key, ...bases].flatMap(k => index.phrases.get(k) ?? [])
      for (const p of candidates) {
        let j = 0
        while (j < p.rest.length && follows(i + j + 1) && words[i + j + 1].key === p.rest[j]) j++
        if (j === p.rest.length && (!hit || words[i + j].end > hit.end)) hit = { start: w.start, end: words[i + j].end, level: p.level }
      }
    }
    if (hit) {
      out.push(hit)
      while (i + 1 < words.length && words[i + 1].start < hit.end) i++
      continue
    }
    const level = index.words.get(w.key) ?? bases.map(b => index.words.get(b)).find(Boolean)
    if (level) out.push({ start: w.start, end: w.end, level })
  }
  return out
}

/** The saved words in `text` (for tests and one-off use; the reader keeps textWords per document). */
export const findVocab = (text: string, index: VocabIndex): VocabHit[] => matchVocab(text, textWords(text), index)

const segmented = new WeakMap<Document, { text: string; words: TextWord[] }>()

/** Underlines the saved words in one book document (replaces what was drawn before); null clears. */
export function paintVocab(doc: Document, bt: BlockText | null, index: VocabIndex | null) {
  const win = doc.defaultView as (Window & typeof globalThis) | null
  const registry = win?.CSS?.highlights
  if (!registry || !win?.Highlight) return
  const byLevel = new Map<VocabLevel, Range[]>()
  if (bt && index && !isEmptyIndex(index)) {
    let cached = segmented.get(doc)
    if (cached?.text !== bt.text) {
      cached = { text: bt.text, words: textWords(bt.text) }
      segmented.set(doc, cached)
    }
    for (const hit of matchVocab(bt.text, cached.words, index)) {
      const range = rangeFromOffsets(bt, hit.start, hit.end)
      if (!range) continue
      const list = byLevel.get(hit.level)
      if (list) list.push(range)
      else byLevel.set(hit.level, [range])
    }
  }
  for (const level of VOCAB_LEVELS) {
    const ranges = byLevel.get(level)
    if (ranges?.length) registry.set(vocabHighlightName(level), new win.Highlight(...ranges))
    else registry.delete(vocabHighlightName(level))
  }
}
