// Books and their reading state live in two tables: the row with the file is written once and never again
// (WebKit on iPad and iPhone loses the file of a rewritten row, see ReadingState in src/db/schema.ts).
import 'fake-indexeddb/auto'
import { liveQuery } from 'dexie'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { allBooks, deleteBook, getBook, plainTitle, saveReadingState, type BookWithState } from '../src/db/repo'
import { db, type Book, type ReadingState } from '../src/db/schema'
import { fileReadable, importBook } from '../src/library/importBook'
import { fileId } from '../src/util/hash'

vi.mock('../src/reader/foliate', () => ({
  loadFoliate: async () => ({ makeBook: async () => ({ metadata: { title: 'Titel' }, sections: [] }) }),
  metaString: (x: unknown) => String(x ?? ''),
}))

const row = (id: string, addedAt: number, extra: Partial<ReadingState> = {}): Book => ({
  id, title: id, author: '', format: 'epub', fileName: `${id}.epub`, file: new Blob([id]), addedAt, ...extra,
})

beforeEach(() => Promise.all(db.tables.map(t => t.clear())))

describe('reading state', () => {
  it('is saved without writing the book again', async () => {
    await db.books.add(row('a', 1))
    const updating = vi.fn()
    db.books.hook('updating', updating)
    db.books.hook('creating', updating)
    await saveReadingState('a', { openedAt: 5 })
    await saveReadingState('a', { lastLocation: 'cfi', progress: 0.4, progressAt: 9 })
    db.books.hook('updating').unsubscribe(updating)
    db.books.hook('creating').unsubscribe(updating)
    expect(updating).not.toHaveBeenCalled()
    expect(await getBook('a')).toMatchObject({ title: 'a', openedAt: 5, lastLocation: 'cfi', progress: 0.4, progressAt: 9 })
  })

  it('takes over what older versions kept in the book', async () => {
    await db.books.add(row('old', 1, { lastLocation: 'before', progress: 0.7, progressAt: 3 }))
    expect(await getBook('old')).toMatchObject({ lastLocation: 'before', progress: 0.7 })
    await saveReadingState('old', { openedAt: 10 })
    expect(await db.readingStates.get('old')).toEqual({ id: 'old', openedAt: 10, lastLocation: 'before', progress: 0.7, progressAt: 3 })
    await saveReadingState('old', { lastLocation: 'after', progress: 0.8 })
    expect(await getBook('old')).toMatchObject({ lastLocation: 'after', progress: 0.8, progressAt: 3 })
  })

  it('lists the books with it, the last added first', async () => {
    await db.books.bulkAdd([row('a', 1), row('b', 2)])
    await saveReadingState('a', { progress: 0.5 })
    expect((await allBooks()).map(b => [b.id, b.progress])).toEqual([['b', undefined], ['a', 0.5]])
  })

  it('lists the books without an index: through one, WebKit hands out files it cannot read', async () => {
    await db.books.bulkAdd([row('c', 2), row('a', 3), row('b', 1)])
    const index = vi.spyOn(IDBObjectStore.prototype, 'index')
    const books = await allBooks()
    const indexes = index.mock.calls.length
    index.mockRestore()
    expect(books.map(b => b.id)).toEqual(['a', 'c', 'b'])
    expect(indexes).toBe(0)
  })

  it('lists a new book with the stored file, not with the one just picked', async () => {
    const lists: BookWithState[][] = []
    const live = liveQuery(allBooks).subscribe(books => void lists.push(books))
    await vi.waitFor(() => expect(lists).toHaveLength(1))
    const picked = row('a', 1)
    await db.books.put(picked)
    await vi.waitFor(() => expect(lists.at(-1)).toHaveLength(1))
    live.unsubscribe()
    for (const [book] of lists.slice(1)) expect(book.file).not.toBe(picked.file)
  })

  it('goes with the book, and does not come back when the reader saves late', async () => {
    await db.books.add(row('a', 1))
    await saveReadingState('a', { progress: 0.5 })
    await deleteBook('a')
    await saveReadingState('a', { progress: 0.6 })
    expect(await db.readingStates.count()).toBe(0)
  })
})

describe('plainTitle', () => {
  it('leaves out file endings, however many', () => {
    expect(['Skript.pdf.pdf', 'Skript.pdf', 'Emma.EPUB', 'Emma'].map(plainTitle)).toEqual(['Skript', 'Skript', 'Emma', 'Emma'])
    expect(['Node.js', 'Mr. Darcy', 'Vol. 1', '.pdf'].map(plainTitle)).toEqual(['Node.js', 'Mr. Darcy', 'Vol. 1', '.pdf'])
  })

  it('also for books that were stored with one', async () => {
    await db.books.add({ ...row('a', 1), title: 'Skript.pdf' })
    expect((await getBook('a'))!.title).toBe('Skript')
    expect((await allBooks())[0].title).toBe('Skript')
  })
})

describe('fileReadable', () => {
  /** a stored file whose bytes from `end` on are gone */
  const cut = (end: number) =>
    ({
      slice: (from: number) => ({
        arrayBuffer: () => (from >= 0 && from < end ? Promise.resolve(new ArrayBuffer(1)) : Promise.reject(new DOMException('gone', 'NotFoundError'))),
      }),
    }) as unknown as Blob

  it('notices a file that is gone and one without its end', async () => {
    expect(await fileReadable(new Blob(['inhalt']))).toBe(true)
    expect(await fileReadable(cut(0))).toBe(false)
    expect(await fileReadable(cut(5))).toBe(false)
  })
})

describe('importing a known file', () => {
  const file = () => new File(['inhalt'], 'buch.epub')

  it('returns the book that is there', async () => {
    const first = await importBook(file())
    const put = vi.spyOn(db.books, 'put')
    expect(await importBook(file())).toMatchObject({ id: first.id, addedAt: first.addedAt })
    expect(put).not.toHaveBeenCalled()
    put.mockRestore()
  })

  it('repairs a book whose stored file the browser lost, the position stays', async () => {
    const id = await fileId(file())
    await db.books.add(row(id, 42))
    await saveReadingState(id, { lastLocation: 'cfi', progress: 0.3 })
    // what WebKit does then: the row is there, reading the file fails
    const lost = { slice: () => ({ arrayBuffer: () => Promise.reject(new DOMException('gone', 'NotFoundError')) }) }
    const get = vi.spyOn(db.books, 'get').mockResolvedValueOnce({ ...row(id, 42), file: lost as unknown as Blob })
    await importBook(file())
    get.mockRestore()
    expect(await (await db.books.get(id))!.file.text()).toBe('inhalt')
    expect(await getBook(id)).toMatchObject({ addedAt: 42, lastLocation: 'cfi', progress: 0.3 })
  })
})
