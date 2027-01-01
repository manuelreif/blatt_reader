// The translation in context for both popups (LookupSheet for words, PassageSheet for sentences): what the
// cache holds, who can be asked, and one request at a time. Where DeepL and Gemini are both there, each keeps
// its own translation, and switching between them costs nothing.
import { useEffect, useRef, useState } from 'react'
import { getSettings, type DeeplMode } from '../settings/settings'
import {
  cachedTranslations,
  translateInContext,
  usableTranslators,
  type TranslateError,
  type Translations,
  type Translator,
} from '../translate/deepl'
import { retryPendingTranslations } from '../translate/pending'

interface State {
  /** looking into the translation cache and the settings */
  checking: boolean
  /** who is offered, the preferred one first: with a usable key, or with an earlier translation */
  services: Translator[]
  texts: Translations
  shown: Translator | null
  /** the shown translation came from the cache */
  cached: boolean
  loading: Translator | null
  error: { by: Translator; message: string; login: boolean } | null
  /** neither a usable DeepL key nor a Gemini key on this device: link to the settings */
  noKey: boolean
}

const START: State = {
  checking: true,
  services: [],
  texts: {},
  shown: null,
  cached: false,
  loading: null,
  error: null,
  noKey: false,
}

export interface ContextTranslation extends State {
  /** the shown translation, '' without one */
  text: string
  /** shows this service's translation, fetching it if needed; false if that failed (or came too late) */
  choose: (by: Translator) => Promise<boolean>
}

/** `auto`: whether to ask without a tap when nothing is cached (the setting `deeplMode`) */
export function useContextTranslation(
  text: string,
  context: string,
  auto: (mode: DeeplMode) => boolean | Promise<boolean>,
): ContextTranslation {
  const [state, setState] = useState(START)
  /** the current text; answers for an earlier one are dropped */
  const generation = useRef(0)

  /** `by`: the service the user tapped; without, the preferred one (`first`), and the other when its quota is gone */
  async function ask(first: Translator, by?: Translator): Promise<boolean> {
    const gen = generation.current
    setState(s => ({ ...s, loading: first, error: null }))
    try {
      const r = await translateInContext(text, context, { by })
      // translating works again: catch up on words saved while it did not
      if (!r.cached) void retryPendingTranslations()
      if (gen !== generation.current) return false
      setState(s => ({
        ...s,
        texts: { ...s.texts, [r.source]: r.translation },
        shown: r.source,
        cached: !!r.cached,
        loading: null,
      }))
      return true
    } catch (e) {
      if (gen !== generation.current) return false
      const { message, login = false, noKey, by: failed = first } = e as TranslateError
      setState(s => ({ ...s, loading: null, ...(noKey && !s.shown ? { noKey } : { error: { by: failed, message, login } }) }))
      return false
    }
  }

  async function choose(by: Translator): Promise<boolean> {
    if (!state.texts[by]) return ask(by, by)
    setState(s => ({ ...s, shown: by, error: null }))
    // from the cache: only keeps it as the one to show next time
    void translateInContext(text, context, { by }).catch(() => undefined)
    return true
  }

  useEffect(() => {
    const gen = ++generation.current
    const current = () => gen === generation.current
    setState(START)
    // a translation paid for before shows at once; otherwise a service is only asked as the setting says
    // (read here, useSettings() may still hold the defaults right after mounting)
    void (async () => {
      const [cached, settings] = await Promise.all([cachedTranslations(text, context).catch(() => null), getSettings()])
      if (!current()) return
      const usable = usableTranslators(settings)
      const earlier = (['deepl', 'gemini'] as const).filter(t => cached?.texts[t] && !usable.includes(t))
      const found: State = { ...START, checking: false, services: [...usable, ...earlier] }
      if (cached) return setState({ ...found, texts: cached.texts, shown: cached.shown, cached: true })
      if (!usable.length) return setState({ ...found, noKey: true })
      const now = await auto(settings.deeplMode)
      if (!current()) return
      setState(found)
      if (now) void ask(usable[0])
    })()
    return () => {
      generation.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, context])

  return { ...state, text: (state.shown && state.texts[state.shown]) || '', choose }
}
