// Google's file picker for the public edition (features.driveMode === 'picker', src/edition.ts).
// The app only holds the scope drive.file: it sees exactly the files the user picks in Google's own
// window, no folders and nothing else. No folder sync, no 100-user cap, no "unverified app" screen
// (docs/veroeffentlichen.md, "Google Drive: kleiner Schlüssel und Generalschlüssel").
//
// Flow, started by a tap in the library: token (popup only if the last one expired) → picker →
// download every picked book with that token → importBook. Afterwards the books live on the device
// like any imported file. A driveFiles row (sourceId PICKED_SOURCE) remembers the pick: with the
// Drive sync switched on, the book follows to the user's other devices (pickedBooks.ts).
import { db, type Book } from '../db/schema'
import { formatOf, importBook } from '../library/importBook'
import { DriveError, driveClient, type DriveClient } from './driveApi'
import { getDriveState, syncAgain } from './driveSync'
import { DriveAuthError, forgetToken, googleApiKey, googleAppId, googleUsedHere, requestToken, storedToken } from './googleAuth'
import { PICKED_SOURCE } from './pickedBooks'
import { enoughSpace } from './syncBooks'

export const GAPI_URL = 'https://apis.google.com/js/api.js'

/**
 * What the picker lists: EPUB, PDF and the other formats the reader opens. Drive files with another type
 * (e.g. an EPUB stored as application/octet-stream) stay hidden; such a file can still be opened from the
 * device with "+ Buch öffnen".
 */
export const BOOK_MIME_TYPES = [
  'application/epub+zip',
  'application/pdf',
  'application/x-mobipocket-ebook',
  'application/vnd.amazon.ebook',
  'application/x-fictionbook+xml',
  'application/x-zip-compressed-fb2',
  'application/vnd.comicbook+zip',
  'application/x-cbz',
]

/** A picked file, as the picker reports it. */
export interface PickedDoc {
  id: string
  name: string
  mimeType: string
  sizeBytes?: number
}

// The parts of google.picker the app uses (https://developers.google.com/drive/picker/reference).
interface DocsView {
  setMimeTypes(types: string): DocsView
  setIncludeFolders(include: boolean): DocsView
  setSelectFolderEnabled(enabled: boolean): DocsView
  setMode(mode: string): DocsView
}
interface PickerBuilder {
  addView(view: DocsView): PickerBuilder
  enableFeature(feature: string): PickerBuilder
  setOAuthToken(token: string): PickerBuilder
  setDeveloperKey(key: string): PickerBuilder
  setAppId(id: string): PickerBuilder
  setLocale(locale: string): PickerBuilder
  setTitle(title: string): PickerBuilder
  setOrigin(origin: string): PickerBuilder
  setCallback(callback: (data: Record<string, unknown>) => void): PickerBuilder
  build(): { setVisible(visible: boolean): void }
}
export interface PickerApi {
  DocsView: new (viewId?: string) => DocsView
  PickerBuilder: new () => PickerBuilder
  ViewId: { DOCS: string }
  DocsViewMode: { LIST: string }
  Feature: { MULTISELECT_ENABLED: string }
  Action: { PICKED: string; CANCEL: string }
  Response: { ACTION: string; DOCUMENTS: string }
  Document: { ID: string; NAME: string; MIME_TYPE: string; SIZE_BYTES: string }
}

interface Gapi {
  load(name: string, config: { callback: () => void; onerror?: () => void; timeout?: number; ontimeout?: () => void }): void
}

declare global {
  interface Window {
    gapi?: Gapi
  }
}

/**
 * The picker's answer: the picked files, [] for "cancelled", null for anything else (the picker also
 * reports "loaded" and the like).
 */
export function pickedDocs(data: Record<string, unknown>, api: Pick<PickerApi, 'Action' | 'Response' | 'Document'>): PickedDoc[] | null {
  const action = data[api.Response.ACTION]
  if (action === api.Action.CANCEL) return []
  if (action !== api.Action.PICKED) return null
  const docs = (data[api.Response.DOCUMENTS] ?? []) as Record<string, unknown>[]
  return docs
    .map(d => ({
      id: String(d[api.Document.ID] ?? ''),
      name: String(d[api.Document.NAME] ?? ''),
      mimeType: String(d[api.Document.MIME_TYPE] ?? ''),
      sizeBytes: Number(d[api.Document.SIZE_BYTES]) || undefined,
    }))
    .filter(d => d.id)
}

let loader: Promise<PickerApi> | null = null

/** Loads Google's script loader and the picker once. Called early where Google is in use (preloadPicker), so a tap opens it quickly. */
function loadPicker(): Promise<PickerApi> {
  loader ??= new Promise<PickerApi>((resolve, reject) => {
    const fail = () => reject(new DriveAuthError('Googles Auswahlfenster konnte nicht geladen werden (offline?)'))
    const loadPickerModule = () =>
      window.gapi!.load('picker', {
        callback: () => (window.google?.picker ? resolve(window.google.picker as PickerApi) : fail()),
        onerror: fail,
        timeout: 15_000,
        ontimeout: fail,
      })
    if (window.gapi) return loadPickerModule()
    const script = document.createElement('script')
    script.src = GAPI_URL
    script.async = true
    script.onload = () => (window.gapi ? loadPickerModule() : fail())
    script.onerror = fail
    document.head.append(script)
  }).catch(e => {
    // try again with a fresh script next time (e.g. once back online)
    loader = null
    document.querySelectorAll(`script[src="${GAPI_URL}"]`).forEach(s => s.remove())
    throw e
  })
  return loader
}

/** Loads the picker ahead of a tap, but only once the user signed in to Google on this device (see preloadGis). */
export function preloadPicker(force = false) {
  if (force || googleUsedHere()) void loadPicker().catch(() => {})
}

/** Shows Google's picker; resolves with the picked files, [] if the user closes it. */
async function openPicker(token: string): Promise<PickedDoc[]> {
  const api = await loadPicker()
  return new Promise<PickedDoc[]>(resolve => {
    const view = new api.DocsView(api.ViewId.DOCS)
      .setMimeTypes(BOOK_MIME_TYPES.join(','))
      .setIncludeFolders(true)
      .setSelectFolderEnabled(false)
    // a list fits a phone better than the grid of thumbnails
    if (window.matchMedia?.('(max-width: 700px)').matches) view.setMode(api.DocsViewMode.LIST)
    new api.PickerBuilder()
      .addView(view)
      .enableFeature(api.Feature.MULTISELECT_ENABLED)
      .setOAuthToken(token)
      .setDeveloperKey(googleApiKey())
      .setAppId(googleAppId())
      .setLocale('de')
      .setTitle('Bücher aus Google Drive holen')
      .setOrigin(window.location.origin)
      .setCallback(data => {
        const docs = pickedDocs(data, api)
        if (docs) resolve(docs)
      })
      .build()
      .setVisible(true)
  })
}

export interface PickProgress {
  done: number
  total: number
  /** the book being downloaded */
  name?: string
}

export interface PickResult {
  books: Book[]
  failed: number
  /** message of the last failure */
  lastError?: string
}

/** Downloads the picked files and imports them; one failure does not stop the others. */
export async function importPicked(
  docs: PickedDoc[],
  drive: DriveClient,
  opts: { importFn?: (file: File) => Promise<Book>; hasSpace?: (bytes: number) => Promise<boolean>; onProgress?: (p: PickProgress) => void } = {},
): Promise<PickResult> {
  const { importFn = importBook, hasSpace = enoughSpace, onProgress } = opts
  const result: PickResult = { books: [], failed: 0 }
  const fail = (message: string) => {
    result.failed++
    result.lastError = message
  }
  for (const [i, doc] of docs.entries()) {
    onProgress?.({ done: i, total: docs.length, name: doc.name })
    if (formatOf(doc.name) === 'other') {
      fail(`„${doc.name}“ ist kein Buch, das die App öffnen kann (EPUB, PDF, MOBI, FB2, CBZ)`)
      continue
    }
    if (doc.sizeBytes && !(await hasSpace(doc.sizeBytes))) {
      fail(`Nicht genug Speicherplatz für „${doc.name}“`)
      continue
    }
    let blob: Blob
    try {
      blob = await drive.download(doc.id)
    } catch (e) {
      // offline or logged out: the rest would fail the same way
      if (!(e instanceof DriveError) || e.status === 0 || e.reconnect) throw e
      fail(`„${doc.name}“: ${e.message}`)
      continue
    }
    let book: Book
    try {
      book = await importFn(new File([blob], doc.name, { type: blob.type || doc.mimeType }))
    } catch (e) {
      fail(`„${doc.name}“ konnte nicht geöffnet werden: ${(e as Error).message}`)
      continue
    }
    result.books.push(book)
    // picked (again): the Drive sync takes it to the other devices, also a book removed before
    const now = Date.now()
    await db.driveFiles.put({
      id: doc.id,
      name: doc.name,
      size: doc.sizeBytes,
      bookId: book.id,
      sourceId: PICKED_SOURCE,
      state: 'imported',
      pickedAt: now,
      updatedAt: now,
    })
  }
  onProgress?.({ done: docs.length, total: docs.length })
  return result
}

/**
 * The whole flow behind "Aus Google Drive". Must start right in the tap's handler: without a valid
 * token it opens Google's login popup, which browsers only allow during a user gesture.
 */
export async function importFromDrive(onProgress?: (p: PickProgress) => void): Promise<PickResult> {
  // first use: the picker loads while Google asks for the account (no user gesture needed for it)
  preloadPicker(true)
  const token = storedToken() ?? (await requestToken('pick'))
  const docs = await openPicker(token)
  if (!docs.length) return { books: [], failed: 0 }
  try {
    const result = await importPicked(docs, driveClient(token), { onProgress })
    // the token is fresh: the other devices learn about the new books right away (a sync running now
    // has read the list already)
    if (result.books.length && (await getDriveState()).connected) void syncAgain()
    return result
  } catch (e) {
    if (e instanceof DriveError && e.reconnect) {
      forgetToken()
      throw new DriveAuthError('Die Google-Anmeldung ist abgelaufen. Bitte noch einmal auf „Aus Google Drive“ tippen.')
    }
    throw e
  }
}
