import { describe, expect, it } from 'vitest'
import { inflectionBases, lemmatize, stemVariants } from '../src/nlp/lemmatize'

describe('lemmatize', () => {
  it('finds base forms using the sentence', async () => {
    expect((await lemmatize('went', 'She went home early.')).lemma).toBe('go')
    expect((await lemmatize('studies', 'Two studies show this.')).lemma).toBe('study')
    expect((await lemmatize('estimators', 'The estimators were biased.')).lemma).toBe('estimator')
  })
  it('reports a part of speech for single words', async () => {
    expect((await lemmatize('running', 'He was running late.')).pos).toBe('verb')
  })
  it('keeps phrases as phrases', async () => {
    const r = await lemmatize('give up', 'Never give up on your dreams.')
    expect(r.lemma).toBe('give up')
    expect(r.pos).toBeUndefined()
  })
  it('keeps -ly adverbs instead of their adjective', async () => {
    for (const [word, sentence, adj] of [
      ['jointly', 'We jointly condition on both left and right context.', 'joint'],
      ['hardly', 'We hardly noticed.', 'hard'],
      ['quickly', 'He ran quickly.', 'quick'],
    ]) {
      const r = await lemmatize(word, sentence)
      expect(r.lemma).toBe(word)
      expect(r.pos).toBe('adv')
      expect(r.candidates[0]).toBe(word)
      expect(r.candidates).toContain(adj)
    }
  })
  it('leaves -ly adjectives to compromise', async () => {
    expect((await lemmatize('friendly', 'A friendly dog.')).lemma).toBe('friendly')
  })
  it('keeps hyphenated words as written', async () => {
    for (const [word, sentence] of [
      ['fine-grained', 'This yields fine-grained representations.'],
      ['well-known', 'A well-known result.'],
      ['left-to-right', 'A left-to-right model.'],
      ['state-of-the-art', 'A state-of-the-art model.'],
    ]) {
      const r = await lemmatize(word, sentence)
      expect(r.lemma).toBe(word)
      expect(r.candidates[0]).toBe(word)
      expect(r.candidates.some(c => /\s/.test(c))).toBe(false)
    }
  })
  it('takes the part of speech of a compound from its last part', async () => {
    expect((await lemmatize('well-known', 'A well-known result.')).pos).toBe('adj')
    expect((await lemmatize('self-attention', 'Self-attention layers help.')).pos).toBe('noun')
  })
  it('offers the surface form as a dictionary candidate', async () => {
    expect((await lemmatize('Heteroscedasticity', '')).candidates).toContain('heteroscedasticity')
  })
})

describe('stemVariants', () => {
  it('covers common inflections', () => {
    expect(stemVariants('studies')).toContain('study')
    expect(stemVariants('stopped')).toContain('stop')
    expect(stemVariants('making')).toContain('make')
    expect(stemVariants('quickly')).toContain('quick')
  })
})

describe('lemmatize without compromise', () => {
  it('still gives dictionary candidates when the chunk fails to load, and retries next time', async () => {
    const { setNlpImporterForTests } = await import('../src/nlp/lemmatize')
    const real = (await import('compromise')).default
    let calls = 0
    setNlpImporterForTests(async () => {
      if (calls++ === 0) throw new TypeError('Failed to fetch dynamically imported module')
      return real
    })
    const warn = console.warn
    console.warn = () => {}
    try {
      const fallback = await lemmatize('estimators', 'The estimators were biased.')
      expect(fallback.lemma).toBe('estimators')
      expect(fallback.candidates).toContain('estimator')
      expect((await lemmatize('went', 'She went home early.')).lemma).toBe('go')
      expect(calls).toBe(2)
    } finally {
      console.warn = warn
      setNlpImporterForTests(() => import('compromise').then(m => m.default))
    }
  })
})

describe('inflectionBases', () => {
  it('undoes -s, -es, -ies, -ed, -ied and -ing', () => {
    expect(inflectionBases('banks')).toContain('bank')
    expect(inflectionBases('boxes')).toContain('box')
    expect(inflectionBases('raises')).toContain('raise')
    expect(inflectionBases('studies')).toContain('study')
    expect(inflectionBases('grabbed')).toContain('grab')
    expect(inflectionBases('raised')).toContain('raise')
    expect(inflectionBases('carried')).toContain('carry')
    expect(inflectionBases('grabbing')).toContain('grab')
    expect(inflectionBases('making')).toContain('make')
    expect(inflectionBases('Walking')).toContain('walk')
  })

  it('leaves out -ly, -er, -est, short words and non-words', () => {
    expect(inflectionBases('corner')).toEqual([])
    expect(inflectionBases('quickly')).toEqual([])
    expect(inflectionBases('fastest')).toEqual([])
    expect(inflectionBases('bed')).toEqual([])
    expect(inflectionBases('class')).toEqual([])
    expect(inflectionBases('well-known')).toEqual([])
    expect(inflectionBases('goes')).not.toContain('go')
  })
})
