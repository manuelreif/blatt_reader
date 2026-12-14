import type nlpType from 'compromise'
import { normalizeWord } from './sentence'

export interface LemmaInfo {
  /** base form, lowercase ("went" → "go") */
  lemma: string
  /** coarse part of speech from compromise */
  pos?: string
  /** further spellings to try in the dictionary */
  candidates: string[]
}

const POS_ORDER: [string, string][] = [
  ['Verb', 'verb'],
  ['Noun', 'noun'],
  ['Adjective', 'adj'],
  ['Adverb', 'adv'],
  ['Preposition', 'prep'],
  ['Conjunction', 'conj'],
  ['Pronoun', 'pron'],
]

type Nlp = typeof nlpType

// compromise is ~350 kB; load it with the first lookup instead of at startup
let nlpModule: Promise<Nlp | null> | null = null

/** For tests: makes the next loadNlp() use `importer` instead of the real import. */
let importNlp = (): Promise<Nlp> => import('compromise').then(m => m.default)
export function setNlpImporterForTests(importer: () => Promise<Nlp>) {
  importNlp = importer
  nlpModule = null
}

/**
 * compromise, or null if its chunk cannot be loaded. Its file name changes with every deploy
 * (it imports from the main chunk), so a page still running the previous version, whose service
 * worker has already swapped in the new one, finds the old file gone. The lookup then goes on
 * without base forms, and the next one tries the import again.
 */
const loadNlp = () =>
  (nlpModule ??= importNlp().catch(e => {
    console.warn('compromise not available, looking up without base forms', e)
    nlpModule = null
    return null
  }))

function rootInSentence(nlp: Nlp | null, surface: string, sentence: string): { root?: string; tags: string[][] } {
  if (!nlp) return { tags: [] }
  try {
    const doc = nlp(sentence || surface)
    doc.compute('root')
    let match = doc.match(surface.replace(/[^\p{L}\p{N}' -]/gu, ' ').trim())
    if (!match.found) {
      const alone = nlp(surface)
      alone.compute('root')
      match = alone
    }
    const json = match.json() as { terms?: { tags?: string[] }[] }[]
    const tags = json[0]?.terms?.map(t => t.tags ?? []) ?? []
    const root = match.text('root').trim().toLowerCase()
    return { root: root || undefined, tags }
  } catch {
    return { tags: [] }
  }
}

/** Simple suffix rules as a fallback for words compromise does not know. */
export function stemVariants(word: string): string[] {
  const w = word.toLowerCase()
  const out: string[] = []
  const add = (s: string) => s.length > 1 && s !== w && out.push(s)
  if (w.endsWith('ies')) add(w.slice(0, -3) + 'y')
  if (w.endsWith('es')) add(w.slice(0, -2))
  if (w.endsWith('s') && !w.endsWith('ss')) add(w.slice(0, -1))
  if (w.endsWith('ied')) add(w.slice(0, -3) + 'y')
  if (w.endsWith('ed')) {
    add(w.slice(0, -2))
    add(w.slice(0, -1))
    if (/(.)\1ed$/.test(w)) add(w.slice(0, -3))
  }
  if (w.endsWith('ing')) {
    add(w.slice(0, -3))
    add(w.slice(0, -3) + 'e')
    if (/(.)\1ing$/.test(w)) add(w.slice(0, -4))
  }
  if (w.endsWith('ly')) add(w.slice(0, -2))
  if (w.endsWith('er')) add(w.slice(0, -2))
  if (w.endsWith('est')) add(w.slice(0, -3))
  return [...new Set(out)]
}

/**
 * Base forms a word may be an inflection of, for marking saved words in the text (src/reader/vocabMarks.ts).
 * Stricter than stemVariants: only -s, -es, -ies, -ed, -ied and -ing, words of 4+ letters, bases of 3+.
 * stemVariants also strips -ly, -er and -est, which would mark "corner" for a saved "corn".
 */
export function inflectionBases(word: string): string[] {
  const w = word.toLowerCase()
  if (w.length < 4 || !/^\p{L}+$/u.test(w)) return []
  const out: string[] = []
  const add = (s: string) => s.length >= 3 && s !== w && out.push(s)
  if (w.endsWith('ies')) add(w.slice(0, -3) + 'y')
  else if (w.endsWith('es')) {
    add(w.slice(0, -2))
    add(w.slice(0, -1))
  } else if (w.endsWith('s') && !w.endsWith('ss')) add(w.slice(0, -1))
  if (w.endsWith('ied')) add(w.slice(0, -3) + 'y')
  else if (w.endsWith('ed')) {
    add(w.slice(0, -2))
    add(w.slice(0, -1))
    if (/(.)\1ed$/.test(w)) add(w.slice(0, -3))
  }
  if (w.endsWith('ing')) {
    add(w.slice(0, -3))
    add(w.slice(0, -3) + 'e')
    if (/(.)\1ing$/.test(w)) add(w.slice(0, -4))
  }
  return [...new Set(out)]
}

export async function lemmatize(surface: string, sentence = ''): Promise<LemmaInfo> {
  const word = normalizeWord(surface)
  const lower = word.toLowerCase()
  const isPhrase = /\s/.test(word)
  const { root, tags } = rootInSentence(await loadNlp(), word, sentence)
  const pos = isPhrase ? undefined : posOf(tags, lower)
  if (!isPhrase && lower.includes('-')) return hyphenated(lower, root, pos)
  // compromise gives an adverb's adjective as root ("jointly" → "joint", "hardly" → "hard"),
  // but the adverb is the word to learn; the adjective stays a fallback for the dictionary.
  if (!isPhrase && pos === 'adv' && lower.endsWith('ly')) {
    return { lemma: lower, pos, candidates: [...new Set([lower, ...(root ? [root] : []), ...stemVariants(lower)])] }
  }
  const lemma = root && (!isPhrase || root.split(' ').length === lower.split(' ').length) ? root : lower
  const candidates = [...new Set([lemma, lower, ...(isPhrase ? [] : stemVariants(lower))])]
  return { lemma, pos, candidates }
}

/** Part of speech; a hyphenated compound takes it from its last part ("well-known" → adj). */
function posOf(tags: string[][], lower: string): string | undefined {
  const relevant = lower.includes('-') ? tags.slice(-1) : tags
  const flat = relevant.flat()
  return POS_ORDER.find(([tag]) => flat.includes(tag))?.[1]
}

/**
 * compromise splits "fine-grained" into two terms and roots each on its own, joined by a space
 * ("fine grained", "left-to-right" → "leave to right"). Keep the word as written; the rooted
 * form, re-hyphenated, is only a later dictionary candidate.
 */
function hyphenated(lower: string, root: string | undefined, pos: string | undefined): LemmaInfo {
  const parts = lower.split('-').length
  const rooted = root && root.split(' ').length === parts ? root.split(' ').join('-') : root
  const candidates = [...new Set([lower, ...(rooted && !/\s/.test(rooted) ? [rooted] : []), ...stemVariants(lower)])]
  return { lemma: lower, pos, candidates }
}
