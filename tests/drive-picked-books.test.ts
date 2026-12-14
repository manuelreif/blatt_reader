import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { deleteBook } from '../src/db/repo'
import { db } from '../src/db/schema'
import { isActive, localDriveBooks, mergeDriveBooks, parseDriveBooks, PICKED_SOURCE, type DriveBookEntry } from '../src/drive/pickedBooks'

beforeEach(() => Promise.all(db.tables.map(t => t.clear())))

const e = (id: string, addedAt: number, more: Partial<DriveBookEntry> = {}): DriveBookEntry => ({ id, name: `${id}.epub`, addedAt, ...more })

describe('mergeDriveBooks', () => {
  it('keeps the latest pick and the latest removal per file, in any order', () => {
    const a = [e('x', 10, { name: 'old name' }), e('y', 5)]
    const b = [e('x', 20, { name: 'new name', removedAt: 15 }), e('z', 1)]
    const merged = mergeDriveBooks(a, b)
    expect(merged).toEqual([e('z', 1), e('y', 5), e('x', 20, { name: 'new name', removedAt: 15 })])
    expect(mergeDriveBooks(b, a)).toEqual(merged)
  })

  it('a removal after the last pick deactivates, a pick after it reactivates', () => {
    const removed = mergeDriveBooks([e('x', 10)], [e('x', 10, { removedAt: 12 })])
    expect(removed).toEqual([e('x', 10, { removedAt: 12 })])
    expect(isActive(removed[0])).toBe(false)
    const again = mergeDriveBooks(removed, [e('x', 30)])
    expect(again).toEqual([e('x', 30, { removedAt: 12 })])
    expect(isActive(again[0])).toBe(true)
  })
})

describe('parseDriveBooks', () => {
  it('drops anything malformed', () => {
    expect(parseDriveBooks(undefined)).toEqual([])
    expect(parseDriveBooks({ id: 'x' })).toEqual([])
    expect(
      parseDriveBooks([
        null,
        'x',
        { id: '', name: 'a', addedAt: 1 },
        { id: 'a', name: 'a', addedAt: 'yesterday' },
        { id: 'b', addedAt: 1 },
        { id: 'c', name: 'c.epub', addedAt: 3, size: -1, mimeType: 7, bookId: '', removedAt: 'no', extra: true },
        { id: 'd', name: 'd.pdf', addedAt: 4, size: 99, mimeType: 'application/pdf', bookId: 'book-d', removedAt: 5 },
      ]),
    ).toEqual([
      { id: 'c', name: 'c.epub', addedAt: 3 },
      { id: 'd', name: 'd.pdf', addedAt: 4, size: 99, mimeType: 'application/pdf', bookId: 'book-d', removedAt: 5 },
    ])
  })
})

describe('localDriveBooks', () => {
  it('lists picked books of this device; a book removed here carries the removal', async () => {
    const row = { sourceId: PICKED_SOURCE, state: 'imported' as const }
    await db.driveFiles.bulkPut([
      { id: 'kept', name: 'kept.epub', bookId: 'book-kept', size: 10, pickedAt: 100, updatedAt: 100, ...row },
      { id: 'gone', name: 'gone.epub', bookId: 'book-gone', pickedAt: 100, updatedAt: 100, ...row },
      // from a books folder (private edition) or unreadable: not part of the list
      { id: 'folder', name: 'f.epub', bookId: 'book-f', sourceId: 'folder-id', state: 'imported', updatedAt: 100 },
      { id: 'broken', name: 'b.epub', sourceId: PICKED_SOURCE, state: 'error', pickedAt: 100, updatedAt: 100 },
    ])
    await deleteBook('book-gone')
    const list = await localDriveBooks()
    expect(list.map(x => x.id).sort()).toEqual(['gone', 'kept'])
    expect(list.find(x => x.id === 'kept')).toEqual({ id: 'kept', name: 'kept.epub', addedAt: 100, size: 10, bookId: 'book-kept' })
    expect(list.find(x => x.id === 'gone')?.removedAt).toBeGreaterThan(100)
  })
})
