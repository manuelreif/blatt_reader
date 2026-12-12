import { useLiveQuery } from 'dexie-react-hooks'
import { useRef, useState } from 'react'
import { db, STATUS_IGNORED, type Term } from '../db/schema'
import { setSetting, useSettings } from '../settings/settings'
import { applyEnrichment, replacesTranslation } from './apply'
import { askGemini } from './gemini'
import { ParseError, parseEnrichResponse, type ImportResult } from './importResponse'
import { buildEnrichPrompt, buildFixPrompt, ENRICH_VERSION, EXAMPLE_COUNT, toEnrichInput } from './templates'

interface Batch {
  ids: string[]
  prompt: string
  createdAt: number
  /** has words enriched with an older prompt: Claude's new answer replaces the old one, translation included */
  redo?: boolean
}

const BATCH_KEY = 'enrichBatch'

async function copyText(text: string, fallback?: HTMLTextAreaElement | null): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    if (!fallback) return false
    fallback.focus()
    fallback.select()
    return document.execCommand('copy')
  }
}

async function promptFor(terms: Term[]): Promise<string> {
  const inputs = []
  for (const t of terms) {
    const contexts = await db.contexts.where('termId').equals(t.id).sortBy('createdAt')
    inputs.push(toEnrichInput(t, contexts[contexts.length - 1]))
  }
  return buildEnrichPrompt(inputs)
}

/** Most words per batch; more would make Claude's answer too long. */
const ENRICH_MAX = 200

const isNew = (t: Term) => !t.enrichedAt && t.status !== STATUS_IGNORED
/** Enriched with an older prompt (one example sentence instead of three). */
const isOutdated = (t: Term) => !!t.enrichedAt && (t.enrichVersion ?? 1) < ENRICH_VERSION && t.status !== STATUS_IGNORED

/** New words first, then those with an outdated enrichment, oldest first, at most `size`. */
async function createBatch(size: number): Promise<Batch | null> {
  const all = await db.terms.orderBy('createdAt').toArray()
  const fresh = all.filter(isNew)
  const terms = [...fresh, ...all.filter(isOutdated)].slice(0, size)
  if (!terms.length) return null
  const batch: Batch = {
    ids: terms.map(t => t.id),
    prompt: await promptFor(terms),
    createdAt: Date.now(),
    redo: terms.length > fresh.length,
  }
  await db.settings.put({ key: BATCH_KEY, value: batch })
  return batch
}

export function EnrichView() {
  const settings = useSettings()
  const batch = useLiveQuery(async () => ((await db.settings.get(BATCH_KEY))?.value as Batch | undefined) ?? null, [])
  const pending = useLiveQuery(() => db.terms.filter(isNew).count(), [], 0)
  const outdated = useLiveQuery(() => db.terms.filter(isOutdated).count(), [], 0)
  const open = pending + outdated
  const limit = Math.min(settings.enrichMax, ENRICH_MAX)
  const [answer, setAnswer] = useState('')
  const [result, setResult] = useState<ImportResult | null>(null)
  const [parseError, setParseError] = useState('')
  // null: the batch decides (on for a redo, off for new words)
  const [overwriteChoice, setOverwrite] = useState<boolean | null>(null)
  const overwrite = overwriteChoice ?? !!batch?.redo
  const [message, setMessage] = useState('')
  const promptBox = useRef<HTMLTextAreaElement>(null)
  // current translations of the checked words, to show which ones Claude replaces
  const current = useLiveQuery(async () => {
    const terms = (result ? await db.terms.bulkGet(result.valid.map(v => v.id)) : []).filter((t): t is Term => !!t)
    const contexts = terms.length ? await db.contexts.where('termId').anyOf(terms.map(t => t.id)).toArray() : []
    return new Map(terms.map(t => [t.id, { term: t, contexts: contexts.filter(c => c.termId === t.id) }]))
  }, [result])
  const fixBox = useRef<HTMLTextAreaElement>(null)
  const [geminiRun, setGeminiRun] = useState<AbortController | null>(null)
  const hasGemini = !!settings.geminiKey.trim()

  async function start(openUrl?: string) {
    setMessage('')
    const b = await createBatch(limit)
    if (!b) return setMessage('Alle Wörter sind schon angereichert.')
    setOverwrite(null)
    const ok = await copyText(b.prompt, promptBox.current)
    setMessage(ok ? `Prompt mit ${b.ids.length} Wörtern kopiert.` : 'Kopieren hat nicht geklappt, bitte den Prompt unten markieren und kopieren.')
    if (openUrl) window.open(openUrl, '_blank', 'noopener')
  }

  /**
   * Sends the open batch (or a new one) to Gemini and checks the answer like a pasted one.
   * The prompt is rebuilt from the batch's ids, so after a partial import only the rest goes out.
   */
  async function enrichWithGemini() {
    setMessage('')
    setParseError('')
    setResult(null)
    const b = batch ?? (await createBatch(limit))
    if (!b) return setMessage('Alle Wörter sind schon angereichert.')
    const terms = (await db.terms.bulkGet(b.ids)).filter((t): t is Term => !!t)
    if (!terms.length) return setMessage('Die Wörter dieses Durchgangs gibt es nicht mehr, bitte verwerfen.')
    const control = new AbortController()
    setGeminiRun(control)
    try {
      const text = await askGemini(await promptFor(terms), {
        key: settings.geminiKey,
        model: settings.geminiModel,
        json: true,
        signal: control.signal,
      })
      setAnswer(text)
      check(text, b.ids)
    } catch (e) {
      setParseError((e as Error).message)
    } finally {
      setGeminiRun(null)
    }
  }

  function check(text = answer, ids = batch?.ids) {
    if (!ids) return
    setParseError('')
    try {
      setResult(parseEnrichResponse(text, ids))
    } catch (e) {
      setResult(null)
      setParseError(e instanceof ParseError ? e.message : 'Antwort konnte nicht gelesen werden')
    }
  }

  async function apply() {
    if (!batch || !result) return
    await applyEnrichment(result.valid, { overwriteTranslation: overwrite })
    const done = new Set(result.valid.map(v => v.id))
    const rest = batch.ids.filter(id => !done.has(id))
    if (rest.length) await db.settings.put({ key: BATCH_KEY, value: { ...batch, ids: rest } })
    else await db.settings.delete(BATCH_KEY)
    setMessage(
      `${result.valid.length} Wörter angereichert.` +
        (rest.length
          ? ` ${rest.length} fehlen noch: ${hasGemini ? 'noch einmal Gemini fragen oder ' : ''}Korrektur-Prompt kopieren und die Antwort erneut einfügen.`
          : ''),
    )
    setAnswer('')
    setResult(null)
    if (!rest.length) setOverwrite(null)
  }

  async function discard() {
    await db.settings.delete(BATCH_KEY)
    setAnswer('')
    setResult(null)
    setMessage('')
    setOverwrite(null)
  }

  const problems = result
    ? [...result.invalid, ...result.missingIds.map(id => ({ index: -1, id, error: 'fehlt in der Antwort' }))]
    : []

  return (
    <section className="enrich">
      <header className="page-head">
        <h1>Mit Claude anreichern</h1>
        <span className="muted" data-testid="enrich-open">
          {pending} Wörter ohne Erklärung
          {outdated > 0 && `, ${outdated} mit älterer Anreicherung`}
        </span>
      </header>
      <p className="muted">
        Ohne API und ohne Zusatzkosten: Die App erstellt einen Prompt mit deinen neuen Wörtern samt Satz. Du fügst ihn in
        Claude (oder ChatGPT) ein und kopierst die JSON-Antwort hierher zurück. Claude ergänzt Erklärung, {EXAMPLE_COUNT} Beispielsätze,
        Aussprache, Eselsbrücke und leicht verwechselbare Wörter.
        {hasGemini
          ? ' Mit deinem Gemini-Key geht es auch in einem Schritt; dann gehen die Wörter samt Satz direkt an Google.'
          : ' Alternativ in einem Schritt mit einem kostenlosen Gemini-Key (Einstellungen → Live-KI).'}
      </p>
      {message && <p className="ok">{message}</p>}

      {!batch ? (
        <div className="enrich-start">
          {outdated > 0 && (
            <p className="muted" data-testid="enrich-redo">
              {outdated} {outdated === 1 ? 'Wort wurde' : 'Wörter wurden'} mit einer älteren Vorlage angereichert (nur ein
              Beispielsatz). {pending ? 'Nach den neuen Wörtern gehen sie' : 'Sie gehen'} noch einmal an Claude, die neue
              Antwort ersetzt die alte samt Übersetzung (abwählbar vor dem Übernehmen).
            </p>
          )}
          <label className="field inline">
            <span className="label">Höchstens Wörter pro Durchgang</span>
            <input
              type="number"
              min={5}
              max={ENRICH_MAX}
              value={limit}
              onChange={e =>
                void setSetting('enrichMax', Math.max(5, Math.min(ENRICH_MAX, Number(e.target.value) || ENRICH_MAX)))
              }
            />
          </label>
          {open > 0 && (
            <p className="muted" data-testid="enrich-next">
              {open <= limit
                ? `Der nächste Durchgang enthält ${open === 1 ? 'das eine Wort' : `alle ${open} Wörter`}.`
                : `Der nächste Durchgang enthält ${limit} von ${open} Wörtern.`}
            </p>
          )}
          <div className="row">
            <button className="primary" disabled={!open} onClick={() => void start('https://claude.ai/new')}>
              Prompt kopieren & Claude öffnen
            </button>
            <button disabled={!open} onClick={() => void start('https://chatgpt.com/')}>
              … & ChatGPT öffnen
            </button>
            <button disabled={!open} onClick={() => void start()} data-testid="enrich-copy">
              Nur kopieren
            </button>
          </div>
          {hasGemini && <GeminiButton run={geminiRun} disabled={!open} onStart={() => void enrichWithGemini()} />}
          {parseError && <p className="error">{parseError}</p>}
        </div>
      ) : (
        <div className="enrich-batch">
          <h2>
            1. Prompt ({batch.ids.length} Wörter{batch.redo ? ', darunter neu anzureichernde' : ''})
          </h2>
          <textarea ref={promptBox} readOnly value={batch.prompt} rows={6} className="mono" data-testid="enrich-prompt" />
          <div className="row">
            <button onClick={() => void copyText(batch.prompt, promptBox.current).then(ok => ok && setMessage('Prompt kopiert.'))}>
              Erneut kopieren
            </button>
            <a className="button" href="https://claude.ai/new" target="_blank" rel="noopener">
              claude.ai öffnen
            </a>
            <button className="danger" onClick={() => void discard()}>
              Durchgang verwerfen
            </button>
          </div>
          {hasGemini && <GeminiButton run={geminiRun} onStart={() => void enrichWithGemini()} />}

          <h2>2. Antwort einfügen</h2>
          <textarea
            value={answer}
            onChange={e => {
              setAnswer(e.target.value)
              setResult(null)
            }}
            rows={8}
            className="mono"
            placeholder="Claudes Antwort (der ```json-Block) hier einfügen"
            data-testid="enrich-answer"
          />
          <div className="row">
            {'readText' in (navigator.clipboard ?? {}) && (
              <button
                onClick={() =>
                  void navigator.clipboard
                    .readText()
                    .then(t => {
                      setAnswer(t)
                      setResult(null)
                    })
                    .catch(() => setParseError('Zugriff auf die Zwischenablage nicht erlaubt, bitte manuell einfügen.'))
                }
              >
                Aus Zwischenablage einfügen
              </button>
            )}
            <button className="primary" disabled={!answer.trim()} onClick={() => check()} data-testid="enrich-check">
              Prüfen
            </button>
          </div>
          {parseError && <p className="error">{parseError}</p>}

          {result && (
            <div className="enrich-result" data-testid="enrich-result">
              <p>
                <b>{result.valid.length}</b> gültig
                {problems.length > 0 && (
                  <>
                    , <b className="warn">{problems.length}</b> fehlerhaft oder fehlend
                  </>
                )}
                {result.unknownIds.length > 0 && `, ${result.unknownIds.length} unbekannte ids ignoriert`}
                {result.truncated && ' (Antwort war abgeschnitten, vollständige Einträge wurden übernommen)'}
              </p>
              <ul className="enrich-preview">
                {result.valid.map(v => {
                  const cur = current?.get(v.id)
                  const old = cur?.term.translation.trim() ?? ''
                  const differs = !!cur && old !== v.translation_de.trim()
                  const replaces = differs && replacesTranslation(cur.term, cur.contexts, overwrite)
                  return (
                    <li key={v.id}>
                      <b>{v.id}</b> →{' '}
                      {differs && !replaces ? (
                        <>
                          {old} <span className="muted">(bleibt, Claude: {v.translation_de})</span>
                        </>
                      ) : (
                        <>
                          {v.translation_de}
                          {replaces && old && <span className="muted"> (statt „{old}“)</span>}
                        </>
                      )}
                      <span className="muted"> · {v.explanation_de}</span>
                    </li>
                  )
                })}
              </ul>
              {problems.length > 0 && (
                <>
                  <ul className="enrich-problems">
                    {problems.map((p, i) => (
                      <li key={i} className="warn">
                        {p.id ?? `Eintrag ${p.index + 1}`}: {p.error}
                      </li>
                    ))}
                  </ul>
                  <textarea ref={fixBox} readOnly hidden value={buildFixPrompt(problems)} />
                  <button
                    onClick={() =>
                      void copyText(buildFixPrompt(problems), fixBox.current).then(
                        ok => ok && setMessage('Korrektur-Prompt kopiert. Antwort danach hier einfügen.'),
                      )
                    }
                  >
                    Korrektur-Prompt kopieren
                  </button>
                </>
              )}
              <label className="check">
                <input type="checkbox" checked={overwrite} onChange={e => setOverwrite(e.target.checked)} data-testid="enrich-overwrite" />
                Claudes Übersetzung auch übernehmen, wo DeepL oder du übersetzt habt
              </label>
              <p className="muted">
                Übersetzungen aus dem Wörterbuch und solche einer anderen Form als der Grundform (z. B. „schnappte“ bei grab)
                ersetzt Claude ohnehin.
              </p>
              <button className="primary" disabled={!result.valid.length} onClick={() => void apply()} data-testid="enrich-apply">
                {result.valid.length} übernehmen
              </button>
            </div>
          )}
        </div>
      )}
    </section>
  )
}

function GeminiButton({ run, disabled, onStart }: { run: AbortController | null; disabled?: boolean; onStart: () => void }) {
  return (
    <div className="row">
      {run ? (
        <>
          <span className="muted">Gemini antwortet …</span>
          <button onClick={() => run.abort()}>Abbrechen</button>
        </>
      ) : (
        <button className="primary" disabled={disabled} onClick={onStart} data-testid="enrich-gemini">
          Mit Gemini anreichern
        </button>
      )}
    </div>
  )
}
