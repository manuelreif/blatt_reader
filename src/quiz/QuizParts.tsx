import { useLiveQuery } from 'dexie-react-hooks'
import type { ReactNode } from 'react'
import { countDue, quizBooks, termStats, type QuizItem } from '../db/repo'
import { CARD_TYPES, exampleSentences, type CardType } from '../db/schema'
import { href, navigate } from '../router'
import type { QuizStyle } from '../settings/settings'
import { Highlighted } from '../util/Highlighted'
import { canSpeak, speak } from '../util/speech'

/** Pieces both quiz styles share: the answer side, the book picker, the end screen. */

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

/**
 * Sentence for a cloze card: the reading context, else one of Claude's example sentences
 * (a different one after each answer, the same on front and back).
 */
export function clozeSource(item: QuizItem): { sentence: string; answer: string } | null {
  const c = item.context
  if (c && c.sentence.toLowerCase().includes(c.surface.toLowerCase())) return { sentence: c.sentence, answer: c.surface }
  const lemma = item.term.lemma.toLowerCase()
  const fits = exampleSentences(item.term).filter(s => s.toLowerCase().includes(lemma))
  if (!fits.length) return null
  return { sentence: fits[item.card.fsrs.reps % fits.length], answer: item.term.lemma }
}

/**
 * Small English sentence under the word of an "Englisch → Deutsch" card: one of Claude's example
 * sentences (a different one after each answer), else the sentence it was saved from.
 */
export function hintSentence(item: QuizItem): { sentence: string; word: string } | null {
  const examples = exampleSentences(item.term)
  if (examples.length) return { sentence: examples[item.card.fsrs.reps % examples.length], word: item.term.lemma }
  const c = item.context
  return c ? { sentence: c.sentence, word: c.surface } : null
}

/** The sentence the front of a card shows, so the back does not repeat it. */
export function frontSentence(item: QuizItem): string | undefined {
  if (item.card.type === 'cloze') return clozeSource(item)?.sentence
  if (item.card.type === 'en-de') return hintSentence(item)?.sentence
}

/**
 * The answer, then `ratings` (the card quiz's buttons, so they need no scrolling), then the rest:
 * explanation, reading context, examples. `shown` is a sentence the front already shows.
 */
export function Back({ item, shown, ratings }: { item: QuizItem; shown?: string; ratings?: ReactNode }) {
  const { term, card, context } = item
  const cloze = card.type === 'cloze' ? clozeSource(item) : null
  const examples = exampleSentences(term).filter(s => s !== shown)
  // the answer to "schnappte" is "grabbed", the form the translation belongs to
  const answer = cloze ? cloze.answer : (item.form ?? term.lemma)
  return (
    <div className="card-back" data-testid="card-back">
      {card.type !== 'en-de' && (
        <p className="card-answer">
          {answer}
          {canSpeak() && (
            <button className="icon" onClick={() => speak(answer)} title="Vorlesen">
              🔊
            </button>
          )}
        </p>
      )}
      {card.type === 'de-en' && item.form && <p className="muted card-lemma">Grundform: {term.lemma}</p>}
      {card.type !== 'de-en' && <p className="card-answer">{term.translation}</p>}
      {term.ipa && <p className="muted">{term.ipa}</p>}
      {ratings}
      {term.explanationDe && <p>{term.explanationDe}</p>}
      {context && context.sentence !== shown && (
        <p className="card-sentence">
          <Highlighted text={context.sentence} word={context.surface} />
          <span className="muted"> — {context.bookTitle}</span>
        </p>
      )}
      {examples.length > 0 && (
        <div className="muted card-examples" data-testid="card-examples">
          {examples.length === 1 ? 'Beispiel' : 'Beispiele'}:
          <ul>
            {examples.map((s, i) => (
              <li key={i}>
                <Highlighted text={s} word={term.lemma} />
              </li>
            ))}
          </ul>
        </div>
      )}
      {term.mnemonic && <p className="muted">Eselsbrücke: {term.mnemonic}</p>}
      <PastStats termId={term.id} />
    </div>
  )
}

/** "Alle Bücher" or one book; a book's quiz asks only the words saved from it. */
export function BookPicker({ bookId, types }: { bookId?: string; types?: CardType[] }) {
  const books = useLiveQuery(() => quizBooks(new Date(), types), [types])
  const allDue = useLiveQuery(() => countDue(new Date(), undefined, types), [types], 0)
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

/** "Karten" (one after the other) or "Kacheln" (sort a few at once); remembered per device. */
export function StyleSwitch({ style, onChange }: { style: QuizStyle; onChange: (s: QuizStyle) => void }) {
  const options: [QuizStyle, string][] = [
    ['cards', 'Karten'],
    ['tiles', 'Kacheln'],
  ]
  return (
    <div className="chips quiz-style" role="group" aria-label="Quiz-Art">
      {options.map(([s, label]) => (
        <button key={s} className="chip" aria-pressed={style === s} onClick={() => onChange(s)} data-testid={`quiz-style-${s}`}>
          {label}
        </button>
      ))}
    </div>
  )
}

const TYPE_LABEL: Record<CardType, [short: string, long: string]> = {
  'en-de': ['EN → DE', 'Englisch → Deutsch'],
  'de-en': ['DE → EN', 'Deutsch → Englisch'],
  cloze: ['Lückentext', 'Lückentext mit deinem Satz'],
}

/** Which card types the card quiz asks (several at once, at least one); also the types new words get. */
export function TypeSwitch({ types, onChange }: { types: CardType[]; onChange: (t: CardType[]) => void }) {
  return (
    <div className="chips quiz-types" role="group" aria-label="Kartentypen">
      {CARD_TYPES.map(t => {
        const on = types.includes(t)
        return (
          <button
            key={t}
            className="chip"
            aria-pressed={on}
            title={TYPE_LABEL[t][1]}
            // the last one stays on
            onClick={() => (on ? types.length > 1 && onChange(types.filter(x => x !== t)) : onChange(CARD_TYPES.filter(x => x === t || types.includes(x))))}
            data-testid={`quiz-type-${t}`}
          >
            {TYPE_LABEL[t][0]}
          </button>
        )
      })}
    </div>
  )
}

export type QuizMode = 'due' | 'practice'

export interface EndInfo {
  dueLeft: number
  practice: number
  nextDue: number | null
  /** due cards the tile quiz does not ask (cloze, Deutsch → Englisch) */
  others?: number
}

const fmtDate = (ms: number) => new Date(ms).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' })

/** "Geschafft!", "Pause" or "Nichts fällig", the round's tally and how to go on. */
export function QuizEnd({
  bookId,
  types,
  tiles,
  done,
  summary,
  info,
  switcher,
  onContinue,
  onCards,
}: {
  bookId?: string
  types?: CardType[]
  /** the tile quiz (asks only "Englisch → Deutsch") */
  tiles?: boolean
  /** answers in this quiz so far */
  done: number
  summary: string
  info: EndInfo
  switcher: ReactNode
  onContinue: (m: QuizMode) => void
  /** the tile quiz: go on with the cards it does not ask */
  onCards?: () => void
}) {
  const others = info.others ?? 0
  const nothing = !info.dueLeft && !info.practice && !done && !others
  return (
    <section className="quiz-done">
      {switcher}
      <BookPicker bookId={bookId} types={types} />
      <h1>{done ? (info.dueLeft ? 'Pause' : 'Geschafft!') : 'Nichts fällig'}</h1>
      {done > 0 && <p data-testid="quiz-summary">{summary}</p>}
      {info.dueLeft > 0 ? (
        <p className="muted">Noch {info.dueLeft} fällig.</p>
      ) : (
        info.nextDue && <p className="muted">Nächste Karte fällig: {fmtDate(info.nextDue)}</p>
      )}
      {others > 0 && (
        <p className="muted" data-testid="quiz-others">
          Noch {others} {others === 1 ? 'Karte' : 'Karten'} anderer Art fällig (Lückentext, Deutsch → Englisch); die gibt es nur
          als Karten.
        </p>
      )}
      {nothing && !info.nextDue && (
        <p className="muted">
          {tiles
            ? 'Kacheln fragen Karten „Englisch → Deutsch“, davon gibt es hier noch keine.'
            : bookId
              ? 'Aus diesem Buch sind noch keine Wörter im Quiz.'
              : 'Noch keine Karten.'}{' '}
          Speichere beim <a href={href({ name: 'library' })}>Lesen</a> ein paar Wörter.
        </p>
      )}
      <div className="quiz-done-actions">
        {info.dueLeft > 0 || info.practice > 0 ? (
          <button className="primary" data-testid="practice" onClick={() => onContinue(info.dueLeft ? 'due' : 'practice')}>
            Weiter üben
          </button>
        ) : (
          !others && <button onClick={() => onContinue('due')}>Erneut prüfen</button>
        )}
        {others > 0 && onCards && (
          <button className={info.dueLeft || info.practice ? '' : 'primary'} onClick={onCards} data-testid="quiz-to-cards">
            Im Karten-Modus weiter
          </button>
        )}
      </div>
    </section>
  )
}
