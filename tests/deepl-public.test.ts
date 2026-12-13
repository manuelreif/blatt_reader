import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// the public edition (src/edition.ts): the server never lends its DeepL key
vi.mock('../src/edition', async importOriginal => {
  const real = await importOriginal<typeof import('../src/edition')>()
  return { ...real, EDITION: 'public', features: real.featuresFor('public') }
})

const { db } = await import('../src/db/schema')
const { setSetting } = await import('../src/settings/settings')
const { deeplUsable, pickTranslator, translateInContext, TranslateError } = await import('../src/translate/deepl')
const { retryPendingTranslations } = await import('../src/translate/pending')

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()))
})

describe('DeepL in the public edition', () => {
  it('needs an own key', () => {
    expect(deeplUsable('')).toBe(false)
    expect(deeplUsable('  ')).toBe(false)
    expect(deeplUsable('1234abcd:fx')).toBe(true)
  })

  it('sends nothing without a key and says so', async () => {
    const f = vi.fn(async () => Response.json({ translation: 'Ufer' }))
    const error = await translateInContext('bank', 'the bank', { fetchImpl: f }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(TranslateError)
    expect((error as InstanceType<typeof TranslateError>).noKey).toBe(true)
    expect((error as Error).message).toContain('eigenen kostenlosen DeepL- oder Gemini-Key')
    expect(f).not.toHaveBeenCalled()
  })

  it('translates with the device key once there is one', async () => {
    await setSetting('deeplKey', '1234abcd:fx')
    const f = vi.fn(async () => Response.json({ translation: 'Ufer', keySource: 'own' }))
    expect((await translateInContext('bank', 'the bank', { fetchImpl: f })).translation).toBe('Ufer')
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toMatchObject({ 'x-deepl-key': '1234abcd:fx' })
  })

  it('does not retry pending translations without a key', async () => {
    await db.contexts.add({ termId: 't', surface: 'bank', sentence: 'the bank', createdAt: 1, deeplPending: true } as never)
    const r = await retryPendingTranslations()
    expect(r.done).toBe(0)
    expect(r.failed).toContain('eigenen kostenlosen DeepL- oder Gemini-Key')
  })
})

describe('Gemini without a DeepL key (public edition)', () => {
  const answer = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] })

  it('picks DeepL with its key, else Gemini with its key, else nobody', () => {
    expect(pickTranslator({ deeplKey: 'k:fx', geminiKey: 'AIza' })).toBe('deepl')
    expect(pickTranslator({ deeplKey: ' ', geminiKey: 'AIza' })).toBe('gemini')
    expect(pickTranslator({ deeplKey: '', geminiKey: '  ' })).toBeNull()
  })

  it('translates with Gemini straight from the browser, never through /api/translate', async () => {
    await setSetting('geminiKey', 'AIza-test')
    await setSetting('geminiModel', 'gemini-test')
    const f = vi.fn(async () => answer('{"translation": "Ufer"}'))
    const r = await translateInContext('bank', 'We sat on the bank of the river.', { fetchImpl: f })
    expect(r).toEqual({ translation: 'Ufer', source: 'gemini' })
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent')
    expect(init.headers).toMatchObject({ 'x-goog-api-key': 'AIza-test' })
    expect(init.headers).not.toHaveProperty('x-deepl-key')
    const prompt = JSON.parse(init.body as string).contents[0].parts[0].text as string
    expect(prompt).toContain('"bank"')
    expect(prompt).toContain('"We sat on the bank of the river."')
  })

  it("turns Gemini's errors into TranslateError", async () => {
    await setSetting('geminiKey', 'AIza-test')
    const f = vi.fn(async () => Response.json({}, { status: 429 }))
    const error = await translateInContext('bank', 'x', { fetchImpl: f }).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(TranslateError)
    expect((error as Error).message).toBe('Kontingent von Gemini erreicht (pro Minute oder pro Tag), später erneut versuchen')
  })

  it('catches up on pending translations with Gemini', async () => {
    await setSetting('geminiKey', 'AIza-test')
    await db.contexts.add({ termId: 't', surface: 'bank', sentence: 'the bank', createdAt: 1, deeplPending: true } as never)
    const f = vi.fn(async () => answer('{"translation": "Ufer"}'))
    expect(await retryPendingTranslations({ fetchImpl: f })).toEqual({ done: 1 })
    expect((await db.contexts.toArray())[0]).toMatchObject({ translation: 'Ufer' })
  })
})
