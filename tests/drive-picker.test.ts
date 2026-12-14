import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db, type Book } from '../src/db/schema'
import { driveClient, DriveError } from '../src/drive/driveApi'
import { scopesFor } from '../src/drive/googleAuth'
import { PICKED_SOURCE } from '../src/drive/pickedBooks'
import { importPicked, pickedDocs, type PickerApi } from '../src/drive/picker'
import { FakeDrive } from './fake-drive'

// the constants as Google's picker defines them
const API: Pick<PickerApi, 'Action' | 'Response' | 'Document'> = {
  Action: { PICKED: 'picked', CANCEL: 'cancel' },
  Response: { ACTION: 'action', DOCUMENTS: 'docs' },
  Document: { ID: 'id', NAME: 'name', MIME_TYPE: 'mimeType', SIZE_BYTES: 'sizeBytes' },
}

describe('Google Drive per edition', () => {
  it('asks only for drive.file in the public edition (no 100-user cap, no review)', () => {
    expect(scopesFor('picker')).toEqual(['https://www.googleapis.com/auth/drive.file'])
    expect(scopesFor('folders')).toEqual(['https://www.googleapis.com/auth/drive.readonly', 'https://www.googleapis.com/auth/drive.file'])
  })
})

describe('pickedDocs', () => {
  it('reads the picked files, [] when cancelled, null for other messages', () => {
    const data = {
      action: 'picked',
      docs: [
        { id: 'a', name: 'Book.epub', mimeType: 'application/epub+zip', sizeBytes: 1234 },
        { id: 'b', name: 'Paper.pdf', mimeType: 'application/pdf' },
        { name: 'no id' },
      ],
    }
    expect(pickedDocs(data, API)).toEqual([
      { id: 'a', name: 'Book.epub', mimeType: 'application/epub+zip', sizeBytes: 1234 },
      { id: 'b', name: 'Paper.pdf', mimeType: 'application/pdf', sizeBytes: undefined },
    ])
    expect(pickedDocs({ action: 'cancel' }, API)).toEqual([])
    expect(pickedDocs({ action: 'loaded' }, API)).toBeNull()
  })
})

describe('importPicked', () => {
  beforeEach(() => db.driveFiles.clear())
  const book = (file: File): Book =>
    ({ id: file.name, title: file.name, author: '', format: 'epub', fileName: file.name, file, addedAt: 0 }) as Book

  it('downloads and imports every picked book; a broken one does not stop the others', async () => {
    const fake = new FakeDrive()
    const a = fake.add({ name: 'A.epub', mimeType: 'application/epub+zip', content: 'aaa' })
    const b = fake.add({ name: 'B.pdf', mimeType: 'application/pdf', content: 'bb' })
    const imported: string[] = []
    const progress: string[] = []
    const result = await importPicked(
      [
        { id: a.id, name: 'A.epub', mimeType: 'application/epub+zip', sizeBytes: 3 },
        { id: 'gone0000000', name: 'Gone.epub', mimeType: 'application/epub+zip' },
        { id: 'x', name: 'Notes.docx', mimeType: 'application/msword' },
        { id: b.id, name: 'B.pdf', mimeType: 'application/pdf' },
      ],
      driveClient(fake.token, fake.fetch),
      {
        importFn: async file => {
          imported.push(`${file.name}:${await file.text()}`)
          return book(file)
        },
        hasSpace: async () => true,
        onProgress: p => progress.push(`${p.done}/${p.total}`),
      },
    )
    expect(imported).toEqual(['A.epub:aaa', 'B.pdf:bb'])
    expect(result.books.map(b => b.id)).toEqual(['A.epub', 'B.pdf'])
    expect(result.failed).toBe(2)
    expect(result.lastError).toContain('Notes.docx')
    expect(progress).toEqual(['0/4', '1/4', '2/4', '3/4', '4/4'])
    // remembered as picked, so the Drive sync can take them to the other devices; failures are not
    const rows = await db.driveFiles.toArray()
    expect(rows.map(r => r.id).sort()).toEqual([a.id, b.id].sort())
    expect(await db.driveFiles.get(a.id)).toMatchObject({
      name: 'A.epub',
      size: 3,
      bookId: 'A.epub',
      sourceId: PICKED_SOURCE,
      state: 'imported',
      pickedAt: expect.any(Number),
    })
  })

  it('skips a book without space and an unreadable one, with a message', async () => {
    const fake = new FakeDrive()
    const big = fake.add({ name: 'Big.epub', content: 'x' })
    const bad = fake.add({ name: 'Bad.epub', content: 'y' })
    const result = await importPicked(
      [
        { id: big.id, name: 'Big.epub', mimeType: 'application/epub+zip', sizeBytes: 9e9 },
        { id: bad.id, name: 'Bad.epub', mimeType: 'application/epub+zip', sizeBytes: 1 },
      ],
      driveClient(fake.token, fake.fetch),
      {
        importFn: async () => {
          throw new Error('kein EPUB')
        },
        hasSpace: async bytes => bytes < 1e9,
      },
    )
    expect(result.books).toEqual([])
    expect(result.failed).toBe(2)
    expect(result.lastError).toBe('„Bad.epub“ konnte nicht geöffnet werden: kein EPUB')
  })

  it('stops when the login has expired: the caller asks for a new one', async () => {
    const fake = new FakeDrive()
    const a = fake.add({ name: 'A.epub', content: 'a' })
    const err = await importPicked([{ id: a.id, name: 'A.epub', mimeType: 'application/epub+zip' }], driveClient('expired', fake.fetch), {
      importFn: async f => book(f),
      hasSpace: async () => true,
    }).catch(e => e as DriveError)
    expect(err).toBeInstanceOf(DriveError)
    expect((err as DriveError).reconnect).toBe(true)
  })
})
