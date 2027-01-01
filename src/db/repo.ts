import type { Grade } from 'ts-fsrs'
import {
  db,
  STATUS_IGNORED,
  STATUS_KNOWN,
  type Book,
  type CardRow,
  type CardType,
  type Context,
  type DictSense,
  type ReadingState,
  type ReviewLogRow,
  type Term,
} from './schema'
import { newCard, review, statusFromStability } from '../quiz/scheduler'
import { summarizeReviews, type TermStats } from '../quiz/stats'
import { translatedForm } from '../vocab/forms'

export function termKey(lemma: string): string {
  return lemma.trim().toLowerCase().replace(/\s+/g, ' ')
}

export interface SaveLookupInput {
  lemma: string
  surface: string
  sentence: string
  translation?: string
  /** DeepL failed: fetch the context translation later */
  deeplPending?: boolean
  dictSenses: DictSense[]
  pos?: string
  book: { id: string; title: string }
  cfi?: string
  cardTypes: CardType[]
  status?: number
  now?: number
}

export interface SaveLookupResult {
  term: Term
  isNew: boolean
  contextAdded: boolean
}

/** Creates or updates the term, adds the reading context and the quiz cards. */
export async function saveLookup(input: SaveLookupInput): Promise<SaveLookupResult> {
  const now = input.now ?? Date.now()
  const id = termKey(input.lemma)
  const surface = input.surface.trim()
  return db.transaction('rw', db.terms, db.contexts, db.cards, async () => {
    const existing = await db.terms.get(id)
    let term: Term
    if (existing) {
      const forms = existing.forms.includes(surface.toLowerCase())
        ? existing.forms
        : [...existing.forms, surface.toLowerCase()]
      term = {
        ...existing,
        forms,
        translation: existing.translation || input.translation || input.dictSenses[0]?.de || '',
        dictSenses: existing.dictSenses.length ? existing.dictSenses : input.dictSenses,
        pos: existing.pos ?? input.pos,
        status: input.status ?? existing.status,
        updatedAt: now,
      }
    } else {
      term = {
        id,
        lemma: input.lemma.trim(),
        forms: [surface.toLowerCase()],
        translation: input.translation || input.dictSenses[0]?.de || '',
        dictSenses: input.dictSenses,
        pos: input.pos,
        status: input.status ?? 1,
        tags: [],
        createdAt: now,
        updatedAt: now,
      }
    }
    await db.terms.put(term)

    let contextAdded = false
    const sentence = input.sentence.trim()
    if (sentence) {
      const dup = await db.contexts.where('termId').equals(id).filter(c => c.sentence === sentence).first()
      if (!dup) {
        const ctx: Context = {
          termId: id,
          bookId: input.book.id,
          bookTitle: input.book.title,
          surface,
          sentence,
          cfi: input.cfi,
          translation: input.translation,
          ...(input.deeplPending ? { deeplPending: true } : {}),
          createdAt: now,
        }
        await db.contexts.add(ctx)
        contextAdded = true
      }
    }

    if (term.status !== STATUS_IGNORED) await ensureCards(id, input.cardTypes, new Date(now))
    return { term, isNew: !existing, contextAdded }
  })
}

/**
 * Stores a DeepL translation for a saved context. The word's own translation follows only
 * while it is still the one saved with that context (the dictionary fallback), never over a
 * translation the user typed later. Returns false if the context is gone or, with
 * `onlyIfPending`, no longer waiting for DeepL.
 */
export async function applyContextTranslation(
  where: { id: number } | { termId: string; sentence: string },
  translation: string,
  opts: { onlyIfPending?: boolean } = {},
): Promise<boolean> {
  return db.transaction('rw', db.contexts, db.terms, async () => {
    const ctx =
      'id' in where
        ? await db.contexts.get(where.id)
        : await db.contexts
            .where('termId')
            .equals(where.termId)
            .filter(c => c.sentence === where.sentence.trim())
            .first()
    if (!ctx || (opts.onlyIfPending && !ctx.deeplPending)) return false
    const term = await db.terms.get(ctx.termId)
    if (term && term.translation === (ctx.translation ?? ''))
      await db.terms.update(term.id, { translation, updatedAt: Date.now() })
    await db.contexts.update(ctx.id!, { translation, deeplPending: undefined })
    return true
  })
}

export async function ensureCards(termId: string, types: CardType[], now = new Date()) {
  for (const type of types) {
    const cardId = `${termId}|${type}`
    if (await db.cards.get(cardId)) continue
    const fsrs = newCard(now)
    await db.cards.put({ id: cardId, termId, type, due: fsrs.due.getTime(), fsrs })
  }
}

/**
 * Cards of `types` for every word in the quiz (not ignored or known) that lacks them,
 * after a card type was switched on in the quiz. They start as new cards.
 */
export async function addCardTypes(types: CardType[], now = new Date()) {
  if (!types.length) return
  await db.transaction('rw', db.terms, db.cards, async () => {
    const ids = await db.terms.filter(t => t.status !== STATUS_IGNORED && t.status !== STATUS_KNOWN).primaryKeys()
    for (const id of ids) await ensureCards(id, types, now)
  })
}

export async function updateTerm(id: string, patch: Partial<Term>) {
  await db.terms.update(id, { ...patch, updatedAt: Date.now() })
}

/** Ignored or known words leave the quiz; others get their cards back. */
export async function setTermStatus(id: string, status: number, cardTypes: CardType[]) {
  await db.transaction('rw', db.terms, db.cards, async () => {
    await db.terms.update(id, { status, updatedAt: Date.now() })
    const suspended = status === STATUS_IGNORED || status === STATUS_KNOWN
    await db.cards.where('termId').equals(id).modify({ suspended })
    if (!suspended) await ensureCards(id, cardTypes)
  })
}

export async function deleteTerm(id: string, now = Date.now()) {
  await db.transaction('rw', [db.terms, db.contexts, db.cards, db.reviewLogs, db.tombstones], async () => {
    await db.terms.delete(id)
    // remembered so that a sync with another device does not bring the word back
    await db.tombstones.put({ id, at: now })
    await db.contexts.where('termId').equals(id).delete()
    await db.cards.where('termId').equals(id).delete()
    await db.reviewLogs.where('termId').equals(id).delete()
  })
}

/** A book with its reading state. */
export type BookWithState = Book & ReadingState

/** Without file endings: a book without a title of its own goes by its file name, and that can be "Skript.pdf.pdf". */
export const plainTitle = (title: string) => title.replace(/(\.(epub|pdf|mobi|azw3?|fb2|fbz|cbz))+$/i, '') || title

/** The reading state wins over the fields schema version 3 kept in the book itself (still in older rows). */
const withState = (book: Book, state?: ReadingState): BookWithState => ({ ...book, title: plainTitle(book.title), ...state })

export async function getBook(id: string): Promise<BookWithState | undefined> {
  const [book, state] = await Promise.all([db.books.get(id), db.readingStates.get(id)])
  return book && withState(book, state)
}

/**
 * All books, the last added one first.
 *
 * Sorted here and not with orderBy('addedAt'), because books must never be read through an index: on iPads before
 * iPadOS 26 WebKit then leaves out where the stored files are, and once the browser was closed neither the cover
 * nor the book can be read (e2e/ipad.spec.ts). The transaction keeps Dexie from answering a live query out of its
 * cache, with the file just picked instead of the stored one.
 */
export async function allBooks(): Promise<BookWithState[]> {
  const [books, states] = await db.transaction('r', db.books, db.readingStates, () =>
    Promise.all([db.books.toArray(), db.readingStates.toArray()]),
  )
  const byId = new Map(states.map(s => [s.id, s]))
  return books.sort((a, b) => b.addedAt - a.addedAt).map(b => withState(b, byId.get(b.id)))
}

/** Saves the reading position. Never touches the row in `books`: it holds the file (see ReadingState). */
export async function saveReadingState(id: string, patch: Omit<ReadingState, 'id'>) {
  await db.transaction('rw', db.books, db.readingStates, async () => {
    let state = await db.readingStates.get(id)
    if (!state) {
      const book = await getBook(id)
      if (!book) return // removed meanwhile
      const { openedAt, lastLocation, progress, progressAt } = book
      state = { id, openedAt, lastLocation, progress, progressAt }
    }
    await db.readingStates.put({ ...state, ...patch })
  })
}

export async function deleteBook(id: string) {
  await db.transaction('rw', db.books, db.readingStates, db.driveFiles, async () => {
    await db.books.delete(id)
    await db.readingStates.delete(id)
    // a book from Google Drive must not come back with the next sync
    await db.driveFiles.where('bookId').equals(id).modify({ state: 'dismissed', updatedAt: Date.now() })
  })
}

export interface QuizItem {
  card: CardRow
  term: Term
  context?: Context
  /** the form from the text the translation belongs to, asked instead of the lemma (`translatedForm`) */
  form?: string
}

function isNewCard(c: CardRow) {
  return c.fsrs.state === 0
}

/** Cards a quiz may ask: not suspended, of a word from the book (`terms`) and of one of `types`, if given. */
function inQuiz(terms: Set<string> | null, types?: CardType[]) {
  return (c: CardRow) => !c.suspended && (!terms || terms.has(c.termId)) && (!types || types.includes(c.type))
}

/** Ids of the words saved with at least one reading context from this book. */
export async function termIdsForBook(bookId: string): Promise<Set<string>> {
  const ids = new Set<string>()
  await db.contexts.where('bookId').equals(bookId).each(c => ids.add(c.termId))
  return ids
}

export interface BookWords {
  bookId: string
  /** title stored with the newest context (the book may be gone from the library) */
  title: string
  termIds: Set<string>
  /** newest context from this book */
  lastAt: number
}

/** Books that words were saved from, most recently read first. */
export async function booksWithWords(): Promise<BookWords[]> {
  const byBook = new Map<string, BookWords>()
  await db.contexts.each(c => {
    const b = byBook.get(c.bookId)
    if (!b) byBook.set(c.bookId, { bookId: c.bookId, title: c.bookTitle, termIds: new Set([c.termId]), lastAt: c.createdAt })
    else {
      b.termIds.add(c.termId)
      if (c.createdAt >= b.lastAt) Object.assign(b, { title: c.bookTitle, lastAt: c.createdAt })
    }
  })
  return [...byBook.values()].sort((a, b) => b.lastAt - a.lastAt)
}

export interface QuizBook {
  bookId: string
  title: string
  /** words from this book that are in the quiz (not ignored or known) */
  terms: number
  /** cards due now, new ones included */
  due: number
}

/**
 * Books with words in the quiz, for the per-book quiz. A word read in two books counts for both.
 * With `types` only cards of these types count (the tile quiz asks only "Englisch → Deutsch").
 */
export async function quizBooks(now = new Date(), types?: CardType[]): Promise<QuizBook[]> {
  const active = new Set<string>()
  const dueByTerm = new Map<string, number>()
  const asked = inQuiz(null, types)
  await db.cards.each(c => {
    if (!asked(c)) return
    active.add(c.termId)
    if (c.due <= now.getTime()) dueByTerm.set(c.termId, (dueByTerm.get(c.termId) ?? 0) + 1)
  })
  const out: QuizBook[] = []
  for (const b of await booksWithWords()) {
    let terms = 0
    let due = 0
    for (const id of b.termIds) {
      if (!active.has(id)) continue
      terms++
      due += dueByTerm.get(id) ?? 0
    }
    if (terms) out.push({ bookId: b.bookId, title: b.title, terms, due })
  }
  return out
}

async function dueCards(now: Date, bookId?: string, types?: CardType[]): Promise<CardRow[]> {
  const asked = inQuiz(bookId ? await termIdsForBook(bookId) : null, types)
  return db.cards.where('due').belowOrEqual(now.getTime()).filter(asked).sortBy('due')
}

/** When the next card (of this book and these types, if given) is due; null if there is none. */
export async function nextDueAt(bookId?: string, types?: CardType[]): Promise<number | null> {
  const asked = inQuiz(bookId ? await termIdsForBook(bookId) : null, types)
  const first = await db.cards.orderBy('due').filter(asked).first()
  return first?.due ?? null
}

/** Learned cards (not new, not suspended) that are not due yet: what "Weiter üben" asks. */
async function practiceCards(now: Date, bookId?: string, types?: CardType[]): Promise<CardRow[]> {
  const asked = inQuiz(bookId ? await termIdsForBook(bookId) : null, types)
  return db.cards
    .where('due')
    .above(now.getTime())
    .filter(c => asked(c) && !isNewCard(c))
    .sortBy('due')
}

/** Number of cards "Weiter üben" could ask right now. */
export async function countPractice(bookId?: string, now = new Date(), types?: CardType[]): Promise<number> {
  return (await practiceCards(now, bookId, types)).length
}

/**
 * Due reviews first, then new cards up to the daily limit. With `bookId` only words saved
 * from that book; the learning state and the daily limit for new cards stay shared.
 * With `extra` ("Weiter üben") the rest up to `limit` are learned cards that are not due yet,
 * the ones due soonest (most likely forgotten) first, skipping `exclude` unless nothing else is left.
 * With `types` only cards of these types (the tile quiz: "Englisch → Deutsch").
 */
export async function loadQuizSession(opts: {
  limit: number
  newPerDay: number
  bookId?: string
  now?: Date
  extra?: boolean
  exclude?: Set<string>
  types?: CardType[]
}): Promise<QuizItem[]> {
  const now = opts.now ?? new Date()
  const due = await dueCards(now, opts.bookId, opts.types)
  const startOfDay = new Date(now)
  startOfDay.setHours(0, 0, 0, 0)
  const newToday = await db.reviewLogs
    .where('reviewedAt')
    .aboveOrEqual(startOfDay.getTime())
    .filter(l => l.state === 0)
    .count()
  const newBudget = Math.max(0, opts.newPerDay - newToday)
  const reviews = due.filter(c => !isNewCard(c))
  const fresh = due.filter(isNewCard).slice(0, newBudget)
  const cards = [...reviews, ...fresh].slice(0, opts.limit)
  if (opts.extra && cards.length < opts.limit) {
    const pool = await practiceCards(now, opts.bookId, opts.types)
    const exclude = opts.exclude
    const others = exclude ? pool.filter(c => !exclude.has(c.id)) : pool
    cards.push(...(others.length ? others : pool).slice(0, opts.limit - cards.length))
  }
  const items: QuizItem[] = []
  for (const card of cards) {
    const term = await db.terms.get(card.termId)
    if (!term) continue
    const all = await db.contexts.where('termId').equals(card.termId).toArray()
    // in a book's quiz, show a sentence from that book
    const fromBook = opts.bookId ? all.filter(c => c.bookId === opts.bookId) : []
    const contexts = fromBook.length ? fromBook : all
    const context = contexts.length ? contexts[Math.floor(Math.random() * contexts.length)] : undefined
    items.push({ card, term, context, form: translatedForm(term, all) })
  }
  // don't show two cards of the same word back to back if avoidable
  return spreadSiblings(items)
}

function spreadSiblings(items: QuizItem[]): QuizItem[] {
  const out: QuizItem[] = []
  const rest = [...items]
  while (rest.length) {
    const prev = out[out.length - 1]
    const i = rest.findIndex(x => x.term.id !== prev?.term.id)
    out.push(...rest.splice(i < 0 ? 0 : i, 1))
  }
  return out
}

export async function countDue(now = new Date(), bookId?: string, types?: CardType[]): Promise<number> {
  const asked = inQuiz(bookId ? await termIdsForBook(bookId) : null, types)
  return db.cards.where('due').belowOrEqual(now.getTime()).filter(asked).count()
}

/** Quiz statistics of one word over all its cards. */
export async function termStats(termId: string): Promise<TermStats> {
  return summarizeReviews(await db.reviewLogs.where('termId').equals(termId).toArray())
}

/** What `undoReview` needs to take an answer back. */
export interface ReviewUndo {
  /** the card as it was before the answer */
  card: CardRow
  logId: number
  /** the word's status before the answer, if the answer changed it */
  status?: number
}

/** Applies a rating, logs it and updates the word's learning status. */
export async function recordReview(
  card: CardRow,
  rating: Grade,
  opts: { now?: Date; answerMs?: number; via?: ReviewLogRow['via'] } = {},
) {
  const now = opts.now ?? new Date()
  const { next, log } = review(card.fsrs, rating, now)
  const undo = await db.transaction('rw', db.cards, db.reviewLogs, db.terms, async (): Promise<ReviewUndo> => {
    const before = (await db.cards.get(card.id)) ?? card
    await db.cards.update(card.id, { fsrs: next, due: next.due.getTime() })
    const logId = await db.reviewLogs.add({
      cardId: card.id,
      termId: card.termId,
      cardType: card.type,
      rating: log.rating,
      state: log.state,
      reviewedAt: now.getTime(),
      scheduledDays: next.scheduled_days,
      stability: next.stability,
      difficulty: next.difficulty,
      answerMs: opts.answerMs,
      ...(opts.via ? { via: opts.via } : {}),
    })
    // ++id: the key is always set
    const undo: ReviewUndo = { card: before, logId: logId as number }
    const term = await db.terms.get(card.termId)
    if (term && term.status !== STATUS_IGNORED) {
      const siblings = await db.cards.where('termId').equals(card.termId).toArray()
      const minStability = Math.min(...siblings.map(c => (c.id === card.id ? next.stability : c.fsrs.stability)))
      const status = statusFromStability(minStability)
      if (status !== term.status) undo.status = term.status
      // updatedAt: a sync between devices keeps the word that was reviewed last
      await db.terms.update(card.termId, { status, updatedAt: now.getTime() })
    }
    return undo
  })
  return { next, undo }
}

/**
 * Takes an answer back (the tile quiz's "Rückgängig"): the card's learning state, the log entry
 * and the word's status return to how they were. Only before the next Drive sync, which would
 * otherwise bring the answer back from the other side.
 */
export async function undoReview(u: ReviewUndo, now = new Date()) {
  await db.transaction('rw', db.cards, db.reviewLogs, db.terms, async () => {
    await db.cards.put(u.card)
    await db.reviewLogs.delete(u.logId)
    const term = await db.terms.get(u.card.termId)
    if (!term) return
    const status = u.status !== undefined && term.status !== STATUS_IGNORED ? { status: u.status } : {}
    // updatedAt: the word changed (again), the sync has to see that
    await db.terms.update(term.id, { ...status, updatedAt: now.getTime() })
  })
}
