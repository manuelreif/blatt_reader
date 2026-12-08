import { db } from '../db/schema'
import { features } from '../edition'
import { getSettings } from '../settings/settings'
import { hashString } from '../util/hash'

export interface DeeplResult {
  translation: string
  billedCharacters?: number
  cached?: boolean
  /** which key DeepL billed (only for fresh requests) */
  keySource?: 'own' | 'server'
}

export class TranslateError extends Error {
  constructor(
    message: string,
    /** the password gate rejected the request: the user has to log in again */
    readonly login = false,
    /** this device has no DeepL key and the server has none to lend (public edition): nothing was sent */
    readonly noKey = false,
  ) {
    super(message)
  }
}

export const NO_KEY_MESSAGE = 'Für DeepL brauchst du einen eigenen kostenlosen Key (Einstellungen → Übersetzung).'

/**
 * Whether a DeepL request can work at all: the private edition's server has its own key, the public
 * one never lends one (DEEPL_REQUIRE_OWN_KEY), so there a device needs its own. Asking first saves a
 * Function request (Cloudflare free plan) that could only end in 403.
 */
export const deeplUsable = (deeplKey: string): boolean => features.serverDeeplKey || deeplKey.trim() !== ''

const inFlight = new Map<string, Promise<DeeplResult>>()

const cacheKey = (text: string, context: string) => hashString(`${text}\u0000${context}`)

/** A translation fetched (and paid for) before; never sends a request. */
export async function cachedTranslation(text: string, context: string): Promise<string | null> {
  return (await db.translationCache.get(cacheKey(text, context)))?.translation ?? null
}

/** Translates `text` (a word or phrase) with the sentence as DeepL `context`. */
export async function translateInContext(
  text: string,
  context: string,
  opts: { fetchImpl?: typeof fetch; useCache?: boolean } = {},
): Promise<DeeplResult> {
  const { fetchImpl = fetch, useCache = true } = opts
  const key = cacheKey(text, context)
  if (useCache) {
    const hit = await db.translationCache.get(key)
    if (hit) return { translation: hit.translation, cached: true }
  }
  const pending = inFlight.get(key)
  if (pending) return pending
  const request = requestTranslation(key, text, context, fetchImpl).finally(() => inFlight.delete(key))
  inFlight.set(key, request)
  return request
}

async function requestTranslation(key: string, text: string, context: string, fetchImpl: typeof fetch): Promise<DeeplResult> {
  const { appToken, deeplKey } = await getSettings()
  const ownKey = deeplKey.trim()
  if (!deeplUsable(ownKey)) throw new TranslateError(NO_KEY_MESSAGE, false, true)
  let res: Response
  try {
    res = await fetchImpl('/api/translate', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        ...(appToken ? { 'x-app-token': appToken } : {}),
        ...(ownKey ? { 'x-deepl-key': ownKey } : {}),
      },
      body: JSON.stringify({ text, context, sourceLang: 'EN', targetLang: 'DE' }),
    })
  } catch {
    throw new TranslateError('Keine Verbindung zum Übersetzungsdienst (offline?)')
  }
  const data = (await res.json().catch(() => ({}))) as {
    translation?: string
    error?: string
    billedCharacters?: number
    login?: string
    keySource?: 'own' | 'server'
  }
  if (!res.ok || !data.translation)
    throw new TranslateError(data.error ?? `Übersetzung fehlgeschlagen (${res.status})`, res.status === 401 && !!data.login)
  await db.translationCache.put({ key, translation: data.translation, createdAt: Date.now() })
  return {
    translation: data.translation,
    billedCharacters: data.billedCharacters,
    ...(data.keySource ? { keySource: data.keySource } : {}),
  }
}
