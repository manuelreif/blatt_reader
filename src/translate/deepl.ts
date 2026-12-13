// Translation in context: a word with its sentence (or a passage with the text around it). DeepL first,
// Gemini (src/translate/geminiTranslate.ts) when this device has no usable DeepL key or DeepL's monthly
// quota is used up. Both share the cache, the merging of equal requests and the catching up (pending.ts).
import { db } from '../db/schema'
import { features } from '../edition'
import { GeminiError } from '../enrich/gemini'
import { getSettings } from '../settings/settings'
import { hashString } from '../util/hash'
import { translateWithGemini } from './geminiTranslate'

export type Translator = 'deepl' | 'gemini'

export const TRANSLATOR_NAME: Record<Translator, string> = { deepl: 'DeepL', gemini: 'Gemini' }

export interface DeeplResult {
  translation: string
  /** who translated it (from the cache too: rows from before Gemini are DeepL's) */
  source: Translator
  billedCharacters?: number
  cached?: boolean
  /** which key DeepL billed (only for fresh DeepL requests) */
  keySource?: 'own' | 'server'
}

export class TranslateError extends Error {
  constructor(
    message: string,
    /** the password gate rejected the request: the user has to log in again */
    readonly login = false,
    /** this device has neither a usable DeepL key nor a Gemini key: nothing was sent */
    readonly noKey = false,
    /** DeepL's monthly quota is used up (the server answered `quota: true`) */
    readonly quota = false,
  ) {
    super(message)
  }
}

export const NO_KEY_MESSAGE =
  'Für Übersetzungen im Satz brauchst du einen eigenen kostenlosen DeepL- oder Gemini-Key (Einstellungen).'

/**
 * Whether a DeepL request can work at all: the private edition's server has its own key, the public
 * one never lends one (DEEPL_REQUIRE_OWN_KEY), so there a device needs its own. Asking first saves a
 * Function request (Cloudflare free plan) that could only end in 403.
 */
export const deeplUsable = (deeplKey: string): boolean => features.serverDeeplKey || deeplKey.trim() !== ''

/** Who translates on this device: DeepL when it can, else Gemini with a key, else nobody (no request at all). */
export function pickTranslator(keys: { deeplKey: string; geminiKey: string }): Translator | null {
  if (deeplUsable(keys.deeplKey)) return 'deepl'
  if (keys.geminiKey.trim()) return 'gemini'
  return null
}

const inFlight = new Map<string, Promise<DeeplResult>>()

const cacheKey = (text: string, context: string) => hashString(`${text}\u0000${context}`)

/** A translation fetched (and paid for) before; never sends a request. */
export async function cachedTranslation(
  text: string,
  context: string,
): Promise<{ translation: string; source: Translator } | null> {
  const hit = await db.translationCache.get(cacheKey(text, context))
  return hit ? { translation: hit.translation, source: hit.source ?? 'deepl' } : null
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
    if (hit) return { translation: hit.translation, source: hit.source ?? 'deepl', cached: true }
  }
  const pending = inFlight.get(key)
  if (pending) return pending
  const request = requestTranslation(key, text, context, fetchImpl).finally(() => inFlight.delete(key))
  inFlight.set(key, request)
  return request
}

async function requestTranslation(key: string, text: string, context: string, fetchImpl: typeof fetch): Promise<DeeplResult> {
  const settings = await getSettings()
  const translator = pickTranslator(settings)
  if (!translator) throw new TranslateError(NO_KEY_MESSAGE, false, true)
  let result: DeeplResult
  if (translator === 'deepl') {
    try {
      result = await requestDeepl(text, context, settings, fetchImpl)
    } catch (e) {
      // the month's DeepL quota is gone: Gemini steps in where there is a key
      if (!(e instanceof TranslateError && e.quota && settings.geminiKey.trim())) throw e
      result = await requestGemini(text, context, settings, fetchImpl)
    }
  } else result = await requestGemini(text, context, settings, fetchImpl)
  await db.translationCache.put({ key, translation: result.translation, createdAt: Date.now(), source: result.source })
  return result
}

async function requestGemini(
  text: string,
  context: string,
  { geminiKey, geminiModel }: { geminiKey: string; geminiModel: string },
  fetchImpl: typeof fetch,
): Promise<DeeplResult> {
  try {
    const translation = await translateWithGemini(text, context, { key: geminiKey, model: geminiModel, fetchImpl })
    return { translation, source: 'gemini' }
  } catch (e) {
    throw new TranslateError(e instanceof GeminiError ? e.message : 'Gemini-Übersetzung fehlgeschlagen')
  }
}

async function requestDeepl(
  text: string,
  context: string,
  { appToken, deeplKey }: { appToken: string; deeplKey: string },
  fetchImpl: typeof fetch,
): Promise<DeeplResult> {
  const ownKey = deeplKey.trim()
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
    quota?: boolean
  }
  if (!res.ok || !data.translation)
    throw new TranslateError(
      data.error ?? `Übersetzung fehlgeschlagen (${res.status})`,
      res.status === 401 && !!data.login,
      false,
      data.quota === true,
    )
  return {
    translation: data.translation,
    source: 'deepl',
    billedCharacters: data.billedCharacters,
    ...(data.keySource ? { keySource: data.keySource } : {}),
  }
}
