import { describe, expect, it, vi } from 'vitest'
import { GeminiError } from '../src/enrich/gemini'
import {
  geminiTranslationPrompt,
  isPassage,
  parseGeminiTranslation,
  translateWithGemini,
} from '../src/translate/geminiTranslate'

const answer = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] })

describe('geminiTranslationPrompt', () => {
  it('asks for the word as meant in its sentence, not the sentence', () => {
    const p = geminiTranslationPrompt('grabbed', 'She grabbed the "rope".')
    expect(p).toContain('Translate only "grabbed", not the sentence')
    expect(p).toContain('"She grabbed the \\"rope\\"."') // quoted safely
    expect(p).toContain('past tense stays past tense')
    expect(p).toContain('{"translation": "..."}')
  })

  it('translates a passage as a whole, with the text around it only as help', () => {
    const passage = 'It was the best of times, it was the worst of times.'
    const p = geminiTranslationPrompt(passage, 'Book the First. It was the best of times …')
    expect(p).toContain(`Passage: ${JSON.stringify(passage)}`)
    expect(p).toContain('do not translate it')
    expect(geminiTranslationPrompt(passage, '')).not.toContain('Text around it')
  })

  it('tells passages from words like the reader does (more than 6 words or 80 characters)', () => {
    expect(isPassage('look forward to it')).toBe(false)
    expect(isPassage('one two three four five six')).toBe(false)
    expect(isPassage('one two three four five six seven')).toBe(true)
    expect(isPassage('x'.repeat(81))).toBe(true)
  })
})

describe('parseGeminiTranslation', () => {
  it.each([
    ['{"translation": "Ufer"}', 'Ufer'],
    ['```json\n{"translation": " Ufer "}\n```', 'Ufer'],
    ['Ufer', 'Ufer'],
    ['„Ufer“', 'Ufer'],
    ['{"translation": ""}', ''],
    ['{"text": "Ufer"}', ''],
    ['{"translation": "Ufer"', ''],
    ['[]', ''],
  ])('%j → %j', (input, expected) => expect(parseGeminiTranslation(input)).toBe(expected))
})

describe('translateWithGemini', () => {
  it('asks for JSON with the device key and model', async () => {
    const f = vi.fn(async () => answer('{"translation": "Ufer"}'))
    expect(await translateWithGemini('bank', 'the bank of the river', { key: 'k', model: 'm', fetchImpl: f })).toBe('Ufer')
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toContain('/models/m:generateContent')
    expect(JSON.parse(init.body as string).generationConfig.responseMimeType).toBe('application/json')
  })

  it('says so when the answer holds no translation', async () => {
    const f = vi.fn(async () => answer('{"oops": 1}'))
    await expect(translateWithGemini('bank', 'x', { key: 'k', fetchImpl: f })).rejects.toThrow(
      new GeminiError('Gemini hat keine brauchbare Übersetzung geliefert'),
    )
  })

  it('reports a used-up quota without pointing to copy-paste', async () => {
    const f = vi.fn(async () => Response.json({}, { status: 429 }))
    const err = (await translateWithGemini('bank', 'x', { key: 'k', fetchImpl: f }).catch(e => e)) as GeminiError
    expect(err.status).toBe(429)
    expect(err.message).not.toContain('Copy-Paste')
  })
})
