import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { applyContextTranslation, saveLookup, termKey } from '../db/repo'
import { db, STATUS_IGNORED } from '../db/schema'
import { normalizeWord } from '../nlp/sentence'
import { href } from '../router'
import { useSettings } from '../settings/settings'
import { TRANSLATOR_NAME, type Translator } from '../translate/deepl'
import { Highlighted } from '../util/Highlighted'
import { canSpeak, speak } from '../util/speech'
import { lookupDictionary, plainSense, type DictResult, type LookupTarget } from './lookupService'
import { TranslatorSwitch } from './TranslatorSwitch'
import { useContextTranslation } from './useContextTranslation'

type SavedState = null | 'new' | 'context' | 'exists' | 'ignored'

const POS_DE: Record<string, string> = {
  verb: 'Verb',
  noun: 'Nomen',
  adj: 'Adjektiv',
  adv: 'Adverb',
  prep: 'Präposition',
  conj: 'Konjunktion',
  pron: 'Pronomen',
}

export function LookupSheet({
  target,
  book,
  onClose,
  onSaved,
}: {
  target: LookupTarget
  book: { id: string; title: string }
  onClose: () => void
  /** a save or ignore by button (not auto-save) worked: a short message for the reader */
  onSaved?: (message: string) => void
}) {
  const settings = useSettings()
  const [dict, setDict] = useState<DictResult | null>(null)
  const [translation, setTranslation] = useState('')
  const [edited, setEdited] = useState(false)
  const [saved, setSaved] = useState<SavedState>(null)
  const [saveError, setSaveError] = useState('')
  const autoSaved = useRef(false)
  /** counts changes of the field by hand: one made while a translation loads wins over it */
  const edits = useRef(0)
  /** what was saved for this lookup, so a translation arriving or chosen later can follow */
  const savedWith = useRef<{ termId: string; sentence: string; translation: string } | null>(null)
  const dictDone = useRef<Promise<DictResult> | null>(null)
  const termId = dict ? termKey(dict.lemma) : ''
  const existing = useLiveQuery(() => (termId ? db.terms.get(termId) : undefined), [termId])

  useEffect(() => {
    let current = true
    setDict(null)
    setSaved(null)
    setSaveError('')
    setEdited(false)
    autoSaved.current = false
    savedWith.current = null
    dictDone.current = lookupDictionary(target)
      .catch((): DictResult => ({ lemma: normalizeWord(target.surface).toLowerCase(), senses: [] }))
      .then(r => {
        if (current) setDict(r)
        return r
      })
    return () => {
      current = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target.surface, target.sentence])

  // after the effect above: `auto` waits for the dictionary lookup it starts
  const context = useContextTranslation(
    target.surface,
    target.sentence,
    async mode => mode === 'always' || (mode === 'fallback' && (await dictDone.current)?.senses.length === 0),
  )
  /** DeepL and Gemini both there: a switch instead of the one button */
  const both = context.services.length > 1

  function edit(text: string) {
    edits.current++
    setEdited(true)
    setTranslation(text)
  }

  /** a tapped service's translation goes into the field, even over what was typed there before the tap */
  async function choose(by: Translator) {
    const before = edits.current
    if ((await context.choose(by)) && edits.current === before) setEdited(false)
  }

  useEffect(() => {
    if (edited) return
    if (context.text) setTranslation(context.text)
    else if (dict?.senses[0]) setTranslation(plainSense(dict.senses[0].de))
    else setTranslation('')
  }, [context.text, dict, edited])

  const ready = dict !== null && !context.checking && !context.loading

  // a service was asked, failed, and the user kept the dictionary fallback: fetch the translation later
  const deeplPending = context.error !== null && !context.shown && !edited

  // a translation after saving (auto-save, then "+ DeepL", or switched to the other one): the saved word follows
  useEffect(() => {
    const where = savedWith.current
    if (!context.text || edited || !where || !where.sentence || where.translation === context.text) return
    where.translation = context.text
    void applyContextTranslation(where, context.text)
  }, [context.text, edited, saved])

  /** saves the word (or marks it ignored); false if that failed */
  async function save(status?: number): Promise<boolean> {
    if (!dict) return false
    setSaveError('')
    let res: Awaited<ReturnType<typeof saveLookup>>
    try {
      res = await saveLookup({
        lemma: dict.lemma,
        surface: target.surface,
        sentence: target.sentence,
        translation: translation.trim() || undefined,
        deeplPending: deeplPending && status !== STATUS_IGNORED,
        dictSenses: dict.senses,
        pos: dict.pos,
        book,
        cfi: target.cfi,
        cardTypes: settings.cardTypes,
        status,
      })
    } catch (e) {
      console.error(e)
      setSaveError(`Speichern fehlgeschlagen: ${(e as Error).message || e}`)
      return false
    }
    if (status !== STATUS_IGNORED && (res.isNew || res.contextAdded))
      savedWith.current = { termId: res.term.id, sentence: target.sentence, translation: translation.trim() }
    setSaved(status === STATUS_IGNORED ? 'ignored' : res.isNew ? 'new' : res.contextAdded ? 'context' : 'exists')
    return true
  }

  /** save or ignore by button: also tells the reader, which shows a toast */
  async function saveByButton(status?: number) {
    if (await save(status))
      onSaved?.(status === STATUS_IGNORED ? `„${target.surface}“ wird ignoriert` : `✓ „${target.surface}“ gespeichert`)
  }

  useEffect(() => {
    if (!settings.autoSave || !ready || autoSaved.current || !dict) return
    autoSaved.current = true
    void db.terms.get(termKey(dict.lemma)).then(t => {
      if (t?.status !== STATUS_IGNORED) void save()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, settings.autoSave])

  const savedLabel: Record<Exclude<SavedState, null>, string> = {
    new: 'Neu in deinen Vokabeln',
    context: 'Neuer Kontext gespeichert',
    exists: 'Schon gespeichert',
    ignored: 'Wird künftig ignoriert',
  }

  return (
    <aside className="sheet" role="dialog" aria-label="Nachschlagen" data-testid="lookup-sheet">
      <div className="sheet-head">
        <div>
          <span className="sheet-word">{target.surface}</span>
          {canSpeak() && (
            <button className="icon" title="Vorlesen" onClick={() => speak(target.surface)}>
              🔊
            </button>
          )}
          {dict && dict.lemma !== target.surface.toLowerCase() && (
            <span className="muted"> · Grundform: {dict.lemma}</span>
          )}
          {dict?.pos && <span className="muted"> · {POS_DE[dict.pos] ?? dict.pos}</span>}
        </div>
        <button className="icon" title="Schließen (Esc)" onClick={onClose}>
          ✕
        </button>
      </div>

      <div className="sheet-body">
        <div className="translation">
          <div className="translation-head">
            <label className="label" htmlFor="lookup-translation">
              Übersetzung
              {context.shown && !edited ? (
                !both && (
                  <span className="muted">
                    {' '}
                    ({TRANSLATOR_NAME[context.shown]}
                    {context.cached ? ', aus dem Cache' : ''})
                  </span>
                )
              ) : (
                !edited && translation && <span className="muted"> (Wörterbuch)</span>
              )}
            </label>
            {both && (
              <TranslatorSwitch translation={context} active={edited ? null : context.shown} onChoose={by => void choose(by)} />
            )}
            {!both && !context.shown && !context.loading &&
              context.services.map(by => (
                <button
                  key={by}
                  className="deepl-button"
                  onClick={() => void choose(by)}
                  title={`Im Satzkontext mit ${TRANSLATOR_NAME[by]} übersetzen`}
                  data-testid="deepl-request"
                >
                  {context.error ? '↻' : '+'} {TRANSLATOR_NAME[by]}
                </button>
              ))}
            {context.noKey && (
              <a
                className="button deepl-button"
                href={href({ name: 'settings', section: 'deepl' })}
                title="Für Übersetzungen im Satzkontext brauchst du einen eigenen kostenlosen DeepL- oder Gemini-Key"
                data-testid="deepl-nokey"
              >
                DeepL-Key eintragen
              </a>
            )}
            {!both && context.loading && <span className="muted">{TRANSLATOR_NAME[context.loading]} übersetzt …</span>}
          </div>
          <input
            id="lookup-translation"
            value={translation}
            data-testid="translation-input"
            onChange={e => edit(e.target.value)}
            placeholder="Übersetzung"
          />
          {context.error && (
            <span className="warn">
              {context.error.message}
              {context.error.login && (
                <>
                  {' '}
                  · <a href="/login">Anmelden</a>
                </>
              )}
            </span>
          )}
        </div>

        {existing && existing.translation && existing.translation !== translation && (
          <p className="muted">
            In deinen Vokabeln: <b>{existing.translation}</b>
          </p>
        )}

        {target.sentence && (
          <p className="context">
            <Highlighted text={target.sentence} word={target.surface} />
          </p>
        )}

        {dict === null && <p className="muted">Wörterbuch …</p>}
        {dict && dict.senses.length > 0 && (
          <div className="senses">
            <span className="label">Wörterbuch{dict.matchedKey ? ` („${dict.matchedKey}“)` : ''}</span>
            <ul>
              {dict.senses.slice(0, 8).map((s, i) => (
                <li key={i}>
                  <button
                    className="link"
                    title="Als Übersetzung übernehmen"
                    onClick={() => edit(plainSense(s.de))}
                  >
                    {s.de}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {dict && dict.senses.length === 0 &&
          (dict.unavailable ? (
            <p className="warn" data-testid="dict-unavailable">
              Dieser Teil des Wörterbuchs ist noch nicht offline gespeichert.{' '}
              <a href={href({ name: 'settings' })}>Ganzes Wörterbuch speichern</a>
            </p>
          ) : (
            <p className="muted">Kein Eintrag im Offline-Wörterbuch.</p>
          ))}
      </div>

      <div className="sheet-actions">
        {saved ? (
          <>
            <span
              className={`saved-badge${saved === 'ignored' ? ' is-ignored' : ''}`}
              role="status"
              data-testid="saved-state"
            >
              {saved === 'ignored' ? 'Ignoriert' : '✓ Gespeichert'}
            </span>
            <span className="saved-info">
              {savedLabel[saved]} · <a href={href({ name: 'vocab', termId })}>ansehen</a>
              {deeplPending && saved !== 'ignored' && saved !== 'exists' && (
                <span className="muted" data-testid="deepl-pending">
                  {' '}
                  · Übersetzung im Satz wird nachgeholt, sobald es wieder geht
                </span>
              )}
            </span>
          </>
        ) : (
          <>
            <button className="primary" disabled={!dict} onClick={() => void saveByButton()} data-testid="save-term">
              {existing && existing.status !== STATUS_IGNORED ? 'Kontext speichern' : 'Speichern'}
            </button>
            <button disabled={!dict} onClick={() => void saveByButton(STATUS_IGNORED)} title="z. B. Eigennamen">
              Ignorieren
            </button>
            {saveError && (
              <span className="warn" role="alert">
                {saveError}
              </span>
            )}
          </>
        )}
      </div>
    </aside>
  )
}
