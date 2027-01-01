// Books picked in Google's picker (public edition) follow to the user's other devices. The list of
// picked Drive files travels in the sync file (field `driveBooks`, see syncVocab.ts); every device
// downloads the active entries it has not dealt with yet. drive.file allows that: a file picked once
// stays open to the app on every device of the same Google account.
//
// Removing a book from the library on one device takes it off the list: other devices keep their
// copy, new devices do not download it any more. Picking it again puts it back.
import { db, type Book, type DriveFileRow } from '../db/schema'
import type { DriveClient } from './driveApi'
import { bookLost, countDownload, downloadBook, isLost, type BookSyncProgress, type BookSyncResult } from './syncBooks'

/** driveFiles.sourceId of a picked book (the private edition stores a books folder id there) */
export const PICKED_SOURCE = 'picker'

/** One picked book in the sync file. */
export interface DriveBookEntry {
  /** Drive file id */
  id: string
  name: string
  size?: number
  mimeType?: string
  /** library id (from the content, the same on every device): no download if the book is already there */
  bookId?: string
  /** the last time any device picked it */
  addedAt: number
  /** the last time a device removed it from its library */
  removedAt?: number
}

/** New devices download the book: never removed, or picked again since. */
export const isActive = (e: DriveBookEntry) => !e.removedAt || e.addedAt > e.removedAt

const isTime = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v > 0

/** The `driveBooks` field of a sync file; anything malformed is dropped. */
export function parseDriveBooks(raw: unknown): DriveBookEntry[] {
  if (!Array.isArray(raw)) return []
  const out: DriveBookEntry[] = []
  for (const x of raw) {
    if (!x || typeof x !== 'object') continue
    const { id, name, size, mimeType, bookId, addedAt, removedAt } = x as Record<string, unknown>
    if (typeof id !== 'string' || !id || typeof name !== 'string' || !isTime(addedAt)) continue
    out.push({
      id,
      name,
      addedAt,
      ...(isTime(size) && { size }),
      ...(typeof mimeType === 'string' && mimeType && { mimeType }),
      ...(typeof bookId === 'string' && bookId && { bookId }),
      ...(isTime(removedAt) && { removedAt }),
    })
  }
  return out
}

/** Per file: the latest pick (with its name and size) and the latest removal. */
export function mergeDriveBooks(...lists: DriveBookEntry[][]): DriveBookEntry[] {
  const byId = new Map<string, DriveBookEntry>()
  for (const list of lists)
    for (const e of list) {
      const old = byId.get(e.id)
      const { removedAt: _, ...latest } = old && old.addedAt >= e.addedAt ? old : e
      const removedAt = Math.max(old?.removedAt ?? 0, e.removedAt ?? 0)
      byId.set(e.id, { ...latest, ...(removedAt > 0 && { removedAt }) })
    }
  return [...byId.values()].sort((a, b) => a.addedAt - b.addedAt || a.id.localeCompare(b.id))
}

/** What this device knows: books picked here or downloaded by the sync, and the ones removed here. */
export async function localDriveBooks(): Promise<DriveBookEntry[]> {
  const rows = await db.driveFiles.where('state').anyOf('imported', 'dismissed').toArray()
  return rows
    .filter(r => r.sourceId === PICKED_SOURCE && isTime(r.pickedAt))
    .map(r => ({
      id: r.id,
      name: r.name,
      addedAt: r.pickedAt!,
      ...(r.size && { size: r.size }),
      ...(r.bookId && { bookId: r.bookId }),
      // removed here after the pick this device knows of
      ...(r.state === 'dismissed' && r.updatedAt > r.pickedAt! && { removedAt: r.updatedAt }),
    }))
}

/**
 * Downloads the picked books this device has not dealt with yet, and again those whose file the browser lost.
 * A book already in the library (same content, e.g. opened from the device) is only noted. One failure does
 * not stop the others.
 */
export async function syncPickedBooks(opts: {
  drive: DriveClient
  entries: DriveBookEntry[]
  importFn?: (file: File) => Promise<Book>
  hasSpace?: (bytes: number) => Promise<boolean>
  onProgress?: (p: BookSyncProgress) => void
}): Promise<BookSyncResult> {
  const { drive, importFn, hasSpace, onProgress } = opts
  const result: BookSyncResult = { imported: 0, failed: 0 }
  const active = opts.entries.filter(isActive)
  const rows = await db.driveFiles.bulkGet(active.map(e => e.id))
  const todo: { e: DriveBookEntry; lost?: DriveFileRow }[] = []
  for (const [i, e] of active.entries()) {
    const row = rows[i]
    if (row) {
      if (await isLost(row)) todo.push({ e, lost: row })
      continue
    }
    if (e.bookId && !(await bookLost(e.bookId))) {
      await db.driveFiles.put({
        id: e.id,
        name: e.name,
        size: e.size,
        bookId: e.bookId,
        sourceId: PICKED_SOURCE,
        state: 'imported',
        pickedAt: e.addedAt,
        updatedAt: Date.now(),
      })
      continue
    }
    todo.push({ e })
  }
  for (const [i, { e, lost }] of todo.entries()) {
    onProgress?.({ done: i, total: todo.length, name: e.name })
    const error = await downloadBook(
      drive,
      { id: e.id, name: e.name, mimeType: e.mimeType, size: e.size, sourceId: PICKED_SOURCE, pickedAt: lost?.pickedAt ?? e.addedAt },
      { importFn, hasSpace, rememberMissing: true, repair: !!lost },
    )
    await countDownload(result, error, lost)
  }
  onProgress?.({ done: todo.length, total: todo.length })
  return result
}
