import { TRANSLATOR_NAME, type Translator } from '../translate/deepl'
import type { ContextTranslation } from './useContextTranslation'

/**
 * DeepL and Gemini side by side, where this device has both: the first tap fetches that service's
 * translation ("+"), later taps switch between the two.
 */
export function TranslatorSwitch({
  translation: t,
  active = t.shown,
  onChoose = by => void t.choose(by),
}: {
  translation: ContextTranslation
  /** whose translation is in use; null e.g. after the user typed their own */
  active?: Translator | null
  onChoose?: (by: Translator) => void
}) {
  return (
    <div className="translator-switch" role="group" aria-label="Im Satz übersetzen mit">
      {t.services.map(by => {
        const sign = t.loading === by ? '…' : t.error?.by === by ? '↻' : t.texts[by] ? '' : '+'
        return (
          <button
            key={by}
            type="button"
            className="chip"
            aria-pressed={active === by}
            disabled={t.loading !== null}
            onClick={() => onChoose(by)}
            title={t.texts[by] ? `Übersetzung von ${TRANSLATOR_NAME[by]} nehmen` : `Im Satzkontext mit ${TRANSLATOR_NAME[by]} übersetzen`}
            data-testid={`translate-${by}`}
          >
            {sign} {TRANSLATOR_NAME[by]}
          </button>
        )
      })}
    </div>
  )
}
