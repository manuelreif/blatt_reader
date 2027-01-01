// Text helpers for finding the looked-up word and its sentence.
// Block text uses "\n" for line ends inside a paragraph (PDF text layers), so words
// hyphenated across lines ("statis-\ntical") can be joined again, and
// PARAGRAPH_BREAK between block elements (headings, paragraphs).

export const PARAGRAPH_BREAK = '\u2029'

const SOFT_HYPHEN = /­/g
const EDGE_PUNCT = /^[\s"'“”‘’«»„()[\]{}<>.,;:!?…–—-]+|[\s"'“”‘’«»„()[\]{}<>.,;:!?…–—-]+$/g

const sentenceSegmenter = new Intl.Segmenter('en', { granularity: 'sentence' })
const wordSegmenter = new Intl.Segmenter('en', { granularity: 'word' })

/**
 * Compounds a text writes with a hyphen inside a line ("fine-tuned"), lower case: evidence
 * that the same compound broken at a line end ("fine-\ntuned") keeps its hyphen.
 */
export function hyphenatedWords(text: string): Set<string> {
  const out = new Set<string>()
  for (const m of text.matchAll(/\p{L}+-\p{L}+/gu)) out.add(m[0].toLowerCase())
  return out
}

/**
 * Joins words hyphenated at a line end ("statis-\ntical") and turns remaining line breaks into
 * spaces. The hyphen stays next to a capital ("non-\nGaussian", "BERT-\nbased") and for
 * compounds in `keep` (see hyphenatedWords), also in another form ("fine-tuning" keeps
 * "fine-\ntuned": same first part, same first three letters after the hyphen).
 */
export function dehyphenate(text: string, keep?: ReadonlySet<string>): string {
  const kept = (a: string, b: string) => {
    const prefix = `${a}-${b.slice(0, 3)}`.toLowerCase()
    for (const k of keep ?? []) if (k.startsWith(prefix)) return true
    return false
  }
  return text
    .replace(SOFT_HYPHEN, '')
    .replace(/(\p{L}*\p{Ll})-\n(\p{Ll}+)/gu, (_, a: string, b: string) => (kept(a, b) ? `${a}-${b}` : a + b))
    .replace(/(\p{L})-\n(\p{L})/gu, '$1-$2')
    .replace(/\s*\n\s*/g, ' ')
}

export function cleanText(text: string, keep?: ReadonlySet<string>): string {
  return dehyphenate(text, keep).replace(/\s+/g, ' ').trim()
}

/** Trims quotes and punctuation, normalizes apostrophes and whitespace. */
export function normalizeWord(word: string, keep?: ReadonlySet<string>): string {
  return cleanText(word, keep).replace(/[’‘`]/g, "'").replace(EDGE_PUNCT, '').replace(/'s$/i, '')
}

export interface Span {
  start: number
  end: number
}

/**
 * Abbreviations that never end a sentence: the name, number or example they announce still follows. Those
 * that can end one ("etc.", "No.", "Jr.", "Inc.") are not here; after them a new sentence starts.
 */
const ANNOUNCING = new Set(
  (
    'Mr Mrs Ms Mx Messrs Mme Mlle Dr Drs Prof St Rev Hon Gen Col Maj Capt Lt Sgt Cpl Pvt Adm Cmdr Det Insp Supt ' +
    'Gov Sen Rep Pres Mt Fig Figs Eq Eqs Sec Vol Ch vs viz cf Cf e.g E.g i.e I.e'
  ).split(' '),
)

/** whether the sentence goes on from one piece of Intl.Segmenter to the next ("… was Mrs. " | "Carter's sister …") */
function goesOn(piece: string, next: string): boolean {
  if (piece.endsWith(PARAGRAPH_BREAK)) return false
  const word = /(?:^|[^\p{L}.])(\p{L}+(?:\.\p{L}+)*)\.\s*$/u.exec(piece)?.[1]
  if (!word) return false
  // the initials of a name, "J. | K. | Rowling"; a single one may as well end a sentence ("vitamin C.")
  const initial = /^\P{L}*\p{Lu}\.\s*$/u
  if (/^\p{Lu}$/u.test(word)) return initial.test(piece) || initial.test(next)
  if (ANNOUNCING.has(word)) return true
  // a chapter that starts in capitals ("MR. AND MRS. CARTER were"), but not an acronym ("with MS. The drug")
  return ANNOUNCING.has(word[0] + word.slice(1).toLowerCase()) && /^\P{L}*\p{Lu}{2}/u.test(next)
}

/** The sentence around `offset` in `text`. */
export function findSentence(text: string, offset: number): Span & { sentence: string } {
  const found = (start: number, end: number) => ({
    start,
    end,
    sentence: cleanText(text.slice(start, end), hyphenatedWords(text)),
  })
  // Intl.Segmenter ends a sentence at every "\n"; PDF lines are not sentences.
  // Same length, so offsets stay valid.
  const flat = text.replace(/\n/g, ' ')
  let start = 0
  let piece = ''
  for (const { index, segment } of sentenceSegmenter.segment(flat)) {
    if (piece && !goesOn(piece, segment)) {
      if (offset >= start && offset < index) return found(start, index)
      start = index
    }
    piece = segment
  }
  return offset >= start && offset < text.length ? found(start, text.length) : found(0, text.length)
}

/** A hyphen or soft hyphen, maybe followed by a line end: the two words around it are one ("statis-\ntical"). */
const joinable = (sep: string) => /^(-|\u00ad)\n?$/.test(sep)

/**
 * The word at `offset`. Joins "statis-\ntical" (hyphen at a line end) and keeps
 * hyphenated compounds ("well-known") together. If `offset` sits right after a
 * word (caret at its end), that word is returned.
 */
export function wordAt(text: string, offset: number): (Span & { word: string }) | null {
  const segs = [...wordSegmenter.segment(text)]
  const find = (o: number) => segs.findIndex(s => o >= s.index && o < s.index + s.segment.length && s.isWordLike)
  let i = find(offset)
  if (i < 0) i = find(offset - 1)
  if (i < 0) return null
  const sepAfter = (w: number) => {
    let j = w + 1
    let sep = ''
    while (j < segs.length && !segs[j].isWordLike) sep += segs[j++].segment
    return { sep, next: j < segs.length ? j : -1 }
  }
  const sepBefore = (w: number) => {
    let j = w - 1
    let sep = ''
    while (j >= 0 && !segs[j].isWordLike) sep = segs[j--].segment + sep
    return { sep, prev: j }
  }
  let first = i
  let last = i
  for (let a = sepAfter(last); a.next > 0 && joinable(a.sep); a = sepAfter(last)) last = a.next
  for (let b = sepBefore(first); b.prev >= 0 && joinable(b.sep); b = sepBefore(first)) first = b.prev
  const start = segs[first].index
  const end = segs[last].index + segs[last].segment.length
  return { start, end, word: normalizeWord(text.slice(start, end), hyphenatedWords(text)) }
}

/**
 * All words of `text` in order, joined like wordAt ("statis-\ntical", "well-known"). `word` is the raw
 * text of the span; normalize it with normalizeWord. Segmenting is the costly part: callers that
 * look at the same text again should keep the result.
 */
export function wordSpans(text: string): (Span & { word: string })[] {
  const out: (Span & { word: string })[] = []
  let cur: Span | null = null
  let sep = ''
  for (const seg of wordSegmenter.segment(text)) {
    if (!seg.isWordLike) {
      sep += seg.segment
      continue
    }
    if (cur && joinable(sep)) cur.end = seg.index + seg.segment.length
    else {
      if (cur) out.push({ ...cur, word: text.slice(cur.start, cur.end) })
      cur = { start: seg.index, end: seg.index + seg.segment.length }
    }
    sep = ''
  }
  if (cur) out.push({ ...cur, word: text.slice(cur.start, cur.end) })
  return out
}
