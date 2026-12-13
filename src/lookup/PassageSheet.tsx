import { useEffect, useRef, useState } from 'react'
import { getSettings } from '../settings/settings'
import { href } from '../router'
import {
  cachedTranslation,
  pickTranslator,
  translateInContext,
  TRANSLATOR_NAME,
  type TranslateError,
  type Translator,
} from '../translate/deepl'
import { canSpeak, speak } from '../util/speech'

/** the limit of /api/translate (server/translate.ts, MAX_TEXT); Gemini keeps it too */
const MAX_TEXT = 1500

type State =
  | { state: 'checking' }
  /** `by`: who would translate (DeepL, or Gemini without a usable DeepL key) */
  | { state: 'idle'; by: Translator }
  | { state: 'loading'; by: Translator }
  | { state: 'ok'; text: string; source: Translator; cached?: boolean }
  | { state: 'error'; message: string; by: Translator; login?: boolean }
  /** neither a usable DeepL key nor a Gemini key on this device */
  | { state: 'nokey' }

/**
 * Translate mode, a selection too long to look up (a sentence or more): DeepL (or Gemini)
 * translates it as a whole. Nothing goes into the vocabulary; "Markieren" keeps the translation as
 * the note of a mark.
 */
export function PassageSheet({
  text,
  context,
  onMark,
  onClose,
}: {
  text: string
  /** text around the passage, sent as context (DeepL does not bill it) */
  context: string
  onMark: (note?: string) => void
  onClose: () => void
}) {
  const [deepl, setDeepl] = useState<State>({ state: 'checking' })
  const [copied, setCopied] = useState(false)
  const generation = useRef(0)
  const tooLong = text.length > MAX_TEXT

  function request(by: Translator) {
    const gen = generation.current
    setDeepl({ state: 'loading', by })
    translateInContext(text, context)
      .then(
        r =>
          gen === generation.current &&
          setDeepl({ state: 'ok', text: r.translation, source: r.source, cached: r.cached }),
      )
      .catch(
        (e: TranslateError) =>
          gen === generation.current &&
          setDeepl(e.noKey ? { state: 'nokey' } : { state: 'error', message: e.message, by, login: e.login }),
      )
  }

  useEffect(() => {
    const gen = ++generation.current
    setDeepl({ state: 'checking' })
    setCopied(false)
    void (async () => {
      const [cached, stored] = await Promise.all([cachedTranslation(text, context).catch(() => null), getSettings()])
      if (gen !== generation.current) return
      const by = pickTranslator(stored)
      if (cached !== null) setDeepl({ state: 'ok', text: cached.translation, source: cached.source, cached: true })
      else if (!by) setDeepl({ state: 'nokey' })
      else if (stored.deeplMode === 'always' && !tooLong) request(by)
      else setDeepl({ state: 'idle', by })
    })()
    return () => {
      generation.current++
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, context])

  const translation = deepl.state === 'ok' ? deepl.text : ''

  return (
    <aside className="sheet passage-sheet" role="dialog" aria-label="Satz übersetzen" data-testid="passage-sheet">
      <div className="sheet-head">
        <span className="mark-quote">
          „{text.length > 160 ? `${text.slice(0, 160)} …` : text}“
          {canSpeak() && (
            <button className="icon" title="Vorlesen" onClick={() => speak(text)}>
              🔊
            </button>
          )}
        </span>
        <button className="icon" title="Schließen (Esc)" onClick={onClose}>
          ✕
        </button>
      </div>

      <div className="sheet-body">
        {tooLong && deepl.state !== 'ok' ? (
          <p className="warn">
            Auswahl zu lang zum Übersetzen ({text.length} Zeichen, höchstens {MAX_TEXT}). Bitte weniger markieren.
          </p>
        ) : deepl.state === 'ok' ? (
          <>
            <span className="label">
              Übersetzung ({TRANSLATOR_NAME[deepl.source]}
              {deepl.cached ? ', aus dem Cache' : ''})
            </span>
            <p className="passage-translation" data-testid="passage-translation">
              {deepl.text}
            </p>
          </>
        ) : deepl.state === 'loading' ? (
          <p className="muted">{TRANSLATOR_NAME[deepl.by]} übersetzt …</p>
        ) : deepl.state === 'checking' ? null : deepl.state === 'nokey' ? (
          <p className="muted" data-testid="passage-nokey">
            Ganze Sätze übersetzt DeepL (oder Gemini) mit deinem eigenen kostenlosen Key.{' '}
            <a href={href({ name: 'settings', section: 'deepl' })}>DeepL-Key eintragen</a>
          </p>
        ) : (
          <>
            <button className="primary passage-deepl" onClick={() => request(deepl.by)} data-testid="passage-deepl">
              {deepl.state === 'error' ? '↻ Nochmal mit' : '+ Mit'} {TRANSLATOR_NAME[deepl.by]} übersetzen
            </button>
            {deepl.state === 'error' ? (
              <p className="warn">
                {deepl.message}
                {deepl.login && (
                  <>
                    {' '}
                    · <a href="/login">Anmelden</a>
                  </>
                )}
              </p>
            ) : (
              <p className="muted">
                {deepl.by === 'deepl'
                  ? 'Der ganze Text wird an DeepL geschickt und zählt voll zum Kontingent.'
                  : 'Der ganze Text wird an Gemini geschickt (eine Anfrage aus dem Gratis-Kontingent).'}
              </p>
            )}
          </>
        )}
      </div>

      <div className="sheet-actions">
        <button onClick={() => onMark(translation || undefined)} data-testid="passage-mark">
          {translation ? 'Markieren mit Übersetzung als Notiz' : 'Markieren'}
        </button>
        {translation && navigator.clipboard && (
          <button
            onClick={() =>
              void navigator.clipboard
                .writeText(translation)
                .then(() => setCopied(true))
                .catch(() => setCopied(false))
            }
          >
            {copied ? '✓ Kopiert' : 'Kopieren'}
          </button>
        )}
      </div>
    </aside>
  )
}
