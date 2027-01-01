import { useLiveQuery } from 'dexie-react-hooks'
import { db, type CardType, type HighlightColor } from '../db/schema'
import type { ReaderMode } from '../reader/modes'
import { DEFAULT_GEMINI_MODEL } from '../enrich/gemini'
import type { Translator } from '../translate/deepl'

/** when a translation is fetched without a tap on "+ DeepL" / "+ Gemini" (cached translations always show) */
export type DeeplMode = 'manual' | 'fallback' | 'always'

export type QuizStyle = 'cards' | 'tiles'

export interface AppSettings {
  /** sent as X-App-Token to /api/translate */
  appToken: string
  /** this device's own DeepL key, sent as x-deepl-key; empty = the server's key */
  deeplKey: string
  /** this device's own Gemini API key (free tier); empty = no live AI */
  geminiKey: string
  /** Gemini model for "Mit Gemini anreichern" and for translating */
  geminiModel: string
  /** who translates first where both DeepL and Gemini can (`usableTranslators`); otherwise the one that can */
  translator: Translator
  /** manual: only on a tap; fallback: words without a dictionary entry; always: words and passages */
  deeplMode: DeeplMode
  /** save every lookup to the vocabulary without asking */
  autoSave: boolean
  /** underline saved words in the book, colored by learning status (src/reader/vocabMarks.ts) */
  markVocab: boolean
  /** card types created for new words */
  cardTypes: CardType[]
  newCardsPerDay: number
  /** most words per "Mit Claude anreichern" batch (fewer if fewer are open) */
  enrichMax: number
  readerFontScale: number
  /** what a tap in the book does (per device) */
  readerMode: ReaderMode
  /** color for the next mark */
  highlightColor: HighlightColor
  /** library filter by origin (src/library/groups.ts): folder id, 'other' or '' = all books (per device) */
  libraryFilter: string
  /** quiz one card after the other or as tiles to sort (per device) */
  quizStyle: QuizStyle
  /** setup assistant finished or skipped on this device (public edition, src/onboarding/Onboarding.tsx) */
  onboardingDone: boolean
  /** step the setup assistant is on, so it goes on there after installing the app mid-way */
  onboardingStep: number
  /** last backup file downloaded on this device (src/vocab/backupReminder.ts), 0 = never */
  lastBackupAt: number
  /** the library's backup reminder stays away until then ("Später") */
  backupSnoozedUntil: number
  /** iPad, iPhone: the library's hint to put the app on the home screen was closed (src/library/HomeScreenHint.tsx) */
  homeScreenHintOff: boolean
}

export const DEFAULT_SETTINGS: AppSettings = {
  appToken: '',
  deeplKey: '',
  geminiKey: '',
  geminiModel: DEFAULT_GEMINI_MODEL,
  translator: 'deepl',
  deeplMode: 'manual',
  autoSave: false,
  markVocab: false,
  cardTypes: ['en-de', 'cloze'],
  newCardsPerDay: 20,
  enrichMax: 200,
  readerFontScale: 1,
  readerMode: 'translate',
  highlightColor: 'yellow',
  libraryFilter: '',
  quizStyle: 'cards',
  onboardingDone: false,
  onboardingStep: 0,
  lastBackupAt: 0,
  backupSnoozedUntil: 0,
  homeScreenHintOff: false,
}

/**
 * Rows in db.settings that belong to this device only: never part of a backup and
 * never overwritten by one (open enrichment batch, Google Drive connection, reader mode:
 * reading on the tablet, translating on the desktop is fine; own DeepL and Gemini keys: secrets,
 * never written to a backup file or Google Drive; library filter and quiz style: what this device shows;
 * setup assistant: keys and installation are per device, so every device is set up on its own;
 * backup reminder: a backup made on one device says nothing about another's data; hint to the home screen).
 */
export const LOCAL_SETTING_KEYS: ReadonlySet<string> = new Set([
  'enrichBatch',
  'drive',
  'readerMode',
  'deeplKey',
  'geminiKey',
  'libraryFilter',
  'quizStyle',
  'onboardingDone',
  'onboardingStep',
  'lastBackupAt',
  'backupSnoozedUntil',
  'homeScreenHintOff',
])

export async function getSettings(): Promise<AppSettings> {
  const rows = await db.settings.toArray()
  const stored = Object.fromEntries(rows.map(r => [r.key, r.value]))
  return { ...DEFAULT_SETTINGS, ...stored } as AppSettings
}

export async function setSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]) {
  await db.settings.put({ key, value })
}

export function useSettings(): AppSettings {
  return useLiveQuery(getSettings, [], DEFAULT_SETTINGS)
}

/** Like useSettings, but undefined until the stored values are read (for decisions made once, on mount). */
export function useStoredSettings(): AppSettings | undefined {
  return useLiveQuery(getSettings, [])
}
