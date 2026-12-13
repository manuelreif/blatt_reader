import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/schema'
import { setSetting } from '../src/settings/settings'
import { cachedTranslation, pickTranslator, TranslateError, translateInContext } from '../src/translate/deepl'

const GEMINI = 'https://generativelanguage.googleapis.com/'
const geminiAnswer = (text: string) => Response.json({ candidates: [{ content: { parts: [{ text }] } }] })

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()))
})

describe('translateInContext', () => {
  it('posts to /api/translate with the app token and caches the result', async () => {
    await setSetting('appToken', 'tok')
    const f = vi.fn(async () => Response.json({ translation: 'Ufer', billedCharacters: 4 }))
    const r1 = await translateInContext('bank', 'the bank of the river', { fetchImpl: f })
    const r2 = await translateInContext('bank', 'the bank of the river', { fetchImpl: f })
    expect(r1).toEqual({ translation: 'Ufer', source: 'deepl', billedCharacters: 4 })
    expect(r2).toEqual({ translation: 'Ufer', source: 'deepl', cached: true })
    expect(f).toHaveBeenCalledTimes(1)
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>)['x-app-token']).toBe('tok')
  })

  it("sends this device's own DeepL key, and none when it is empty", async () => {
    const f = vi.fn(async () => Response.json({ translation: 'Ufer', keySource: 'own' }))
    await translateInContext('bank', 'a', { fetchImpl: f })
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers).not.toHaveProperty('x-deepl-key')
    await setSetting('deeplKey', ' 1234abcd-ef:fx ')
    const r = await translateInContext('bank', 'b', { fetchImpl: f })
    expect((f.mock.calls[1] as unknown as [string, RequestInit])[1].headers).toMatchObject({ 'x-deepl-key': '1234abcd-ef:fx' })
    expect(r.keySource).toBe('own')
  })

  it('turns server errors into readable messages', async () => {
    const f = vi.fn(async () => Response.json({ error: 'DeepL-Key ungültig' }, { status: 502 }))
    await expect(translateInContext('bank', '', { fetchImpl: f })).rejects.toThrow(new TranslateError('DeepL-Key ungültig'))
  })
})

describe('cachedTranslation', () => {
  it('only reads the cache of earlier translations', async () => {
    expect(await cachedTranslation('bank', 'the bank of the river')).toBeNull()
    const f = vi.fn(async () => Response.json({ translation: 'Ufer' }))
    await translateInContext('bank', 'the bank of the river', { fetchImpl: f })
    expect(await cachedTranslation('bank', 'the bank of the river')).toEqual({ translation: 'Ufer', source: 'deepl' })
    expect(await cachedTranslation('bank', 'a bank account')).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })
})

describe('cachedTranslation of rows from before Gemini', () => {
  it('counts a row without source as DeepL', async () => {
    const { hashString } = await import('../src/util/hash')
    await db.translationCache.put({ key: hashString('bank\u0000ctx'), translation: 'Bank', createdAt: 1 })
    expect(await cachedTranslation('bank', 'ctx')).toEqual({ translation: 'Bank', source: 'deepl' })
  })
})

describe('Gemini next to DeepL (private edition: the server lends its DeepL key)', () => {
  it('keeps DeepL whenever it is usable', () => {
    expect(pickTranslator({ deeplKey: '', geminiKey: '' })).toBe('deepl')
    expect(pickTranslator({ deeplKey: '', geminiKey: 'AIza' })).toBe('deepl')
  })

  it("switches to Gemini when DeepL's quota is used up and there is a Gemini key", async () => {
    await setSetting('geminiKey', 'AIza-test')
    const f = vi.fn(async (url: string | URL | Request) =>
      String(url).startsWith(GEMINI)
        ? geminiAnswer('{"translation": "Ufer"}')
        : Response.json({ error: 'DeepL-Key des Servers: Kontingent für diesen Monat aufgebraucht', quota: true }, { status: 502 }),
    )
    const r = await translateInContext('bank', 'the bank of the river', { fetchImpl: f as typeof fetch })
    expect(r).toEqual({ translation: 'Ufer', source: 'gemini' })
    expect(f).toHaveBeenCalledTimes(2)
    expect(await cachedTranslation('bank', 'the bank of the river')).toEqual({ translation: 'Ufer', source: 'gemini' })
    expect(await translateInContext('bank', 'the bank of the river', { fetchImpl: f as typeof fetch })).toEqual({
      translation: 'Ufer',
      source: 'gemini',
      cached: true,
    })
  })

  it('keeps the DeepL error without a Gemini key, and for errors other than the quota', async () => {
    const quota = vi.fn(async () => Response.json({ error: 'Kontingent aufgebraucht', quota: true }, { status: 502 }))
    await expect(translateInContext('bank', 'a', { fetchImpl: quota })).rejects.toThrow('Kontingent aufgebraucht')
    expect(quota).toHaveBeenCalledTimes(1)
    await setSetting('geminiKey', 'AIza-test')
    const invalid = vi.fn(async () => Response.json({ error: 'DeepL-Key ungültig' }, { status: 502 }))
    await expect(translateInContext('bank', 'b', { fetchImpl: invalid })).rejects.toThrow('DeepL-Key ungültig')
    expect(invalid).toHaveBeenCalledTimes(1)
  })
})
