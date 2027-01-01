// Translation in context: a word with its sentence (or a passage with the text around it), by DeepL or
// Gemini (src/translate/geminiTranslate.ts). Where both can, the reader offers both; unasked requests go
// to the preferred one (setting `translator`), and the other steps in when its quota is used up. Both
// share the cache, the merging of equal requests and the catching up (pending.ts).
import { db } from '../db/schema'
import { features } from '../edition'
import { GeminiError } from '../enrich/gemini'
import { getSettings, type AppSettings } from '../settings/settings'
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
  /** which service failed */
  by?: Translator
  constructor(
    message: string,
    /** the password gate rejected the request: the user has to log in again */
    readonly login = false,
    /** this device has neither a usable DeepL key nor a Gemini key: nothing was sent */
    readonly noKey = false,
    /** quota used up: DeepL's for the month (the server answered `quota: true`) or Gemini's (429) */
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

type TranslatorSettings = Pick<AppSettings, 'deeplKey' | 'geminiKey' | 'translator'>

/** Who can translate on this device, the preferred one first; empty = nobody (no request at all). */
export function usableTranslators({ deeplKey, geminiKey, translator }: TranslatorSettings): Translator[] {
  const usable: Translator[] = []
  if (deeplUsable(deeplKey)) usable.push('deepl')
  if (geminiKey.trim()) usable.push('gemini')
  return translator === 'gemini' ? usable.reverse() : usable
}

const cacheKey = (text: string, context: string) => hashString(`${text}\u0000${context}`)

export type Translations = Partial<Record<Translator, string>>

const otherTranslator = (t: Translator): Translator => (t === 'deepl' ? 'gemini' : 'deepl')

/** The translations fetched (and paid for) before and which one was shown last; never sends a request. */
export async function cachedTranslations(
  text: string,
  context: string,
): Promise<{ texts: Translations; shown: Translator } | null> {
  const hit = await db.translationCache.get(cacheKey(text, context))
  if (!hit) return null
  const shown = hit.source ?? 'deepl'
  return { texts: { [shown]: hit.translation, ...(hit.other ? { [otherTranslator(shown)]: hit.other } : {}) }, shown }
}

/** Keeps a translation as the one shown last, next to the other service's. */
async function rememberTranslation(text: string, context: string, source: Translator, translation: string): Promise<void> {
  await db.transaction('rw', db.translationCache, async () => {
    const other = (await cachedTranslations(text, context))?.texts[otherTranslator(source)]
    await db.translationCache.put({
      key: cacheKey(text, context),
      translation,
      createdAt: Date.now(),
      source,
      ...(other ? { other } : {}),
    })
  })
}

/**
 * Translates `text` (a word or phrase) as it is meant in the sentence `context`. With `by` exactly that
 * service is asked (the user tapped it). Without, any earlier translation will do, else the preferred
 * service translates, and the other one when that quota is used up.
 */
export async function translateInContext(
  text: string,
  context: string,
  opts: { by?: Translator; fetchImpl?: typeof fetch } = {},
): Promise<DeeplResult> {
  const { by, fetchImpl = fetch } = opts
  const cached = await cachedTranslations(text, context)
  const source = by ?? cached?.shown
  const translation = source && cached?.texts[source]
  if (translation) {
    if (source !== cached.shown) await rememberTranslation(text, context, source, translation)
    return { translation, source, cached: true }
  }
  const settings = await getSettings()
  const usable = usableTranslators(settings)
  const first = by ?? usable[0]
  if (!first || !usable.includes(first)) throw new TranslateError(NO_KEY_MESSAGE, false, true)
  try {
    return await request(first, text, context, settings, fetchImpl)
  } catch (e) {
    const next = by ? undefined : usable[1]
    if (!next || !(e instanceof TranslateError && e.quota)) throw e
    return request(next, text, context, settings, fetchImpl)
  }
}

const inFlight = new Map<string, Promise<DeeplResult>>()

/** Asks one service and caches its answer; equal requests at the same time share one. */
function request(
  by: Translator,
  text: string,
  context: string,
  settings: AppSettings,
  fetchImpl: typeof fetch,
): Promise<DeeplResult> {
  const key = `${by}|${cacheKey(text, context)}`
  const pending = inFlight.get(key)
  if (pending) return pending
  const fresh = (async () => {
    try {
      const result = await (by === 'deepl' ? translateWithDeepl : requestGemini)(text, context, settings, fetchImpl)
      await rememberTranslation(text, context, by, result.translation)
      return result
    } catch (e) {
      if (e instanceof TranslateError) e.by = by
      throw e
    }
  })().finally(() => inFlight.delete(key))
  inFlight.set(key, fresh)
  return fresh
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
    if (!(e instanceof GeminiError)) throw new TranslateError('Gemini-Übersetzung fehlgeschlagen')
    throw new TranslateError(e.message, false, false, e.status === 429)
  }
}

/** One DeepL request through the app's server, past the cache (also "DeepL testen"). */
export async function translateWithDeepl(
  text: string,
  context: string,
  { appToken, deeplKey }: { appToken: string; deeplKey: string },
  fetchImpl: typeof fetch = fetch,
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
