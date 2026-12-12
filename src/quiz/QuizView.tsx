import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addCardTypes, countDue, countPractice, loadQuizSession, nextDueAt, recordReview, type QuizItem } from '../db/repo'
import { db, type CardType } from '../db/schema'
import { syncDrive } from '../drive/driveSync'
import { getSettings, setSetting, type QuizStyle } from '../settings/settings'
import { Highlighted } from '../util/Highlighted'
import { canSpeak, speak } from '../util/speech'
import { Back, BookPicker, clozeSource, frontSentence, hintSentence, QuizEnd, StyleSwitch, TypeSwitch, type EndInfo, type QuizMode } from './QuizParts'
import { formatInterval, preview, Rating, type Grade } from './scheduler'
import { TileQuiz } from './TileQuiz'

const SESSION_SIZE = 20

// Three answers instead of FSRS's four: "Easy" is left out, its bonus would stretch the intervals too fast
const BUTTONS: { grade: Grade; label: string; key: string; cls: string }[] = [
  { grade: Rating.Again as Grade, label: 'Falsch', key: '1', cls: 'again' },
  { grade: Rating.Hard as Grade, label: 'Richtig, langsam', key: '2', cls: 'hard' },
  { grade: Rating.Good as Grade, label: 'Richtig, schnell', key: '3', cls: 'good' },
]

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
  // the form the translation belongs to ("grabbed" for "schnappte"), the lemma below it
  const word = item.form ?? term.lemma
  const hint = hintSentence(item)
  return (
    <div className="card-front">
      <span className="card-kind">Englisch → Deutsch</span>
      <p className="card-prompt">
        {word}
        {canSpeak() && (
          <button className="icon" onClick={() => speak(word)} title="Vorlesen">
            🔊
          </button>
        )}
      </p>
      {item.form && <p className="muted card-lemma">Grundform: {term.lemma}</p>}
      {hint && (
        <p className="muted card-hint" data-testid="card-hint">
          <Highlighted text={hint.sentence} word={hint.word} />
        </p>
      )}
    </div>
  )
}

/**
 * The quiz in the style chosen on this device: cards one after the other or tiles to sort.
 * The card quiz asks the card types chosen at its top (setting `cardTypes`, also used for new words).
 */
export function QuizView({ bookId }: { bookId?: string }) {
  const [style, setStyle] = useState<QuizStyle | null>(null)
  const [types, setTypes] = useState<CardType[] | null>(null)
  useEffect(() => {
    // getSettings, not useSettings: its first answer is the default and would start the card quiz
    void getSettings().then(s => {
      setStyle(s.quizStyle)
      setTypes(s.cardTypes)
    })
  }, [])
  if (!style || !types) return <p className="muted">Lade …</p>
  const change = (s: QuizStyle) => {
    setStyle(s)
    void setSetting('quizStyle', s)
  }
  const changeTypes = async (next: CardType[]) => {
    // words saved before a type was on get its cards now, so the type has something to ask
    await addCardTypes(next.filter(t => !types.includes(t)))
    await setSetting('cardTypes', next)
    setTypes(next)
  }
  const switcher = <StyleSwitch style={style} onChange={change} />
  return style === 'tiles' ? (
    <TileQuiz bookId={bookId} switcher={switcher} onCards={() => change('cards')} />
  ) : (
    <CardQuiz bookId={bookId} types={types} switcher={switcher} typeSwitch={<TypeSwitch types={types} onChange={t => void changeTypes(t)} />} />
  )
}

/**
 * Due cards first, loaded in batches until none are left; then "Weiter üben" goes on with
 * learned cards that are not due yet, batch after batch, until the user taps "Beenden".
 */
function CardQuiz({
  bookId,
  types,
  switcher,
  typeSwitch,
}: {
  bookId?: string
  types: CardType[]
  switcher: ReactNode
  typeSwitch: ReactNode
}) {
  const [items, setItems] = useState<QuizItem[] | null>(null)
  const [index, setIndex] = useState(0)
  const [revealed, setRevealed] = useState(false)
  const [mode, setMode] = useState<QuizMode>('due')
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
    const [dueLeft, practice, nextDue] = await Promise.all([
      countDue(new Date(), bookId, types),
      countPractice(bookId, new Date(), types),
      nextDueAt(bookId, types),
    ])
    setItems([])
    setIndex(0)
    setEnd({ dueLeft, practice, nextDue })
    sync()
  }, [bookId, types, sync])

  /** Next batch; an empty one ends the round. */
  const load = useCallback(
    async (m: QuizMode, exclude?: Set<string>) => {
      const { newCardsPerDay } = await getSettings()
      const batch = await loadQuizSession({ limit: SESSION_SIZE, newPerDay: newCardsPerDay, bookId, extra: m === 'practice', exclude, types })
      setMode(m)
      setRevealed(false)
      shownAt.current = Date.now()
      if (!batch.length) return finish()
      setEnd(null)
      setItems(batch)
      setIndex(0)
    },
    [bookId, types, finish],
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
    return (
      <QuizEnd
        bookId={bookId}
        types={types}
        done={done}
        summary={`${done} ${done === 1 ? 'Karte' : 'Karten'} · ${correct} richtig · ${wrong} falsch`}
        info={end ?? { dueLeft: 0, practice: 0, nextDue: null }}
        switcher={
          <>
            {switcher}
            {typeSwitch}
          </>
        }
        onContinue={m => void load(m)}
      />
    )
  }

  const remaining = items.length - index
  return (
    <section className="quiz" data-testid="quiz">
      <header className="page-head">
        <h1>Quiz</h1>
        {switcher}
        <button className="quiz-stop" onClick={() => void finish()} data-testid="quiz-stop">
          Beenden
        </button>
        <div className="quiz-head-row">
          <BookPicker bookId={bookId} types={types} />
          <span className="muted" data-testid="quiz-progress">
            {mode === 'practice' ? 'Freies Üben' : `noch ${remaining}`} · {round.done} erledigt
          </span>
        </div>
        {typeSwitch}
      </header>
      <div className="quiz-card">
        <Front item={item} />
        {revealed ? (
          <Back
            item={item}
            shown={frontSentence(item)}
            ratings={
              intervals && (
                <div className="ratings">
                  {BUTTONS.map(b => (
                    <button key={b.grade} className={`rating ${b.cls}`} onClick={() => void rate(b.grade)} data-testid={`rate-${b.cls}`}>
                      {b.label}
                      <span className="muted">{formatInterval(new Date(), intervals[b.grade])}</span>
                    </button>
                  ))}
                </div>
              )
            }
          />
        ) : (
          <button className="primary reveal" onClick={() => setRevealed(true)} data-testid="reveal">
            Antwort zeigen <span className="kbd">Leertaste</span>
          </button>
        )}
      </div>
    </section>
  )
}
