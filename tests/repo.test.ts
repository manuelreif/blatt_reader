import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  addCardTypes,
  applyContextTranslation,
  booksWithWords,
  countDue,
  countPractice,
  deleteTerm,
  loadQuizSession,
  nextDueAt,
  quizBooks,
  recordReview,
  saveLookup,
  setTermStatus,
  termStats,
  undoReview,
} from '../src/db/repo'
import { db, STATUS_IGNORED } from '../src/db/schema'
import { Rating, type Grade } from '../src/quiz/scheduler'

const book = { id: 'b1', title: 'Testbuch' }
const base = {
  lemma: 'estimator',
  surface: 'estimators',
  sentence: 'The estimators were biased.',
  translation: 'Schätzer',
  dictSenses: [{ de: 'Schätzfunktion {f} [statist.]', pos: 'noun' }],
  pos: 'noun',
  book,
  cardTypes: ['en-de', 'cloze'] as ('en-de' | 'cloze')[],
}

beforeEach(async () => {
  await Promise.all(db.tables.map(t => t.clear()))
})

describe('saveLookup', () => {
  it('creates term, context and cards for a new word', async () => {
    const r = await saveLookup(base)
    expect(r.isNew).toBe(true)
    expect(await db.terms.get('estimator')).toMatchObject({ lemma: 'estimator', forms: ['estimators'], translation: 'Schätzer', status: 1 })
    expect(await db.contexts.count()).toBe(1)
    expect((await db.cards.toArray()).map(c => c.id).sort()).toEqual(['estimator|cloze', 'estimator|en-de'])
  })

  it('adds only a new context when the word is looked up again', async () => {
    await saveLookup(base)
    const again = await saveLookup({ ...base, surface: 'estimator', sentence: 'An estimator maps data to a number.', translation: 'Schätzfunktion' })
    expect(again).toMatchObject({ isNew: false, contextAdded: true })
    const term = await db.terms.get('estimator')
    expect(term?.translation).toBe('Schätzer') // first translation is kept
    expect(term?.forms).toEqual(['estimators', 'estimator'])
    expect(await db.contexts.count()).toBe(2)
    expect(await db.cards.count()).toBe(2)
  })

  it('does not duplicate the same sentence', async () => {
    await saveLookup(base)
    const again = await saveLookup(base)
    expect(again.contextAdded).toBe(false)
    expect(await db.contexts.count()).toBe(1)
  })

  it('creates no cards for ignored words', async () => {
    await saveLookup({ ...base, lemma: 'Holmes', surface: 'Holmes', status: STATUS_IGNORED })
    expect(await db.cards.count()).toBe(0)
  })

  it('falls back to the dictionary when DeepL gave nothing', async () => {
    await saveLookup({ ...base, translation: undefined })
    expect((await db.terms.get('estimator'))?.translation).toBe('Schätzfunktion {f} [statist.]')
  })
})

describe('applyContextTranslation', () => {
  const fromDictionary = { ...base, translation: 'Schätzfunktion', dictSenses: [{ de: 'Schätzfunktion {f}' }] }

  it('replaces the dictionary fallback saved with the context', async () => {
    await saveLookup(fromDictionary)
    expect(await applyContextTranslation({ termId: 'estimator', sentence: base.sentence }, 'Schätzer')).toBe(true)
    expect((await db.terms.get('estimator'))?.translation).toBe('Schätzer')
    expect((await db.contexts.where('termId').equals('estimator').first())?.translation).toBe('Schätzer')
  })

  it('keeps a translation typed later, and ignores unknown contexts', async () => {
    await saveLookup(fromDictionary)
    await db.terms.update('estimator', { translation: 'Schätzwert' })
    await applyContextTranslation({ termId: 'estimator', sentence: base.sentence }, 'Schätzer')
    expect((await db.terms.get('estimator'))?.translation).toBe('Schätzwert')
    expect((await db.contexts.where('termId').equals('estimator').first())?.translation).toBe('Schätzer')
    expect(await applyContextTranslation({ termId: 'estimator', sentence: 'Another sentence.' }, 'x')).toBe(false)
  })

  it('with onlyIfPending, leaves contexts alone that wait for nothing', async () => {
    await saveLookup(fromDictionary)
    const ctx = (await db.contexts.where('termId').equals('estimator').first())!
    expect(await applyContextTranslation({ id: ctx.id! }, 'Schätzer', { onlyIfPending: true })).toBe(false)
    expect((await db.terms.get('estimator'))?.translation).toBe('Schätzfunktion')
  })
})

describe('quiz', () => {
  it('serves new cards up to the daily limit and records reviews', async () => {
    const now = new Date()
    await saveLookup({ ...base, now: now.getTime() - 1000 })
    expect(await countDue()).toBe(2)
    const session = await loadQuizSession({ limit: 20, newPerDay: 1 })
    expect(session).toHaveLength(1)
    expect(session[0].context?.sentence).toBe(base.sentence)

    await recordReview(session[0].card, Rating.Good as Grade)
    expect(await db.reviewLogs.count()).toBe(1)
    const card = await db.cards.get(session[0].card.id)
    expect(card!.due).toBeGreaterThan(now.getTime())
    // the daily budget for new cards is used up
    expect(await loadQuizSession({ limit: 20, newPerDay: 1 })).toHaveLength(0)
  })

  it('asks the form from the text when the translation belongs to it, not to the lemma', async () => {
    await saveLookup({ ...base, lemma: 'grab', surface: 'grabbed', sentence: 'She grabbed her coat.', translation: 'schnappte' })
    await saveLookup({ ...base, lemma: 'coat', surface: 'coat', sentence: 'She grabbed her coat.', translation: 'Mantel' })
    const items = await loadQuizSession({ limit: 20, newPerDay: 20 })
    expect(items.find(i => i.term.id === 'grab')?.form).toBe('grabbed')
    expect(items.find(i => i.term.id === 'coat')?.form).toBeUndefined()
  })

  it('suspends cards of ignored words and deletes everything with the word', async () => {
    await saveLookup(base)
    await setTermStatus('estimator', STATUS_IGNORED, base.cardTypes)
    expect(await countDue()).toBe(0)
    await deleteTerm('estimator')
    expect(await db.terms.count()).toBe(0)
    expect(await db.contexts.count()).toBe(0)
    expect(await db.cards.count()).toBe(0)
  })
})

describe('addCardTypes', () => {
  it('gives the words in the quiz the missing cards and leaves ignored words out', async () => {
    await saveLookup({ ...base, cardTypes: ['en-de'] })
    await saveLookup({ ...base, lemma: 'bias', surface: 'bias', sentence: 'A bias.', cardTypes: ['en-de'] })
    await setTermStatus('bias', STATUS_IGNORED, ['en-de'])
    await addCardTypes(['en-de', 'de-en'])
    expect((await db.cards.toArray()).map(c => c.id).sort()).toEqual(['bias|en-de', 'estimator|de-en', 'estimator|en-de'])
    expect(await countDue(new Date(), undefined, ['de-en'])).toBe(1)
  })
})

describe('quiz per book', () => {
  const other = { id: 'b2', title: 'Zweites Buch' }
  const t0 = Date.now() - 10_000

  async function twoBooks() {
    await saveLookup({ ...base, now: t0 })
    await saveLookup({ ...base, lemma: 'variance', surface: 'variance', sentence: 'The variance was large.', book: other, now: t0 + 1 })
    // read in both books
    await saveLookup({ ...base, lemma: 'mean', surface: 'mean', sentence: 'The mean moved.', now: t0 + 2 })
    await saveLookup({ ...base, lemma: 'mean', surface: 'mean', sentence: 'We report the mean.', book: other, now: t0 + 3 })
  }

  it('asks only the words saved from the chosen book', async () => {
    await twoBooks()
    const b1 = await loadQuizSession({ limit: 20, newPerDay: 20, bookId: 'b1' })
    expect(new Set(b1.map(i => i.term.id))).toEqual(new Set(['estimator', 'mean']))
    const b2 = await loadQuizSession({ limit: 20, newPerDay: 20, bookId: 'b2' })
    expect(new Set(b2.map(i => i.term.id))).toEqual(new Set(['variance', 'mean']))
    // the sentence comes from the chosen book
    expect(b2.filter(i => i.term.id === 'mean').every(i => i.context?.bookId === 'b2')).toBe(true)
    expect(await loadQuizSession({ limit: 20, newPerDay: 20 })).toHaveLength(6)
    expect(await loadQuizSession({ limit: 20, newPerDay: 20, bookId: 'nope' })).toHaveLength(0)
    expect(await countDue(new Date(), 'b2')).toBe(4)
  })

  it('shares the learning state and the daily limit between the quizzes', async () => {
    await twoBooks()
    const b1 = await loadQuizSession({ limit: 20, newPerDay: 3, bookId: 'b1' })
    expect(b1).toHaveLength(3)
    for (const i of b1) await recordReview(i.card, Rating.Good as Grade)
    // the daily limit is used up, also for the other book
    expect(await loadQuizSession({ limit: 20, newPerDay: 3, bookId: 'b2' })).toHaveLength(0)
    // a card of "mean" learned through book 1 is no longer due in book 2
    const b2 = await loadQuizSession({ limit: 20, newPerDay: 20, bookId: 'b2' })
    const learned = new Set(b1.map(i => i.card.id))
    expect(b2.some(i => learned.has(i.card.id))).toBe(false)
  })

  it('lists the books with their due cards and the next due date', async () => {
    await twoBooks()
    await saveLookup({ ...base, lemma: 'Holmes', surface: 'Holmes', sentence: 'Holmes smiled.', book: { id: 'b3', title: 'Nur Namen' }, status: STATUS_IGNORED, now: t0 + 4 })
    expect((await booksWithWords()).map(b => b.bookId)).toEqual(['b3', 'b2', 'b1'])
    expect(await quizBooks()).toEqual([
      { bookId: 'b2', title: 'Zweites Buch', terms: 2, due: 4 },
      { bookId: 'b1', title: 'Testbuch', terms: 2, due: 4 },
    ])
    for (const i of await loadQuizSession({ limit: 20, newPerDay: 20, bookId: 'b2' })) await recordReview(i.card, Rating.Easy as Grade)
    expect((await quizBooks()).find(b => b.bookId === 'b2')?.due).toBe(0)
    expect((await quizBooks()).find(b => b.bookId === 'b1')?.due).toBe(2)
    expect(await nextDueAt('b2')).toBeGreaterThan(Date.now())
    expect(await nextDueAt('b1')).toBeLessThanOrEqual(Date.now())
    expect(await nextDueAt('b3')).toBeNull()
  })
})

describe('quiz without end', () => {
  const t0 = Date.now() - 10_000
  const words = ['alpha', 'beta', 'gamma', 'delta']

  async function save(lemma: string, i: number, bookRef = { id: 'b1', title: 'Testbuch' }) {
    await saveLookup({ ...base, lemma, surface: lemma, sentence: `The ${lemma} was here.`, book: bookRef, cardTypes: ['en-de'], now: t0 + i })
  }

  it('loads the due cards beyond the batch size in the next call', async () => {
    for (const [i, w] of words.entries()) await save(w, i)
    const first = await loadQuizSession({ limit: 3, newPerDay: 20 })
    expect(first).toHaveLength(3)
    for (const i of first) await recordReview(i.card, Rating.Good as Grade)
    const second = await loadQuizSession({ limit: 3, newPerDay: 20 })
    expect(second.map(i => i.term.id)).toEqual(['delta'])
  })

  it('"Weiter üben" asks learned cards that are not due, the soonest due first', async () => {
    for (const [i, w] of words.entries()) await save(w, i)
    await save('variance', 9, { id: 'b2', title: 'Zweites Buch' })
    const now = new Date()
    // alpha: good, beta: easy (due later), gamma: suspended, delta and variance stay new
    const card = async (w: string) => (await db.cards.get(`${w}|en-de`))!
    await recordReview(await card('alpha'), Rating.Good as Grade, { now })
    await recordReview(await card('beta'), Rating.Easy as Grade, { now })
    await recordReview(await card('gamma'), Rating.Good as Grade, { now })
    await setTermStatus('gamma', STATUS_IGNORED, ['en-de'])
    expect(await countPractice()).toBe(2)
    expect(await countPractice('b2')).toBe(0)

    // the daily limit for new cards is used up, so only the learned cards come
    const later = new Date(now.getTime() + 1000)
    const opts = { limit: 20, newPerDay: 3, now: later }
    expect(await loadQuizSession(opts)).toHaveLength(0)
    const practice = await loadQuizSession({ ...opts, extra: true })
    expect(practice.map(i => i.term.id)).toEqual(['alpha', 'beta'])
    // the cards just asked wait, unless nothing else is left
    expect((await loadQuizSession({ ...opts, extra: true, exclude: new Set(['alpha|en-de']) })).map(i => i.term.id)).toEqual(['beta'])
    expect(await loadQuizSession({ ...opts, extra: true, exclude: new Set(['alpha|en-de', 'beta|en-de']) })).toHaveLength(2)
    // book filter
    expect(await loadQuizSession({ ...opts, extra: true, bookId: 'b2' })).toHaveLength(0)
  })

  it('fills up with practice only after the due and new cards', async () => {
    for (const [i, w] of words.entries()) await save(w, i)
    await recordReview((await db.cards.get('alpha|en-de'))!, Rating.Good as Grade)
    const s = await loadQuizSession({ limit: 20, newPerDay: 20, extra: true, now: new Date(Date.now() + 1000) })
    expect(s.map(i => i.term.id).slice(-1)).toEqual(['alpha'])
    expect(s).toHaveLength(4)
  })

  it('counts the answers of a word over all its cards and days', async () => {
    await saveLookup(base)
    expect(await termStats('estimator')).toMatchObject({ total: 0, correct: 0, wrong: 0, days: 0 })
    const day1 = new Date(2026, 10, 20, 23, 50)
    const day2 = new Date(2026, 10, 21, 0, 10)
    let en = (await db.cards.get('estimator|en-de'))!
    await recordReview(en, Rating.Again as Grade, { now: day1 })
    en = (await db.cards.get('estimator|en-de'))!
    await recordReview(en, Rating.Hard as Grade, { now: new Date(day1.getTime() + 60_000) })
    await recordReview((await db.cards.get('estimator|cloze'))!, Rating.Good as Grade, { now: day2 })
    expect(await termStats('estimator')).toEqual({ total: 3, correct: 2, wrong: 1, days: 2, lastAt: day2.getTime() })
  })
})

describe('tile quiz', () => {
  const t0 = Date.now() - 10_000

  it('asks only the chosen card types and counts them apart', async () => {
    await saveLookup({ ...base, now: t0 })
    await saveLookup({ ...base, lemma: 'variance', surface: 'variance', sentence: 'The variance was high.', cardTypes: ['cloze'], now: t0 + 1 })
    const tiles = await loadQuizSession({ limit: 20, newPerDay: 20, types: ['en-de'] })
    expect(tiles.map(i => i.card.id)).toEqual(['estimator|en-de'])
    expect(await countDue(new Date(), undefined, ['en-de'])).toBe(1)
    expect(await countDue()).toBe(3)
    expect((await quizBooks(new Date(), ['en-de']))[0]).toMatchObject({ terms: 1, due: 1 })

    await recordReview(tiles[0].card, Rating.Good as Grade, { via: 'tiles' })
    expect(await countDue(new Date(), undefined, ['en-de'])).toBe(0)
    expect(await countPractice(undefined, new Date(), ['en-de'])).toBe(1)
    expect(await countPractice(undefined, new Date(), ['cloze'])).toBe(0)
    expect(await nextDueAt(undefined, ['en-de'])).toBe((await db.cards.get('estimator|en-de'))!.due)
    expect((await db.reviewLogs.toArray())[0].via).toBe('tiles')
  })

  it('takes an answer back: card, log and status as before, the word marked as changed', async () => {
    await saveLookup({ ...base, cardTypes: ['en-de'], now: t0 })
    const now = new Date()
    // a few good answers first, so that "Falsch" lowers the status
    for (let i = 0; i < 3; i++) {
      const card = (await db.cards.get('estimator|en-de'))!
      await recordReview(card, Rating.Good as Grade, { now: new Date(now.getTime() + i * 30 * 86_400_000) })
    }
    const before = (await db.cards.get('estimator|en-de'))!
    const termBefore = (await db.terms.get('estimator'))!
    const statsBefore = await termStats('estimator')

    const at = new Date(now.getTime() + 200 * 86_400_000)
    const { undo } = await recordReview(before, Rating.Again as Grade, { now: at, via: 'tiles' })
    expect((await db.terms.get('estimator'))!.status).not.toBe(termBefore.status)
    expect(undo.status).toBe(termBefore.status)

    const later = new Date(at.getTime() + 5000)
    await undoReview(undo, later)
    expect(await db.cards.get('estimator|en-de')).toEqual(before)
    expect(await termStats('estimator')).toEqual(statsBefore)
    expect(await db.terms.get('estimator')).toMatchObject({ status: termBefore.status, updatedAt: later.getTime() })
  })
})
