import { useLiveQuery } from 'dexie-react-hooks'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { countDue, countPractice, loadQuizSession, nextDueAt, quizBooks, recordReview, termStats, type QuizItem } from '../db/repo'
import { db } from '../db/schema'
import { syncDrive } from '../drive/driveSync'
import { href, navigate } from '../router'
import { getSettings } from '../settings/settings'
import { Highlighted } from '../util/Highlighted'
import { canSpeak, speak } from '../util/speech'
import { formatInterval, preview, Rating, type Grade } from './scheduler'

const SESSION_SIZE = 20

// Three answers instead of FSRS's four: "Easy" is left out, its bonus would stretch the intervals too fast
const BUTTONS: { grade: Grade; label: string; key: string; cls: string }[] = [
  { grade: Rating.Again as Grade, label: 'Falsch', key: '1', cls: 'again' },
  { grade: Rating.Hard as Grade, label: 'Richtig, langsam', key: '2', cls: 'hard' },
  { grade: Rating.Good as Grade, label: 'Richtig, schnell', key: '3', cls: 'good' },
]

/** One line on how the word did so far, shown with the answer. */
function PastStats({ termId }: { termId: string }) {
  const stats = useLiveQuery(() => termStats(termId), [termId])
  if (!stats?.total) return null
  return (
    <p className="muted card-stats" data-testid="card-stats">
      Bisher {stats.total}× gefragt, {stats.correct} richtig, an {stats.days} {stats.days === 1 ? 'Tag' : 'Tagen'}
    </p>
  )
}

/** Sentence for a cloze card: the reading context, else Claude's example sentence. */
function clozeSource(item: QuizItem): { sentence: string; answer: string } | null {
  const c = item.context
  if (c && c.sentence.toLowerCase().includes(c.surface.toLowerCase())) return { sentence: c.sentence, answer: c.surface }
  const ex = item.term.exampleEn
  if (ex && ex.toLowerCase().includes(item.term.lemma.toLowerCase())) return { sentence: ex, answer: item.term.lemma }
  return null
}

function Front({ item }: { item: QuizItem }) {
  const { term, card } = item
  if (card.type === 'de-en')
    return (
      <div className="card-front">
        <span className="card-kind">Deutsch → Englisch</span>
        <p className="card-prompt">{term.translation || '(keine Übersetzung)'}</p>
        {term.explanationDe && <p className="muted">{term.explanationDe}</p>}
      </div>
    )
  const cloze = card.type === 'cloze' ? clozeSource(item) : null
  if (cloze)
    return (
      <div className="card-front">
        <span className="card-kind">Lückentext{item.context ? ` · ${item.context.bookTitle}` : ''}</span>
        <p className="card-sentence">
          <Highlighted text={cloze.sentence} word={cloze.answer} blank />
        </p>
        <p className="muted">Hinweis: {term.translation}</p>
      </div>
    )
  return (
    <div className="card-front">
      <span className="card-kind">Englisch → Deutsch</span>
      <p className="card-prompt">
        {term.lemma}
        {canSpeak() && (
          <button className="icon" onClick={() => speak(term.lemma)} title="Vorlesen">
            🔊
          </button>
        )}
      </p>
    </div>
  )
}

function Back({ item }: { item: QuizItem }) {
  const { term, card, context } = item
  const cloze = card.type === 'cloze' ? clozeSource(item) : null
  return (
    <div className="card-back" data-testid="card-back">
      {card.type !== 'en-de' && (
        <p className="card-answer">
          {cloze ? cloze.answer : term.lemma}
          {canSpeak() && (
            <button className="icon" onClick={() => speak(cloze ? cloze.answer : term.lemma)} title="Vorlesen">
              🔊
            </button>
          )}
        </p>
      )}
      {card.type !== 'de-en' && <p className="card-answer">{term.translation}</p>}
      {term.ipa && <p className="muted">{term.ipa}</p>}
      {term.explanationDe && <p>{term.explanationDe}</p>}
      {context && card.type !== 'cloze' && (
        <p className="card-sentence">
          <Highlighted text={context.sentence} word={context.surface} />
          <span className="muted"> — {context.bookTitle}</span>
        </p>
      )}
      {term.exampleEn && <p className="muted">Beispiel: {term.exampleEn}</p>}
      {term.mnemonic && <p className="muted">Eselsbrücke: {term.mnemonic}</p>}
      <PastStats termId={term.id} />
    </div>
  )
}

/** "Alle Bücher" or one book; a book's quiz asks only the words saved from it. */
function BookPicker({ bookId }: { bookId?: string }) {
  const books = useLiveQuery(() => quizBooks(), [])
  const allDue = useLiveQuery(() => countDue(), [], 0)
  if (!books || (!books.length && !bookId)) return null
  return (
    <select
      className="quiz-book"
      aria-label="Buch"
      data-testid="quiz-book"
      value={bookId ?? ''}
      onChange={e => navigate({ name: 'quiz', bookId: e.target.value || undefined })}
    >
      <option value="">Alle Bücher ({allDue} fällig)</option>
      {books.map(b => (
        <option key={b.bookId} value={b.bookId}>
          {b.title} ({b.due} fällig)
        </option>
      ))}
      {bookId && !books.some(b => b.bookId === bookId) && <option value={bookId}>Buch ohne Wörter</option>}
    </select>
  )
}

type Mode = 'due' | 'practice'

interface EndInfo {
  dueLeft: number
  practice: number
  nextDue: number | null
}

const fmtDate = (ms: number) => new Date(ms).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' })

/**
 * Due cards first, loaded in batches until none are left; then "Weiter üben" goes on with
 * learned cards that are not due yet, batch after batch, until the user taps "Beenden".
 */
export function QuizView({ bookId }: { bookId?: string }) {
  const [items, setItems] = useState<QuizItem[] | null>(null)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [mode, setMode] = useState<Mode>('due')
  const [end, setEnd] = useState<EndInfo | null>(null)
  const [round, setRound] = useState({ done: 0, correct: 0, wrong: 0 })
  const shownAt = useRef(Date.now())
  const unsynced = useRef(0)
  const busy = useRef(false)

  const sync = useCallback(() => {
    if (!unsynced.current) return
    unsynced.current = 0
    // the round's reviews go to the other devices right away
    void syncDrive()
  }, [])

  const finish = useCallback(async () => {
    const [dueLeft, practice, nextDue] = await Promise.all([countDue(new Date(), bookId), countPractice(bookId), nextDueAt(bookId)])
    setItems([])
    setIndex(0)
    setEnd({ dueLeft, practice, nextDue })
    sync()
  }, [bookId, sync])

  /** Next batch; an empty one ends the round. */
  const load = useCallback(
    async (m: Mode, exclude?: Set<string>) => {
      const { newCardsPerDay } = await getSettings()
      const batch = await loadQuizSession({ limit: SESSION_SIZE, newPerDay: newCardsPerDay, bookId, extra: m === 'practice', exclude })
      setMode(m)
      setRevealed(false)
      shownAt.current = Date.now()
      if (!batch.length) return finish()
      setEnd(null)
      setItems(batch)
      setIndex(0)
    },
    [bookId, finish],
  )

  useEffect(() => {
    setItems(null)
    setRound({ done: 0, correct: 0, wrong: 0 })
    void load('due')
  }, [load])

  // leaving the quiz in the middle of a round still syncs its reviews
  useEffect(() => sync, [sync])

  const item = items?.[index]
  const intervals = useMemo(() => (item ? preview(item.card.fsrs) : null), [item])

  const rate = useCallback(
    async (grade: Grade) => {
      if (!item || !revealed || busy.current) return
      busy.current = true
      try {
        await recordReview(item.card, grade, { answerMs: Date.now() - shownAt.current })
        unsynced.current++
        const wrong = grade === Rating.Again
        setRound(r => ({ done: r.done + 1, correct: r.correct + (wrong ? 0 : 1), wrong: r.wrong + (wrong ? 1 : 0) }))
        const rest = items!.slice(index + 1)
        // "Falsch" brings the card back at the end of this batch
        if (wrong) {
          const fresh = await db.cards.get(item.card.id)
          if (fresh) rest.push({ ...item, card: fresh })
        }
        if (!rest.length) {
          // batch done: go on without a stop (the cards just asked wait for a later batch)
          if (mode === 'practice') sync()
          await load(mode, new Set(items!.map(x => x.card.id)))
          return
        }
        setItems([...items!.slice(0, index + 1), ...rest])
        setIndex(i => i + 1)
        setRevealed(false)
        shownAt.current = Date.now()
      } finally {
        busy.current = false
      }
    },
    [item, revealed, items, index, mode, load, sync],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.('input, textarea, select')) return
      if (!item) return
      if (!revealed && (e.key === ' ' || e.key === 'Enter')) {
        e.preventDefault()
        setRevealed(true)
      } else if (revealed) {
        const b = BUTTONS.find(x => x.key === e.key)
        if (b) void rate(b.grade)
      }
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [item, revealed, rate])

  if (!items) return <p className="muted">Lade …</p>

  if (!item) {
    const { done, correct, wrong } = round
    const info = end ?? { dueLeft: 0, practice: 0, nextDue: null }
    const nothing = !info.dueLeft && !info.practice && !done
    return (
      <section className="quiz-done">
        <BookPicker bookId={bookId} />
        <h1>{done ? (info.dueLeft ? 'Pause' : 'Geschafft!') : 'Nichts fällig'}</h1>
        {done > 0 && (
          <p data-testid="quiz-summary">
            {done} {done === 1 ? 'Karte' : 'Karten'} · {correct} richtig · {wrong} falsch
          </p>
        )}
        {info.dueLeft > 0 ? (
          <p className="muted">Noch {info.dueLeft} fällig.</p>
        ) : (
          info.nextDue && <p className="muted">Nächste Karte fällig: {fmtDate(info.nextDue)}</p>
        )}
        {nothing && !info.nextDue && (
          <p className="muted">
            {bookId ? 'Aus diesem Buch sind noch keine Wörter im Quiz.' : 'Noch keine Karten.'} Speichere beim{' '}
            <a href={href({ name: 'library' })}>Lesen</a> ein paar Wörter.
          </p>
        )}
        {info.dueLeft > 0 || info.practice > 0 ? (
          <button className="primary" data-testid="practice" onClick={() => void load(info.dueLeft ? 'due' : 'practice')}>
            Weiter üben
          </button>
        ) : (
          <button onClick={() => void load('due')}>Erneut prüfen</button>
        )}
      </section>
    )
  }

  const remaining = items.length - index
  return (
    <section className="quiz" data-testid="quiz">
      <header className="page-head">
        <h1>Quiz</h1>
        <BookPicker bookId={bookId} />
        <span className="muted" data-testid="quiz-progress">
          {mode === 'practice' ? 'Freies Üben' : `noch ${remaining}`} · {round.done} erledigt
        </span>
        <button className="quiz-stop" onClick={() => void finish()} data-testid="quiz-stop">
          Beenden
        </button>
      </header>
      <div className="quiz-card">
        <Front item={item} />
        {revealed ? (
          <Back item={item} />
        ) : (
          <button className="primary reveal" onClick={() => setRevealed(true)} data-testid="reveal">
            Antwort zeigen <span className="kbd">Leertaste</span>
          </button>
        )}
      </div>
      {revealed && intervals && (
        <div className="ratings">
          {BUTTONS.map(b => (
            <button key={b.grade} className={`rating ${b.cls}`} onClick={() => void rate(b.grade)} data-testid={`rate-${b.cls}`}>
              {b.label}
              <span className="muted">{formatInterval(new Date(), intervals[b.grade])}</span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
