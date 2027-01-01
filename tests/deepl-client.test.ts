import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../src/db/schema'
import { setSetting } from '../src/settings/settings'
import { cachedTranslations, translateInContext, usableTranslators } from '../src/translate/deepl'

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
})

describe('cachedTranslations', () => {
  it('only reads the cache of earlier translations', async () => {
    expect(await cachedTranslations('bank', 'the bank of the river')).toBeNull()
    const f = vi.fn(async () => Response.json({ translation: 'Ufer' }))
    await translateInContext('bank', 'the bank of the river', { fetchImpl: f })
    expect(await cachedTranslations('bank', 'the bank of the river')).toEqual({ texts: { deepl: 'Ufer' }, shown: 'deepl' })
    expect(await cachedTranslations('bank', 'a bank account')).toBeNull()
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('counts a row without source (from before Gemini) as DeepL', async () => {
    const { hashString } = await import('../src/util/hash')
    await db.translationCache.put({ key: hashString('bank\u0000ctx'), translation: 'Bank', createdAt: 1 })
    expect(await cachedTranslations('bank', 'ctx')).toEqual({ texts: { deepl: 'Bank' }, shown: 'deepl' })
  })
})

describe('DeepL and Gemini side by side (private edition: the server lends its DeepL key)', () => {
  const SENTENCE = 'the bank of the river'
  const deeplOk = () => Response.json({ translation: 'Ufer' })
  const geminiOk = () => geminiAnswer('{"translation": "Flussufer"}')
  const deeplEmpty = () => Response.json({ error: 'DeepL-Key des Servers: Kontingent aufgebraucht', quota: true }, { status: 502 })
  const geminiEmpty = () => Response.json({}, { status: 429 })
  /** answers for both services, and who was asked */
  function services(deepl: () => Response, gemini: () => Response) {
    const asked: string[] = []
    const fetchImpl = (async (url: string | URL | Request) => {
      const isGemini = String(url).startsWith(GEMINI)
      asked.push(isGemini ? 'gemini' : 'deepl')
      return isGemini ? gemini() : deepl()
    }) as typeof fetch
    return { asked, fetchImpl }
  }

  beforeEach(() => setSetting('geminiKey', 'AIza-test'))

  it('offers Gemini only with a key', () => {
    expect(usableTranslators({ deeplKey: '', geminiKey: '', translator: 'gemini' })).toEqual(['deepl'])
    expect(usableTranslators({ deeplKey: '', geminiKey: 'AIza', translator: 'deepl' })).toEqual(['deepl', 'gemini'])
  })

  it('asks the tapped service, keeps both translations, and switches back without a request', async () => {
    const { asked, fetchImpl } = services(deeplOk, geminiOk)
    const ask = (by?: 'deepl' | 'gemini') => translateInContext('bank', SENTENCE, { by, fetchImpl })
    expect(await ask('gemini')).toEqual({ translation: 'Flussufer', source: 'gemini' })
    expect(await ask('deepl')).toEqual({ translation: 'Ufer', source: 'deepl' })
    expect(await cachedTranslations('bank', SENTENCE)).toEqual({ texts: { deepl: 'Ufer', gemini: 'Flussufer' }, shown: 'deepl' })
    expect(await ask('gemini')).toEqual({ translation: 'Flussufer', source: 'gemini', cached: true })
    // the one chosen last shows next time, the other one is still there
    expect(await cachedTranslations('bank', SENTENCE)).toEqual({ texts: { deepl: 'Ufer', gemini: 'Flussufer' }, shown: 'gemini' })
    expect(await ask()).toEqual({ translation: 'Flussufer', source: 'gemini', cached: true })
    expect(asked).toEqual(['gemini', 'deepl'])
  })

  it('shares one request between equal ones at the same time', async () => {
    const { asked, fetchImpl } = services(deeplOk, geminiOk)
    const both = [translateInContext('bank', SENTENCE, { fetchImpl }), translateInContext('bank', SENTENCE, { by: 'deepl', fetchImpl })]
    expect((await Promise.all(both)).map(r => r.translation)).toEqual(['Ufer', 'Ufer'])
    expect(asked).toEqual(['deepl'])
  })

  it('without a tap the preferred service translates, and the other one when that quota is used up', async () => {
    const empty = services(deeplEmpty, geminiOk)
    expect(await translateInContext('bank', 'a', { fetchImpl: empty.fetchImpl })).toEqual({ translation: 'Flussufer', source: 'gemini' })
    expect(empty.asked).toEqual(['deepl', 'gemini'])
    await setSetting('translator', 'gemini')
    const fine = services(deeplOk, geminiOk)
    expect(await translateInContext('bank', 'b', { fetchImpl: fine.fetchImpl })).toMatchObject({ source: 'gemini' })
    expect(fine.asked).toEqual(['gemini'])
    const geminiOut = services(deeplOk, geminiEmpty)
    expect(await translateInContext('bank', 'c', { fetchImpl: geminiOut.fetchImpl })).toMatchObject({ source: 'deepl' })
    expect(geminiOut.asked).toEqual(['gemini', 'deepl'])
  })

  it('a tapped service reports its own used-up quota instead of handing over', async () => {
    const { asked, fetchImpl } = services(deeplEmpty, geminiEmpty)
    await expect(translateInContext('bank', 'a', { by: 'deepl', fetchImpl })).rejects.toMatchObject({
      message: 'DeepL-Key des Servers: Kontingent aufgebraucht',
      by: 'deepl',
    })
    await expect(translateInContext('bank', 'a', { by: 'gemini', fetchImpl })).rejects.toMatchObject({ by: 'gemini' })
    expect(asked).toEqual(['deepl', 'gemini'])
  })

  it('keeps the DeepL error without a Gemini key, and for errors other than the quota', async () => {
    const invalid = services(() => Response.json({ error: 'DeepL-Key ungültig' }, { status: 502 }), geminiOk)
    await expect(translateInContext('bank', 'a', { fetchImpl: invalid.fetchImpl })).rejects.toThrow('DeepL-Key ungültig')
    expect(invalid.asked).toEqual(['deepl'])
    await setSetting('geminiKey', '')
    const empty = services(deeplEmpty, geminiOk)
    await expect(translateInContext('bank', 'b', { fetchImpl: empty.fetchImpl })).rejects.toThrow('Kontingent aufgebraucht')
    expect(empty.asked).toEqual(['deepl'])
  })
})
