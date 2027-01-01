// Downloads every new book file from the Google Drive books folders into the library.
// After the download the book lives in IndexedDB like any imported file: readable
// offline and independent of Drive. Files the user removed from the library are
// remembered as "dismissed" and not downloaded again. A book whose file the browser lost is
// downloaded again (isLost), its marks and reading position stay.
import { db, type Book, type DriveFileRow } from '../db/schema'
import { fileReadable, formatOf, importBook } from '../library/importBook'
import { DriveError, sizeOf, type DriveClient, type DriveFile } from './driveApi'

export interface BookSyncProgress {
  done: number
  total: number
  /** the book being downloaded */
  name?: string
  /** the books folder being searched */
  folder?: string
}

export interface BookSyncResult {
  imported: number
  failed: number
  /** books that were there, but without a readable file, and have it again */
  repaired?: number
  /** message of the last failure */
  lastError?: string
  /** books folders that could not be searched: folder id → message */
  folderErrors?: Record<string, string>
}

/** A books folder to search: the app folder or one the user added. */
export interface BookFolder {
  id: string
  name: string
}

/** EPUB, PDF and the other formats the reader opens; no Google Docs, shortcuts or other files. */
export const isBookFile = (f: DriveFile) => !f.mimeType.startsWith('application/vnd.google-apps.') && formatOf(f.name) !== 'other'

export async function enoughSpace(bytes: number): Promise<boolean> {
  const e = await navigator.storage?.estimate?.().catch(() => undefined)
  if (!e?.quota || e.usage === undefined) return true
  return e.quota - e.usage > bytes * 1.2 + 20e6
}

/** offline or logged out: the whole sync stops, the next one tries again */
export const stopsSync = (e: unknown) => !(e instanceof DriveError) || e.status === 0 || e.reconnect

/** A Drive file to download into the library, and what its driveFiles row records. */
export interface BookDownload {
  id: string
  name: string
  mimeType?: string
  size?: number
  md5?: string
  sourceId?: string
  pickedAt?: number
}

/** true: the library has no readable file for this book (see fileReadable). */
export async function bookLost(bookId: string): Promise<boolean> {
  const book = await db.books.get(bookId)
  return !book || !(await fileReadable(book.file))
}

/** A Drive file that was downloaded and whose book is not readable any more; never one the user removed. */
export const isLost = async (row: DriveFileRow): Promise<boolean> =>
  row.state === 'imported' && !!row.bookId && (await bookLost(row.bookId))

/**
 * Downloads one book, imports it and notes the outcome in driveFiles. Returns null on success, else the
 * message for the user; throws when the whole sync must stop (offline, logged out). Without space or
 * after a failed download no row is written, so the next sync tries again; `rememberMissing` writes an
 * error row for a file that is gone (404) or no longer shared (403), so it is not asked for again and again.
 * `repair`: the book is in the library without its file; after any failure its row stays, so that the next
 * sync or a tap in the reader can try again.
 */
export async function downloadBook(
  drive: DriveClient,
  f: BookDownload,
  opts: { importFn?: (file: File) => Promise<Book>; hasSpace?: (bytes: number) => Promise<boolean>; rememberMissing?: boolean; repair?: boolean } = {},
): Promise<string | null> {
  const { importFn = importBook, hasSpace = enoughSpace } = opts
  const { id, name, size, md5, sourceId, pickedAt } = f
  const row = { id, name, size, md5, sourceId, updatedAt: Date.now(), ...(pickedAt !== undefined && { pickedAt }) }
  if (size && !(await hasSpace(size))) return `Nicht genug Speicherplatz für „${name}“`
  let blob: Blob
  try {
    blob = await drive.download(id)
  } catch (e) {
    if (stopsSync(e)) throw e
    const message = (e as Error).message
    if (opts.rememberMissing && !opts.repair && e instanceof DriveError && (e.status === 404 || e.status === 403))
      await db.driveFiles.put({ ...row, state: 'error', error: message })
    return `„${name}“: ${message}`
  }
  try {
    const book = await importFn(new File([blob], name, { type: blob.type || f.mimeType || '' }))
    await db.driveFiles.put({ ...row, bookId: book.id, state: 'imported' })
    return null
  } catch (e) {
    // not readable as a book: remembered, so it is not downloaded again and again
    if (!opts.repair) await db.driveFiles.put({ ...row, state: 'error', error: (e as Error).message })
    return `„${name}“ konnte nicht geöffnet werden: ${(e as Error).message}`
  }
}

/**
 * Counts a finished download. A repair that brought another book (the file in Drive was changed since) is a
 * new one: the old entry stays as it is, without its file.
 */
export async function countDownload(result: BookSyncResult, error: string | null, lost?: DriveFileRow) {
  if (error) {
    result.failed++
    result.lastError = error
  } else if (lost && (await db.driveFiles.get(lost.id))?.bookId === lost.bookId) result.repaired = (result.repaired ?? 0) + 1
  else result.imported++
}

/** The Drive files this book can be downloaded from again (the same file can lie in two folders). */
export const driveSources = (bookId: string): Promise<DriveFileRow[]> =>
  db.driveFiles.where('bookId').equals(bookId).filter(r => r.state === 'imported').toArray()

/**
 * Downloads a book again whose file the browser lost. Returns the id of the book that came: another one than
 * `bookId` if the file in Drive was changed since. Throws with the message for the user.
 */
export async function restoreBook(
  drive: DriveClient,
  bookId: string,
  opts: { importFn?: (file: File) => Promise<Book>; hasSpace?: (bytes: number) => Promise<boolean> } = {},
): Promise<string> {
  let error = 'Dieses Buch kam nicht aus Google Drive'
  for (const row of await driveSources(bookId)) {
    const failed = await downloadBook(drive, row, { ...opts, repair: true })
    if (!failed) return (await db.driveFiles.get(row.id))!.bookId!
    error = failed
  }
  throw new DriveError(error)
}

export async function syncDriveBooks(opts: {
  drive: DriveClient
  folders: BookFolder[]
  importFn?: (file: File) => Promise<Book>
  onProgress?: (p: BookSyncProgress) => void
  hasSpace?: (bytes: number) => Promise<boolean>
}): Promise<BookSyncResult> {
  const { drive, folders, onProgress, importFn, hasSpace } = opts
  const result: BookSyncResult = { imported: 0, failed: 0 }

  // Book files per folder. A books folder inside another one is searched on its own, so every
  // file belongs to the closest books folder (the library filter shows that one).
  const found = new Map<string, { file: DriveFile; sourceId: string }>()
  for (const folder of folders) {
    onProgress?.({ done: 0, total: 0, folder: folder.name })
    const others = new Set(folders.map(f => f.id).filter(id => id !== folder.id))
    let files: DriveFile[]
    try {
      files = await drive.listFolderTree(folder.id, others)
    } catch (e) {
      if (stopsSync(e)) throw e
      // e.g. no longer shared: the other folders go on
      result.folderErrors = { ...result.folderErrors, [folder.id]: (e as Error).message }
      continue
    }
    for (const file of files) if (isBookFile(file) && !found.has(file.id)) found.set(file.id, { file, sourceId: folder.id })
  }

  const ids = [...found.keys()]
  const rows = await db.driveFiles.bulkGet(ids)
  const todo: { file: DriveFile; sourceId: string; lost?: DriveFileRow }[] = []
  const moved: { key: string; changes: { sourceId: string } }[] = []
  for (const [i, row] of rows.entries()) {
    const entry = found.get(ids[i])!
    if (!row) {
      todo.push(entry)
      continue
    }
    // known file: note where it is now (also fills rows from before there were several folders)
    if (row.sourceId !== entry.sourceId) moved.push({ key: row.id, changes: { sourceId: entry.sourceId } })
    if (await isLost(row)) todo.push({ ...entry, lost: row })
  }
  if (moved.length) await db.driveFiles.bulkUpdate(moved)

  for (const [i, { file: f, sourceId, lost }] of todo.entries()) {
    // the same book from another folder repaired it a moment ago
    if (lost && !(await isLost(lost))) continue
    onProgress?.({ done: i, total: todo.length, name: f.name })
    const error = await downloadBook(
      drive,
      { id: f.id, name: f.name, mimeType: f.mimeType, size: sizeOf(f), md5: f.md5Checksum, sourceId },
      { importFn, hasSpace, repair: !!lost },
    )
    await countDownload(result, error, lost)
  }
  onProgress?.({ done: todo.length, total: todo.length })
  return result
}

/** Books removed from the library or unreadable: count for the settings page. */
export const countSkippedDriveFiles = () => db.driveFiles.where('state').anyOf('dismissed', 'error').count()

/** Lets the next sync download dismissed and failed files again. */
export async function forgetSkippedDriveFiles() {
  await db.driveFiles.where('state').anyOf('dismissed', 'error').delete()
}

/** Books in the library per books folder (folder id → book ids); a book can come from several folders. */
export async function booksBySource(): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>()
  for (const row of await db.driveFiles.where('state').equals('imported').toArray()) {
    if (!row.sourceId || !row.bookId) continue
    let set = out.get(row.sourceId)
    if (!set) out.set(row.sourceId, (set = new Set()))
    set.add(row.bookId)
  }
  return out
}
