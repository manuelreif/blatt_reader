import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// the public edition (src/edition.ts): the server never lends its DeepL key
vi.mock('../src/edition', async importOriginal => {
  const real = await importOriginal<typeof import('../src/edition')>()
  return { ...real, EDITION: 'public', features: real.featuresFor('public') }
})

const { db } = await import('../src/db/schema')
const { setSetting } = await import('../src/settings/settings')
const { deeplUsable, translateInContext, TranslateError } = await import('../src/translate/deepl')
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
    expect((error as Error).message).toContain('eigenen kostenlosen Key')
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
    expect(r.failed).toContain('eigenen kostenlosen Key')
  })
})
