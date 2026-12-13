// Translation in context with Gemini: the second source next to DeepL, for devices without a usable
// DeepL key or with DeepL's monthly quota used up. Same idea as DeepL's `context`: the word is
// translated as it is meant in its sentence ("bank" by the river → "Ufer"). Gemini is called straight
// from the browser with this device's key (src/enrich/gemini.ts); on the free tier nothing can cost money.
//
// Google Cloud Translation was considered instead and dropped (13.12.2026): it needs a billing account,
// has no context parameter and would bill every sentence in full (docs/architektur.md, "Übersetzung im Kontext").
import { askGemini, GeminiError } from '../enrich/gemini'

/** A selection this long is a passage (same limits as `wordAt`/`passageFromSelection` in src/reader/selection.ts). */
export const isPassage = (text: string): boolean => text.trim().split(/\s+/).length > 6 || text.trim().length > 80

const ANSWER = 'Answer only with JSON: {"translation": "..."}'

/** The prompt for one word/phrase (with its sentence) or one passage (with the text around it). */
export function geminiTranslationPrompt(text: string, context: string): string {
  const q = (s: string) => JSON.stringify(s)
  if (isPassage(text))
    return [
      'You help a German speaker read an English book. Translate this English passage into natural German.',
      `Passage: ${q(text)}`,
      ...(context ? [`Text around it, only to understand the passage (do not translate it): ${q(context)}`] : []),
      `Translate the whole passage and nothing else. ${ANSWER}`,
    ].join('\n\n')
  return [
    `You help a German speaker read an English book. Translate the English word or phrase ${q(text)} into German, with the meaning it has in this sentence:`,
    q(context || text),
    `Translate only ${q(text)}, not the sentence. Keep its grammatical form where German allows it (a past tense stays past tense, a plural stays plural). No article, no explanation, no alternatives. ${ANSWER}`,
  ].join('\n\n')
}

/** The translation from Gemini's answer: JSON as asked, tolerating a code fence or a bare answer. */
export function parseGeminiTranslation(answer: string): string {
  const raw = answer
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim()
  if (raw.startsWith('{') || raw.startsWith('[')) {
    try {
      const data = JSON.parse(raw) as unknown
      const t = (data as { translation?: unknown } | null)?.translation
      if (typeof t === 'string' && t.trim()) return t.trim()
    } catch {
      // not JSON after all
    }
    return ''
  }
  return raw.replace(/^["„“]+|["“”]+$/g, '').trim()
}

export interface GeminiTranslateOptions {
  key: string
  model?: string
  fetchImpl?: typeof fetch
}

/** Translates like DeepL would with `context`; errors come as GeminiError with a German message. */
export async function translateWithGemini(text: string, context: string, opts: GeminiTranslateOptions): Promise<string> {
  let answer: string
  try {
    answer = await askGemini(geminiTranslationPrompt(text, context), { ...opts, json: true })
  } catch (e) {
    // the quota message of askGemini points to enriching by copy-paste, which does not help here
    if (e instanceof GeminiError && e.status === 429)
      throw new GeminiError('Kontingent von Gemini erreicht (pro Minute oder pro Tag), später erneut versuchen', 429)
    throw e
  }
  const translation = parseGeminiTranslation(answer)
  if (!translation) throw new GeminiError('Gemini hat keine brauchbare Übersetzung geliefert')
  return translation
}
