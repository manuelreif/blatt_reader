import { useEffect, useState } from 'react'
import { href } from '../router'
import { TRANSLATOR_NAME } from '../translate/deepl'
import { canSpeak, speak } from '../util/speech'
import { TranslatorSwitch } from './TranslatorSwitch'
import { useContextTranslation, type ContextTranslation } from './useContextTranslation'

/** the limit of /api/translate (server/translate.ts, MAX_TEXT); Gemini keeps it too */
const MAX_TEXT = 1500

/**
 * Translate mode, a selection too long to look up (a sentence or more): DeepL or Gemini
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
  const [copied, setCopied] = useState(false)
  const tooLong = text.length > MAX_TEXT
  const t = useContextTranslation(text, context, mode => mode === 'always' && !tooLong)
  const translation = t.text

  // also after switching: "✓ Kopiert" belongs to the text that was copied
  useEffect(() => setCopied(false), [translation])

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
        {tooLong && !translation ? (
          <p className="warn">
            Auswahl zu lang zum Übersetzen ({text.length} Zeichen, höchstens {MAX_TEXT}). Bitte weniger markieren.
          </p>
        ) : t.noKey ? (
          <p className="muted" data-testid="passage-nokey">
            Ganze Sätze übersetzt DeepL (oder Gemini) mit deinem eigenen kostenlosen Key.{' '}
            <a href={href({ name: 'settings', section: 'deepl' })}>DeepL-Key eintragen</a>
          </p>
        ) : (
          <PassageTranslation t={t} />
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

function PassageTranslation({ t }: { t: ContextTranslation }) {
  const both = t.services.length > 1
  const only = t.services[0]
  return (
    <>
      {both ? (
        <div className="translation-head">
          <span className="label">Übersetzung</span>
          <TranslatorSwitch translation={t} />
        </div>
      ) : (
        t.shown && (
          <span className="label">
            Übersetzung ({TRANSLATOR_NAME[t.shown]}
            {t.cached ? ', aus dem Cache' : ''})
          </span>
        )
      )}
      {t.text && (
        <p className="passage-translation" data-testid="passage-translation">
          {t.text}
        </p>
      )}
      {t.loading && <p className="muted">{TRANSLATOR_NAME[t.loading]} übersetzt …</p>}
      {!both && only && !t.shown && !t.loading && (
        <button className="primary passage-deepl" onClick={() => void t.choose(only)} data-testid="passage-deepl">
          {t.error ? '↻ Nochmal mit' : '+ Mit'} {TRANSLATOR_NAME[only]} übersetzen
        </button>
      )}
      {t.error ? (
        <p className="warn">
          {t.error.message}
          {t.error.login && (
            <>
              {' '}
              · <a href="/login">Anmelden</a>
            </>
          )}
        </p>
      ) : (
        only &&
        !t.shown &&
        !t.loading && (
          <p className="muted">
            {both
              ? 'Der ganze Text geht an den Dienst, den du antippst: Bei DeepL zählt er voll zum Kontingent, bei Gemini ist es eine Anfrage.'
              : only === 'deepl'
                ? 'Der ganze Text wird an DeepL geschickt und zählt voll zum Kontingent.'
                : 'Der ganze Text wird an Gemini geschickt (eine Anfrage aus dem Gratis-Kontingent).'}
          </p>
        )
      )}
    </>
  )
}
