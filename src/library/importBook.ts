import { plainTitle } from '../db/repo'
import { db, type Book, type BookFormat } from '../db/schema'
import { loadFoliate, metaString } from '../reader/foliate'
import { fileId } from '../util/hash'

export function formatOf(name: string): BookFormat {
  const ext = name.toLowerCase().split('.').pop() ?? ''
  if (ext === 'epub') return 'epub'
  if (ext === 'pdf') return 'pdf'
  if (ext === 'mobi' || ext === 'azw3' || ext === 'azw') return 'mobi'
  if (ext === 'fb2' || ext === 'fbz') return 'fb2'
  if (ext === 'cbz') return 'cbz'
  return 'other'
}

/**
 * false: the browser lost the stored file, or its end (WebKit did when its row was rewritten, see ReadingState
 * in schema.ts; Chrome on Android after the tablet restarted while reading).
 */
export const fileReadable = (file: Blob): Promise<boolean> =>
  Promise.all([file.slice(0, 1).arrayBuffer(), file.slice(-1).arrayBuffer()]).then(
    () => true,
    () => false,
  )

/**
 * Stores the file and its metadata; returns the existing entry for a known file. Opening the file again
 * repairs a book whose stored file got lost; title, marks and reading position stay.
 */
export async function importBook(file: File): Promise<Book> {
  const id = await fileId(file)
  const existing = await db.books.get(id)
  if (existing && (await fileReadable(existing.file))) return existing
  const { makeBook } = await loadFoliate()
  const parsed = await makeBook(file)
  let cover: Blob | undefined
  try {
    cover = (await parsed.getCover?.()) ?? undefined
  } catch {
    cover = undefined
  }
  const book: Book = {
    id,
    title: metaString(parsed.metadata?.title).trim() || plainTitle(file.name.replace(/\.[^.]+$/, '')),
    author: metaString(parsed.metadata?.author).trim(),
    format: formatOf(file.name),
    fileName: file.name,
    file,
    cover,
    addedAt: existing?.addedAt ?? Date.now(),
  }
  parsed.destroy?.()
  await db.books.put(book)
  return book
}
