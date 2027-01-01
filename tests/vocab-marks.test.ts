import { describe, expect, it } from 'vitest'
import type { Term } from '../src/db/schema'
import { buildVocabIndex, findVocab, textWords, matchVocab, vocabLevel } from '../src/reader/vocabMarks'

type T = Pick<Term, 'id' | 'lemma' | 'forms' | 'status'>
const term = (lemma: string, status = 1, forms: string[] = []): T => ({ id: lemma, lemma, forms, status })

/** the marked text and its level, in order */
const marked = (text: string, terms: T[]) =>
  findVocab(text, buildVocabIndex(terms)).map(h => `${text.slice(h.start, h.end)}:${h.level}`)

describe('vocabLevel', () => {
  it('is strong for status 1–2, faint for 3–5, none for ignored and known', () => {
    expect(vocabLevel(0)).toBeNull()
    expect(vocabLevel(1)).toBe('new')
    expect(vocabLevel(2)).toBe('new')
    expect(vocabLevel(3)).toBe('learning')
    expect(vocabLevel(5)).toBe('learning')
    expect(vocabLevel(6)).toBeNull()
  })
})

describe('buildVocabIndex', () => {
  it('takes lemma and forms of words being learned only', () => {
    const index = buildVocabIndex([term('go', 1, ['went']), term('bank', 0), term('house', 6), term('ufer', 4)])
    expect([...index.words.keys()].sort()).toEqual(['go', 'ufer', 'went'])
    expect(index.words.get('ufer')).toBe('learning')
  })

  it('gives a form shared by two words the stronger level', () => {
    const index = buildVocabIndex([term('lead', 4, ['leads']), term('leads', 1)])
    expect(index.words.get('leads')).toBe('new')
  })

  it('normalizes apostrophes and keeps phrases apart', () => {
    const index = buildVocabIndex([term('give up', 2, ['gave up']), term("don’t", 3)])
    expect(index.words.has("don't")).toBe(true)
    expect(index.phrases.get('give')?.[0]).toEqual({ rest: ['up'], level: 'new' })
    expect(index.phrases.get('gave')?.[0].rest).toEqual(['up'])
  })
})

describe('findVocab', () => {
  it('marks saved forms, the lemma and inflections, ignoring case', () => {
    const text = 'He grabbed the rope. Grabbing it again, he grabs more; the grab held.'
    expect(marked(text, [term('grab')])).toEqual(['grabbed:new', 'Grabbing:new', 'grabs:new', 'grab:new'])
  })

  it('marks forms seen while reading that no rule finds', () => {
    expect(marked('She went home.', [term('go', 3, ['went'])])).toEqual(['went:learning'])
  })

  it('does not mark words that only look like an inflection', () => {
    expect(marked('At the corner a flower.', [term('corn'), term('flow')])).toEqual([])
  })

  it('marks a possessive and a word hyphenated at a line end', () => {
    expect(marked("The bank's statis-\ntical model.", [term('bank'), term('statistical', 4)])).toEqual([
      "bank's:new",
      'statis-\ntical:learning',
    ])
  })

  it('does not mark a part of a hyphenated compound', () => {
    expect(marked('A fine-grained view, fine.', [term('fine')])).toEqual(['fine:new'])
  })

  it('marks phrases as a whole, also across a line end and inflected', () => {
    const terms = [term('give up', 1), term('give', 4)]
    expect(marked('Never give\nup. She gives up. Give it.', terms)).toEqual([
      'give\nup:new',
      'gives up:new',
      'Give:learning',
    ])
  })

  it('does not join a phrase across paragraphs', () => {
    expect(marked('They give Up is a word.', [term('give up')])).toEqual([])
  })

  it('leaves out ignored and known words', () => {
    expect(marked('bank house', [term('bank', 0), term('house', 6)])).toEqual([])
  })

  it('does not slow down with the number of words on a long chapter', () => {
    const terms = Array.from({ length: 2000 }, (_, i) => term(`word${i}`, (i % 5) + 1))
    terms.push(term('river'), term('look up', 2))
    const text = 'The bank of the river was steep, and they looked up at the sky again. '.repeat(4300)
    const words = textWords(text)
    const index = buildVocabIndex(terms)
    const t0 = performance.now()
    const hits = matchVocab(text, words, index)
    const ms = performance.now() - t0
    expect(hits.length).toBe(4300 * 2)
    // matching runs on every change of the words; segmenting (textWords) only when the text changes
    // (usually below 100 ms; the limit leaves room for a busy computer, a search through all saved words takes over 2 s)
    expect(ms).toBeLessThan(1000)
  })
})
