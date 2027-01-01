import { describe, expect, it } from 'vitest'
import { cleanText, dehyphenate, findSentence, hyphenatedWords, normalizeWord, PARAGRAPH_BREAK, wordAt, wordSpans } from '../src/nlp/sentence'

describe('normalizeWord', () => {
  it('trims punctuation and quotes', () => {
    expect(normalizeWord('“estimator,”')).toBe('estimator')
    expect(normalizeWord('(bias)')).toBe('bias')
  })
  it('drops possessive s and normalizes apostrophes', () => {
    expect(normalizeWord("Bayes’s")).toBe('Bayes')
    expect(normalizeWord("don’t")).toBe("don't")
  })
  it('keeps hyphenated compounds', () => {
    expect(normalizeWord('well-known')).toBe('well-known')
  })
})

describe('dehyphenate', () => {
  it('joins words split at a line end', () => {
    expect(dehyphenate('a statis-\ntical model')).toBe('a statistical model')
  })
  it('keeps hyphens next to capitals and turns line breaks into spaces', () => {
    expect(dehyphenate('non-\nGaussian noise\nhere')).toBe('non-Gaussian noise here')
    expect(dehyphenate('a BERT-\nbased model')).toBe('a BERT-based model')
  })
  it('keeps the hyphen of compounds the text writes with one elsewhere', () => {
    // BERT paper: "fine-\ntuned" at a line end, "fine-tuned" inside a line
    const text = 'can be fine-\ntuned with one layer. All fine-tuned models are pre-\ntrained.'
    const keep = hyphenatedWords(text)
    expect(keep).toEqual(new Set(['fine-tuned']))
    expect(dehyphenate(text, keep)).toBe('can be fine-tuned with one layer. All fine-tuned models are pretrained.')
    expect(findSentence(text, 3).sentence).toBe('can be fine-tuned with one layer.')
    expect(wordAt(text, text.indexOf('tuned'))!.word).toBe('fine-tuned')
    expect(wordAt(text, text.indexOf('trained'))!.word).toBe('pretrained')
  })
  it('takes other forms of the compound as evidence too', () => {
    const keep = new Set(['fine-tuning', 'pre-trained'])
    expect(dehyphenate('is fine-\ntuned and pre-\ntrains a statis-\ntical model', keep)).toBe(
      'is fine-tuned and pre-trains a statistical model',
    )
  })
  it('removes soft hyphens', () => {
    expect(cleanText('esti­mator')).toBe('estimator')
  })
})

describe('findSentence', () => {
  const text = 'The estimator is biased. However, it is consistent! Is it efficient?'
  it('returns the sentence around an offset', () => {
    expect(findSentence(text, text.indexOf('consistent')).sentence).toBe('However, it is consistent!')
    expect(findSentence(text, 0).sentence).toBe('The estimator is biased.')
  })
  it('handles line breaks inside a sentence', () => {
    const pdf = 'We fit a statis-\ntical model\nto the data. Then we stop.'
    expect(findSentence(pdf, 5).sentence).toBe('We fit a statistical model to the data.')
  })

  /** the sentences of `text`, as every one of its characters finds them */
  const sentences = (text: string) => [...new Set(Array.from(text, (_, i) => findSentence(text, i).sentence))]

  it('goes on after titles and other abbreviations that need what follows', () => {
    // (the lines as in a PDF: the title stands at the end of one)
    const novel =
      'Nobody was to hear of the Millers. Mrs.\nMiller was Mrs. Carter\'s sister, but they had not met for years;\nin fact, Mrs. Carter pretended she had no sister. The Carters shuddered.'
    expect(sentences(novel)).toEqual([
      'Nobody was to hear of the Millers.',
      "Mrs. Miller was Mrs. Carter's sister, but they had not met for years; in fact, Mrs. Carter pretended she had no sister.",
      'The Carters shuddered.',
    ])
    expect(sentences('“Mr. Hall?” asked Dr. Grant. Prof. Lee nodded.')).toEqual(['“Mr. Hall?”', 'asked Dr. Grant.', 'Prof. Lee nodded.'])
    expect(sentences('MR. AND MRS. CARTER were proud. They said so.')).toEqual(['MR. AND MRS. CARTER were proud.', 'They said so.'])
    expect(sentences('Large models (e.g. BERT, cf. Fig. A) win. See Sec. B for Smith vs. Jones.')).toEqual([
      'Large models (e.g. BERT, cf. Fig. A) win.',
      'See Sec. B for Smith vs. Jones.',
    ])
    expect(sentences('Cf. Fig. A below. I.e. BERT wins.')).toEqual(['Cf. Fig. A below.', 'I.e. BERT wins.'])
  })

  it('goes on after the initials of a name', () => {
    expect(sentences('It is by J. K. Rowling. J. R. R. Tolkien wrote another.')).toEqual(['It is by J. K. Rowling.', 'J. R. R. Tolkien wrote another.'])
  })

  it('still ends after abbreviations and letters that can end a sentence', () => {
    for (const two of [
      ['They sell pears, plums, etc.', 'The shop closes at six.'],
      ['She said No.', 'Then she left.'],
      ['He moved to the U.S.', 'The flight took hours.'],
      ['We take vitamin C.', 'The effect is small.'],
      ['He did one more rep.', 'Then he sat down.'],
      // acronyms and variables that look like a title
      ['It helps people with MS.', 'The drug is new.'],
      ['They use neural MT.', 'We do not.'],
      ['Take any vertex v.', 'Its degree is even.'],
    ])
      expect(sentences(two.join(' '))).toEqual(two)
  })

  it('never goes on into the next paragraph', () => {
    const text = `Signed by Dr.${PARAGRAPH_BREAK}The next paragraph.`
    expect(findSentence(text, 0).sentence).toBe('Signed by Dr.')
    expect(findSentence(text, text.length - 1).sentence).toBe('The next paragraph.')
  })
})

describe('wordAt', () => {
  it('finds the word at an offset', () => {
    const t = 'The quick brown fox.'
    expect(wordAt(t, t.indexOf('brown') + 2)?.word).toBe('brown')
  })
  it('accepts a caret right after the word', () => {
    const t = 'quick brown fox'
    expect(wordAt(t, 'quick brown'.length)?.word).toBe('brown')
  })
  it('returns null on whitespace between words', () => {
    expect(wordAt('a  b', 2)).toBeNull()
  })
  it('joins a word hyphenated across lines', () => {
    const t = 'a statis-\ntical model'
    const w = wordAt(t, t.indexOf('tical') + 1)!
    expect(w.word).toBe('statistical')
    expect(t.slice(w.start, w.end)).toBe('statis-\ntical')
  })
  it('keeps hyphenated compounds together', () => {
    const t = 'a well-known result'
    expect(wordAt(t, t.indexOf('known'))?.word).toBe('well-known')
  })
})

describe('paragraph breaks', () => {
  it('keeps a heading out of the following sentence', async () => {
    const { PARAGRAPH_BREAK } = await import('../src/nlp/sentence')
    const t = `Chapter One${PARAGRAPH_BREAK}It was a dark night.`
    expect(findSentence(t, t.indexOf('dark')).sentence).toBe('It was a dark night.')
  })
})

describe('wordSpans', () => {
  it('lists every word with its offsets, joined like wordAt', () => {
    const t = 'A well-known statis-\ntical test, isn\'t it?'
    const words = wordSpans(t)
    expect(words.map(w => w.word)).toEqual(['A', 'well-known', 'statis-\ntical', 'test', "isn't", 'it'])
    for (const w of words) expect(t.slice(w.start, w.end)).toBe(w.word)
    // the same span wordAt finds
    const at = wordAt(t, t.indexOf('tical'))!
    const span = words[2]
    expect([span.start, span.end]).toEqual([at.start, at.end])
  })

  it('keeps words apart across a dash with spaces and across paragraphs', () => {
    expect(wordSpans('one - two\u2029three').map(w => w.word)).toEqual(['one', 'two', 'three'])
    expect(wordSpans('')).toEqual([])
  })
})
