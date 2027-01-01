import Dexie, { type EntityTable } from 'dexie'
import type { Card as FsrsCard } from 'ts-fsrs'

export type BookFormat = 'epub' | 'pdf' | 'mobi' | 'fb2' | 'cbz' | 'other'

export interface Book {
  id: string
  title: string
  author: string
  format: BookFormat
  fileName: string
  file: Blob
  cover?: Blob
  addedAt: number
}

/**
 * Where the user is in a book. In a table of its own, so that a row with a file (Book) is never written
 * again after the import: WebKit (every browser on iPad and iPhone) loses the file when its row is rewritten,
 * after a few page loads the book could not be opened any more (e2e/ipad.spec.ts). Until schema
 * version 3 these fields were part of Book; `getBook` and `allBooks` (repo.ts) still find them there.
 */
export interface ReadingState {
  /** Book.id */
  id: string
  openedAt?: number
  /** foliate-js CFI of the last reading position */
  lastLocation?: string
  /** 0..1 */
  progress?: number
  /** when the reading position last moved; the newer position wins when syncing devices */
  progressAt?: number
}

/** 0 = ignoriert, 1–5 = Lernstufen, 6 = bekannt */
export const STATUS_IGNORED = 0
export const STATUS_KNOWN = 6

export interface DictSense {
  de: string
  pos?: string
}

export interface Term {
  /** normalized lemma, unique */
  id: string
  lemma: string
  /** surface forms seen while reading (lowercase) */
  forms: string[]
  translation: string
  dictSenses: DictSense[]
  pos?: string
  status: number
  tags: string[]
  createdAt: number
  updatedAt: number
  // filled by "Mit Claude anreichern"
  explanationDe?: string
  /** example sentences, one per line (older enrichments: a single sentence) */
  exampleEn?: string
  ipa?: string
  mnemonic?: string
  confusables?: string[]
  enrichedAt?: number
  /** ENRICH_VERSION of the prompt that filled the fields above; missing = 1 */
  enrichVersion?: number
}

/** The word's example sentences from `exampleEn`. */
export function exampleSentences(term: Pick<Term, 'exampleEn'>): string[] {
  return (term.exampleEn ?? '')
    .split('\n')
    .map(s => s.trim())
    .filter(Boolean)
}

export interface Context {
  id?: number
  termId: string
  bookId: string
  bookTitle: string
  /** the word as it appeared in the text, e.g. "went" */
  surface: string
  sentence: string
  cfi?: string
  /** DeepL translation of the word in this sentence */
  translation?: string
  /** saved while DeepL was unreachable; retried later (src/translate/pending.ts) */
  deeplPending?: boolean
  createdAt: number
}

export type CardType = 'en-de' | 'de-en' | 'cloze'
export const CARD_TYPES: CardType[] = ['en-de', 'de-en', 'cloze']

export interface CardRow {
  /** `${termId}|${type}` */
  id: string
  termId: string
  type: CardType
  /** fsrs.due as epoch ms, indexed */
  due: number
  fsrs: FsrsCard
  suspended?: boolean
}

export interface ReviewLogRow {
  id?: number
  cardId: string
  termId: string
  cardType: CardType
  rating: number
  /** FSRS state before the review */
  state: number
  reviewedAt: number
  scheduledDays: number
  stability: number
  difficulty: number
  /** time from showing the card to rating it */
  answerMs?: number
  /** where the answer came from, if not the card quiz (not indexed) */
  via?: 'tiles'
}

export interface TranslationCacheRow {
  key: string
  /** the translation shown last */
  translation: string
  createdAt: number
  /** who translated it; missing in rows from before Gemini could translate (= DeepL). Not indexed: no new version */
  source?: 'deepl' | 'gemini'
  /** the other service's translation of the same text, fetched earlier (not indexed either) */
  other?: string
}

export interface Setting {
  key: string
  value: unknown
}

/**
 * A book file from Google Drive that this device has dealt with: found in a books folder (private edition,
 * src/drive/syncBooks.ts) or picked in Google's picker, here or on another device (public edition,
 * src/drive/pickedBooks.ts, `sourceId` = PICKED_SOURCE).
 */
export interface DriveFileRow {
  /** Google Drive file id */
  id: string
  name: string
  size?: number
  md5?: string
  /** library entry the file was imported as */
  bookId?: string
  /** the books folder it was found in (app folder or one the user added); not indexed, so no new schema version */
  sourceId?: string
  /** dismissed = the book was removed from the library, so it is not downloaded again */
  state: 'imported' | 'dismissed' | 'error'
  error?: string
  updatedAt: number
  /** picked books only: when it was picked (here, or on the device that picked it); not indexed */
  pickedAt?: number
}

/** A deleted word, kept so that syncing with another device does not bring it back. */
export interface Tombstone {
  /** the deleted term's id */
  id: string
  at: number
}

export const HIGHLIGHT_COLORS = ['yellow', 'green', 'blue', 'pink'] as const
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number]

/** A passage marked in a book (src/reader/highlights.ts). */
export interface Highlight {
  /** random, not crypto.randomUUID (missing over plain http in the LAN) */
  id: string
  bookId: string
  bookTitle: string
  /** foliate section index (PDF: page) */
  section: number
  /** offsets in buildBlockText(doc.body).text of that section */
  start: number
  end: number
  text: string
  /** only for jumping there, like Context.cfi */
  cfi?: string
  color: HighlightColor
  note?: string
  createdAt: number
  updatedAt: number
  /** soft delete, so that syncing with another device does not bring it back */
  deleted?: boolean
}

export class AppDB extends Dexie {
  books!: EntityTable<Book, 'id'>
  terms!: EntityTable<Term, 'id'>
  contexts!: EntityTable<Context, 'id'>
  cards!: EntityTable<CardRow, 'id'>
  reviewLogs!: EntityTable<ReviewLogRow, 'id'>
  translationCache!: EntityTable<TranslationCacheRow, 'key'>
  settings!: EntityTable<Setting, 'key'>
  driveFiles!: EntityTable<DriveFileRow, 'id'>
  tombstones!: EntityTable<Tombstone, 'id'>
  highlights!: EntityTable<Highlight, 'id'>
  readingStates!: EntityTable<ReadingState, 'id'>

  constructor(name = 'vokabel-reader') {
    super(name)
    this.version(1).stores({
      books: 'id, addedAt, openedAt',
      terms: 'id, status, createdAt, updatedAt',
      contexts: '++id, termId, bookId, createdAt',
      cards: 'id, termId, due, type',
      reviewLogs: '++id, cardId, termId, reviewedAt',
      translationCache: 'key',
      settings: 'key',
    })
    // Google Drive sync; only new tables, the existing data stays as it is
    this.version(2).stores({
      driveFiles: 'id, bookId, state',
      tombstones: 'id, at',
    })
    // highlights; only a new table
    this.version(3).stores({
      highlights: 'id, bookId, updatedAt',
    })
    // reading positions apart from the book files (ReadingState); only a new table: the old fields stay in
    // `books` and are copied over at the next change, an upgrade would have to rewrite the rows with the files
    this.version(4).stores({
      readingStates: 'id',
    })
  }
}

export const db = new AppDB()
