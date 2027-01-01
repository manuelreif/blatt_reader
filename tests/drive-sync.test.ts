import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteBook, getBook, saveLookup, saveReadingState } from '../src/db/repo'
import { db, type Book } from '../src/db/schema'
import { driveClient, FOLDER_MIME } from '../src/drive/driveApi'
import {
  addBookSource,
  driveIdle,
  findFolders,
  getDriveState,
  getDriveStatus,
  removeBookSource,
  restoreFromDrive,
  summarize,
  syncDrive,
  type SyncOptions,
} from '../src/drive/driveSync'
import { PICKED_SOURCE } from '../src/drive/pickedBooks'
import { importPicked } from '../src/drive/picker'
import { booksBySource, countSkippedDriveFiles, driveSources, forgetSkippedDriveFiles, syncDriveBooks } from '../src/drive/syncBooks'
import { SYNC_FILE } from '../src/drive/syncVocab'
import { FakeDrive } from './fake-drive'

// a stored file with this content counts as lost by the browser
const LOST = 'LOST'
vi.mock('../src/library/importBook', async original => ({
  ...(await original<typeof import('../src/library/importBook')>()),
  fileReadable: async (file: Blob) => (await file.text()) !== LOST,
}))
const lose = (id: string) => db.books.update(id, { file: new File([LOST], 'x') })
const content = async (id: string) => (await db.books.get(id))?.file.text()
const downloads = (fake: FakeDrive) => fake.log.filter(l => l.startsWith('GET /drive/v3/files/')).length

const reset = () => Promise.all(db.tables.map(t => t.clear()))
beforeEach(reset)

/** Stand-in for importBook (foliate-js needs a browser): the file name becomes the book id. */
async function fakeImport(file: File): Promise<Book> {
  const text = await file.text()
  if (text === 'broken') throw new Error('kein gültiges EPUB')
  const book: Book = { id: `book:${file.name}`, title: file.name, author: '', format: 'epub', fileName: file.name, file, addedAt: Date.now() }
  await db.books.put(book)
  return book
}

const ids = async () => (await db.books.toCollection().primaryKeys()).sort()

describe('syncDriveBooks', () => {
  function setup() {
    const fake = new FakeDrive()
    const folder = fake.folder('Bücher')
    const sub = fake.folder('Paper', folder.id)
    fake.add({ name: 'a.epub', parents: [folder.id], content: 'A', mimeType: 'application/epub+zip' })
    fake.add({ name: 'b.pdf', parents: [sub.id], content: 'B', mimeType: 'application/pdf' })
    fake.add({ name: 'notes.txt', parents: [folder.id], content: 'n' })
    fake.add({ name: 'Notizen', parents: [folder.id], mimeType: 'application/vnd.google-apps.document' })
    fake.add({ name: SYNC_FILE, parents: [folder.id], content: '{}' })
    const opts = { drive: driveClient(fake.token, fake.fetch), folders: [{ id: folder.id, name: 'Bücher' }], importFn: fakeImport }
    return { fake, folder, opts }
  }

  it('downloads new book files once, also from subfolders, and skips everything else', async () => {
    const { fake, opts } = setup()
    const progress: string[] = []
    expect(await syncDriveBooks({ ...opts, onProgress: p => progress.push(p.folder ?? `${p.done}/${p.total}`) })).toEqual({ imported: 2, failed: 0 })
    expect(await ids()).toEqual(['book:a.epub', 'book:b.pdf'])
    expect(progress).toEqual(['Bücher', '0/2', '1/2', '2/2'])

    fake.log = []
    expect(await syncDriveBooks(opts)).toEqual({ imported: 0, failed: 0 })
    expect(fake.log.some(l => l.startsWith('GET /drive/v3/files/'))).toBe(false) // nothing downloaded
  })

  it('does not download a book again that was removed from the library, until asked to', async () => {
    const { opts } = setup()
    await syncDriveBooks(opts)
    await deleteBook('book:a.epub')
    expect(await countSkippedDriveFiles()).toBe(1)
    expect(await syncDriveBooks(opts)).toMatchObject({ imported: 0 })
    expect(await ids()).toEqual(['book:b.pdf'])

    await forgetSkippedDriveFiles()
    expect(await syncDriveBooks(opts)).toMatchObject({ imported: 1 })
    expect(await ids()).toEqual(['book:a.epub', 'book:b.pdf'])
  })

  it('goes on with the other folders when one cannot be searched', async () => {
    const { fake, folder, opts } = setup()
    const locked = fake.folder('Gesperrt')
    const fetchImpl: typeof fetch = async (input, init) =>
      new URL(String(input)).searchParams.get('q')?.includes(`'${locked.id}' in parents`)
        ? Response.json({ error: { code: 403, errors: [{ reason: 'forbidden' }] } }, { status: 403 })
        : fake.fetch(input, init)
    const r = await syncDriveBooks({
      ...opts,
      drive: driveClient(fake.token, fetchImpl),
      folders: [{ id: locked.id, name: 'Gesperrt' }, { id: folder.id, name: 'Bücher' }],
    })
    expect(r).toMatchObject({ imported: 2, folderErrors: { [locked.id]: expect.stringContaining('Kein Zugriff') } })
  })

  it('remembers unreadable files, retries files that did not fit and stops when logged out', async () => {
    const { fake, folder, opts } = setup()
    fake.add({ name: 'kaputt.epub', parents: [folder.id], content: 'broken' })
    const r = await syncDriveBooks({ ...opts, hasSpace: async bytes => bytes < 1 })
    // A and B do not "fit", the broken file is too big as well: nothing downloaded, nothing remembered
    expect(r).toMatchObject({ imported: 0, failed: 3, lastError: expect.stringContaining('Speicherplatz') })
    expect(await db.driveFiles.count()).toBe(0)

    const r2 = await syncDriveBooks(opts)
    expect(r2).toMatchObject({ imported: 2, failed: 1, lastError: expect.stringContaining('kein gültiges EPUB') })
    expect((await db.driveFiles.where('state').equals('error').toArray()).map(f => f.name)).toEqual(['kaputt.epub'])
    expect(await syncDriveBooks(opts)).toEqual({ imported: 0, failed: 0 })

    fake.add({ name: 'neu.epub', parents: [folder.id], content: 'N' })
    fake.token = 'rotated'
    await expect(syncDriveBooks(opts)).rejects.toMatchObject({ reconnect: true })
  })

  it('downloads only the book whose file the browser lost; the reading position stays', async () => {
    const { fake, opts } = setup()
    await syncDriveBooks(opts)
    await saveReadingState('book:a.epub', { lastLocation: 'cfi', progress: 0.4 })
    await lose('book:a.epub')
    fake.log = []
    expect(await syncDriveBooks(opts)).toEqual({ imported: 0, failed: 0, repaired: 1 })
    expect(downloads(fake)).toBe(1)
    expect(await content('book:a.epub')).toBe('A')
    expect(await getBook('book:a.epub')).toMatchObject({ lastLocation: 'cfi', progress: 0.4 })
    expect(await ids()).toEqual(['book:a.epub', 'book:b.pdf'])
    expect(await syncDriveBooks(opts)).toEqual({ imported: 0, failed: 0 })
  })

  it('a book removed from the library stays away, also if its file was lost', async () => {
    const { opts } = setup()
    await syncDriveBooks(opts)
    await lose('book:a.epub')
    await deleteBook('book:a.epub')
    expect(await syncDriveBooks(opts)).toEqual({ imported: 0, failed: 0 })
    expect(await ids()).toEqual(['book:b.pdf'])
  })

  it('tries a failed repair again with the next sync', async () => {
    const { fake, opts } = setup()
    await syncDriveBooks(opts)
    await lose('book:a.epub')
    const row = await db.driveFiles.get(fake.find('a.epub')!.id)
    expect(await syncDriveBooks({ ...opts, hasSpace: async () => false })).toMatchObject({ failed: 1, lastError: expect.stringContaining('Speicherplatz') })
    const importFn = async () => Promise.reject(new Error('kaputt'))
    expect(await syncDriveBooks({ ...opts, importFn })).toMatchObject({ failed: 1, lastError: expect.stringContaining('kaputt') })
    expect(await db.driveFiles.get(row!.id)).toEqual(row)
    expect(await syncDriveBooks(opts)).toMatchObject({ repaired: 1 })
  })

  it('the same book from two folders is downloaded once', async () => {
    const { fake, folder, opts } = setup()
    const other = fake.folder('Zweiter')
    fake.add({ name: 'a.epub', parents: [other.id], content: 'A' })
    const two = { ...opts, folders: [{ id: folder.id, name: 'Bücher' }, { id: other.id, name: 'Zweiter' }] }
    await syncDriveBooks(two)
    await lose('book:a.epub')
    fake.log = []
    expect(await syncDriveBooks(two)).toEqual({ imported: 0, failed: 0, repaired: 1 })
    expect(downloads(fake)).toBe(1)
  })
})

describe('restoreFromDrive (the button in the reader)', () => {
  async function lostBook() {
    const fake = new FakeDrive()
    const file = fake.add({ name: 'a.epub', content: 'A' })
    await db.driveFiles.put({ id: file.id, name: 'a.epub', bookId: 'book:a.epub', sourceId: PICKED_SOURCE, pickedAt: 7, state: 'imported', updatedAt: 1 })
    await fakeImport(new File(['A'], 'a.epub'))
    await lose('book:a.epub')
    return { fake, file, opts: { getToken: async () => fake.token, fetchImpl: fake.fetch, importFn: fakeImport } satisfies SyncOptions }
  }

  it('brings the file back without connecting the sync', async () => {
    const { file, opts } = await lostBook()
    expect(await restoreFromDrive('book:a.epub', opts)).toBe('book:a.epub')
    expect(await content('book:a.epub')).toBe('A')
    expect(await db.driveFiles.get(file.id)).toMatchObject({ state: 'imported', sourceId: PICKED_SOURCE, pickedAt: 7 })
    expect((await getDriveState()).connected).toBeUndefined()
  })

  it('says why it failed and can be tried again', async () => {
    const { fake, file, opts } = await lostBook()
    fake.files.delete(file.id)
    await expect(restoreFromDrive('book:a.epub', opts)).rejects.toThrow('nicht gefunden')
    expect(await driveSources('book:a.epub')).toHaveLength(1)
    await expect(restoreFromDrive('book:a.epub', { ...opts, getToken: async () => 'stale' })).rejects.toThrow('noch einmal tippen')
    await expect(restoreFromDrive('book:other', opts)).rejects.toThrow('nicht aus Google Drive')
  })

  it('a file changed in Drive comes as a book of its own, the old entry stays', async () => {
    const { opts } = await lostBook()
    const importFn = async (f: File) => fakeImport(new File([f], 'changed.epub'))
    expect(await restoreFromDrive('book:a.epub', { ...opts, importFn })).toBe('book:changed.epub')
    expect(await ids()).toEqual(['book:a.epub', 'book:changed.epub'])
    expect(await driveSources('book:a.epub')).toEqual([]) // nothing left to try: no endless downloads
  })
})

describe('syncDrive (two devices)', () => {
  const device = (fake: FakeDrive): SyncOptions => ({
    interactive: true,
    getToken: async () => fake.token,
    fetchImpl: fake.fetch,
    importFn: fakeImport,
  })
  const word = (lemma: string) =>
    saveLookup({ lemma, surface: lemma, sentence: `A ${lemma}.`, dictSenses: [], book: { id: 'b', title: 'B' }, cardTypes: ['en-de'] })

  it('creates the app folder once, brings books and words to the second device', async () => {
    const fake = new FakeDrive()
    // device A, first connect: the app folder is created and the vocabulary uploaded
    await word('estimator')
    const first = await syncDrive(device(fake))
    expect(first).toMatchObject({ books: { imported: 0 }, merged: null })
    const app = fake.find('Blatt-Reader')!
    expect(app.appProperties).toEqual({ vokabelReader: 'root' })
    expect(JSON.parse(fake.text(fake.find(SYNC_FILE)!.id)).terms.map((t: { id: string }) => t.id)).toEqual(['estimator'])
    expect(await getDriveState()).toMatchObject({ connected: true, appFolderId: app.id, lastResult: 'alles aktuell' })

    // a book is put into the folder (e.g. on the desktop), A syncs again
    fake.add({ name: 'paper.pdf', parents: [app.id], content: 'P' })
    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 1 } })

    // device B: empty, connects, finds the same folder
    await reset()
    const second = await syncDrive(device(fake))
    expect(second).toMatchObject({ books: { imported: 1 }, merged: { added: 1 } })
    expect([...fake.files.values()].filter(f => f.name === 'Blatt-Reader')).toHaveLength(1)
    expect(await ids()).toEqual(['book:paper.pdf'])
    expect(await db.terms.get('estimator')).toBeDefined()
    expect((await getDriveState()).lastResult).toBe('1 neues Buch, 1 neues Wort')
  })

  it('adds books folders for every device; a file belongs to the closest books folder', async () => {
    const fake = new FakeDrive()
    const uni = fake.folder('Uni')
    const paper = fake.folder('Paper', uni.id)
    fake.add({ name: 'lecture.pdf', parents: [uni.id], content: 'L' })
    fake.add({ name: 'study.pdf', parents: [paper.id], content: 'S' })
    const novels = fake.add({ name: 'Romane', mimeType: FOLDER_MIME, parents: ['annas-root'], sharedWithMe: true, owner: 'Anna' })
    fake.add({ name: 'novel.epub', parents: [novels.id], content: 'N' })
    await syncDrive(device(fake))
    const app = fake.find('Blatt-Reader')!
    fake.add({ name: 'inbox.epub', parents: [app.id], content: 'I' })

    await addBookSource({ id: uni.id, name: 'Uni' }, device(fake))
    await driveIdle()
    expect((await db.driveFiles.get(fake.find('study.pdf')!.id))?.sourceId).toBe(uni.id)
    await addBookSource({ id: novels.id, name: 'Romane' }, device(fake))
    await addBookSource({ id: paper.id, name: 'Paper' }, device(fake))
    await addBookSource({ id: app.id, name: 'Blatt-Reader' }, device(fake)) // always there: nothing to add
    await driveIdle()

    expect(await ids()).toEqual(['book:inbox.epub', 'book:lecture.pdf', 'book:novel.epub', 'book:study.pdf'])
    expect((await getDriveState()).sources?.map(s => s.name)).toEqual(['Paper', 'Romane', 'Uni'])
    const by = await booksBySource()
    // study.pdf was found in "Uni" first and now belongs to "Paper"
    expect([...by.get(paper.id)!]).toEqual(['book:study.pdf'])
    expect([...by.get(uni.id)!]).toEqual(['book:lecture.pdf'])
    expect([...by.get(app.id)!]).toEqual(['book:inbox.epub'])

    await reset() // other device
    await syncDrive(device(fake))
    expect(await ids()).toHaveLength(4)
    expect((await getDriveState()).sources?.map(s => s.name)).toEqual(['Paper', 'Romane', 'Uni'])
  })

  it('notes a books folder that is gone and goes on with the others and the vocabulary; removing keeps the books', async () => {
    const fake = new FakeDrive()
    await word('estimator')
    const uni = fake.folder('Uni')
    fake.add({ name: 'a.pdf', parents: [uni.id], content: 'A' })
    const old = fake.folder('Alt')
    await syncDrive(device(fake))
    await addBookSource({ id: uni.id, name: 'Uni' }, device(fake))
    await addBookSource({ id: old.id, name: 'Alt' }, device(fake))
    await driveIdle()

    fake.files.delete(old.id)
    fake.add({ name: 'b.pdf', parents: [uni.id], content: 'B' })
    await word('bias')
    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 1 } })
    expect((await getDriveState()).sources).toEqual([
      { id: old.id, name: 'Alt', error: expect.stringContaining('nicht mehr erreichbar') },
      { id: uni.id, name: 'Uni' },
    ])
    expect(JSON.parse(fake.text(fake.find(SYNC_FILE)!.id)).terms.map((t: { id: string }) => t.id).sort()).toEqual(['bias', 'estimator'])
    expect(getDriveStatus().error).toBeUndefined()

    await removeBookSource(uni.id, device(fake))
    await driveIdle()
    expect(await ids()).toEqual(['book:a.pdf', 'book:b.pdf'])
    expect((await getDriveState()).sources?.map(s => s.id)).toEqual([old.id])
    expect(fake.find('Blatt-Reader')!.appProperties).toEqual({ vokabelReader: 'root', [`bookSource_${old.id}`]: '1' })
  })

  it('still uses the single books folder of older versions and fills in where known books came from', async () => {
    const fake = new FakeDrive()
    const mine = fake.folder('Meine Bücher')
    const novel = fake.add({ name: 'novel.epub', parents: [mine.id], content: 'N' })
    fake.folder('Blatt-Reader', 'root', { vokabelReader: 'root', booksFolderId: mine.id })
    // downloaded by an older version: no sourceId
    await db.driveFiles.put({ id: novel.id, name: 'novel.epub', bookId: 'book:novel.epub', state: 'imported', updatedAt: 1 })
    await db.settings.put({ key: 'drive', value: { connected: true, booksFolderId: mine.id, booksFolderName: 'Meine Bücher' } })
    expect((await getDriveState()).sources).toEqual([{ id: mine.id, name: 'Meine Bücher' }])

    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 0 } })
    expect((await db.driveFiles.get(novel.id))?.sourceId).toBe(mine.id)
    expect((await db.settings.get('drive'))?.value).not.toHaveProperty('booksFolderId')

    // removing it also clears the old key
    await removeBookSource(mine.id, device(fake))
    await driveIdle()
    expect(fake.find('Blatt-Reader')!.appProperties).toEqual({ vokabelReader: 'root' })
  })

  it('in the background only runs with a valid token and asks for a tap otherwise', async () => {
    const fake = new FakeDrive()
    const background = { ...device(fake), interactive: false }
    expect(await syncDrive(background)).toBeNull() // never connected on this device
    expect(fake.log).toEqual([])

    await syncDrive(device(fake))
    expect(await syncDrive({ ...background, getToken: async () => null })).toBeNull()
    expect(getDriveStatus()).toMatchObject({ running: false, needsLogin: true })

    expect(await syncDrive(background)).not.toBeNull()
    expect(getDriveStatus().needsLogin).toBe(false)

    fake.token = 'revoked'
    expect(await syncDrive({ ...background, getToken: async () => 'stale' })).toBeNull()
    expect(getDriveStatus()).toMatchObject({ needsLogin: true, error: expect.stringContaining('neu verbinden') })
  })

  it('reports a damaged sync file instead of overwriting it', async () => {
    const fake = new FakeDrive()
    await syncDrive(device(fake))
    const file = fake.find(SYNC_FILE)!
    file.content = new TextEncoder().encode('{ broken')
    expect(await syncDrive(device(fake))).toBeNull()
    expect(getDriveStatus().error).toContain('beschädigt')
    expect(fake.text(file.id)).toBe('{ broken')
  })
})

describe('syncDrive (public edition: picker mode, two devices)', () => {
  const device = (fake: FakeDrive): SyncOptions => ({
    mode: 'picker',
    interactive: true,
    getToken: async () => fake.token,
    fetchImpl: fake.fetch,
    importFn: fakeImport,
  })
  const word = (lemma: string) =>
    saveLookup({ lemma, surface: lemma, sentence: `A ${lemma}.`, dictSenses: [], book: { id: 'b', title: 'B' }, cardTypes: ['en-de'] })
  /** what "Aus Google Drive" does after the picker, on the current device */
  const pick = (fake: FakeDrive, ...names: string[]) =>
    importPicked(
      names.map(name => {
        const f = fake.find(name)!
        return { id: f.id, name, mimeType: f.mimeType }
      }),
      driveClient(fake.token, fake.fetch),
      { importFn: fakeImport, hasSpace: async () => true },
    )
  const syncFile = (fake: FakeDrive) => JSON.parse(fake.text(fake.find(SYNC_FILE)!.id))

  it('syncs words and brings picked books to the other device; no books folders', async () => {
    const fake = new FakeDrive()
    const novels = fake.folder('Romane')
    fake.add({ name: 'novel.epub', parents: [novels.id], content: 'N' })
    // a file the user puts into the app folder by hand stays out (drive.file would not even show it)
    fake.add({ name: 'ignored.epub', parents: ['root'], content: 'X' })

    // device A picks a book before connecting, saves a word, then connects
    await pick(fake, 'novel.epub')
    await word('estimator')
    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 0 }, merged: null })
    const app = fake.find('Blatt-Reader')!
    expect(app.appProperties).toEqual({ vokabelReader: 'root' })
    fake.add({ name: 'inbox.epub', parents: [app.id], content: 'I' })
    expect(syncFile(fake).driveBooks).toEqual([
      { id: fake.find('novel.epub')!.id, name: 'novel.epub', bookId: 'book:novel.epub', addedAt: expect.any(Number) },
    ])
    expect(await getDriveState()).toMatchObject({ connected: true, appFolderId: app.id })
    expect((await getDriveState()).sources).toBeUndefined()

    // device B: word and book arrive, the picked time travels along
    await reset()
    const second = await syncDrive(device(fake))
    expect(second).toMatchObject({ books: { imported: 1 }, merged: { added: 1 } })
    expect(await ids()).toEqual(['book:novel.epub'])
    expect(await db.terms.get('estimator')).toBeDefined()
    const row = await db.driveFiles.get(fake.find('novel.epub')!.id)
    expect(row).toMatchObject({ sourceId: PICKED_SOURCE, state: 'imported', pickedAt: syncFile(fake).driveBooks[0].addedAt })
    expect((await getDriveState()).lastResult).toBe('1 neues Buch, 1 neues Wort')
    // a second sync downloads nothing again
    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 0, failed: 0 } })
    // downloaded twice in all: picked on A, synced to B
    expect(fake.log.filter(l => l === `GET /drive/v3/files/${fake.find('novel.epub')!.id}`)).toHaveLength(2)
  })

  it('a book removed on one device stays on the others, new devices skip it until it is picked again', async () => {
    const fake = new FakeDrive()
    fake.add({ name: 'a.epub', parents: ['root'], content: 'A' })
    fake.add({ name: 'b.epub', parents: ['root'], content: 'B' })
    await pick(fake, 'a.epub', 'b.epub')
    await syncDrive(device(fake))

    // device B gets both
    const deviceA = await backupDevice()
    await reset()
    await syncDrive(device(fake))
    expect(await ids()).toEqual(['book:a.epub', 'book:b.epub'])
    const deviceB = await backupDevice()

    // back on A: remove a.epub, sync
    await restoreDevice(deviceA)
    await new Promise(r => setTimeout(r, 2))
    await deleteBook('book:a.epub')
    await syncDrive(device(fake))
    const entry = syncFile(fake).driveBooks.find((e: { name: string }) => e.name === 'a.epub')
    expect(entry.removedAt).toBeGreaterThan(entry.addedAt)

    // B keeps its copy
    await restoreDevice(deviceB)
    await syncDrive(device(fake))
    expect(await ids()).toEqual(['book:a.epub', 'book:b.epub'])

    // a new device C only gets b.epub
    await reset()
    await syncDrive(device(fake))
    expect(await ids()).toEqual(['book:b.epub'])

    // picked again on C: active again, a fresh device D gets it
    await new Promise(r => setTimeout(r, 2))
    await pick(fake, 'a.epub')
    await syncDrive(device(fake))
    await reset()
    await syncDrive(device(fake))
    expect(await ids()).toEqual(['book:a.epub', 'book:b.epub'])
  })

  it('takes a book already in the library without download; a file gone from Drive does not stop the rest', async () => {
    const fake = new FakeDrive()
    fake.add({ name: 'have.epub', parents: ['root'], content: 'H' })
    const gone = fake.add({ name: 'gone.epub', parents: ['root'], content: 'G' })
    fake.add({ name: 'new.epub', parents: ['root'], content: 'N' })
    await pick(fake, 'have.epub', 'gone.epub', 'new.epub')
    await syncDrive(device(fake))
    fake.files.delete(gone.id)

    await reset()
    // the same book, opened from the device
    await fakeImport(new File(['H'], 'have.epub'))
    const before = fake.log.length
    const result = await syncDrive(device(fake))
    expect(result).toMatchObject({ books: { imported: 1, failed: 1 } })
    expect(getDriveStatus().error).toContain('gone.epub')
    expect(await ids()).toEqual(['book:have.epub', 'book:new.epub'])
    expect(fake.log.slice(before)).not.toContain(`GET /drive/v3/files/${fake.find('have.epub')!.id}`)
    expect((await db.driveFiles.get(fake.find('have.epub')!.id))?.state).toBe('imported')
    // the missing one is remembered and not asked for again
    expect((await db.driveFiles.get(gone.id))?.state).toBe('error')
    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 0, failed: 0 } })
  })

  it('downloads a picked book again whose file the browser lost; the time it was picked stays', async () => {
    const fake = new FakeDrive()
    fake.add({ name: 'a.epub', parents: ['root'], content: 'A' })
    await pick(fake, 'a.epub')
    await syncDrive(device(fake))
    const before = syncFile(fake).driveBooks
    await lose('book:a.epub')
    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 0, failed: 0, repaired: 1 } })
    expect((await getDriveState()).lastResult).toBe('1 Buch repariert')
    expect(await content('book:a.epub')).toBe('A')
    await syncDrive(device(fake))
    expect(syncFile(fake).driveBooks).toEqual(before)
  })

  it('reads a sync file without driveBooks (private edition, older versions)', async () => {
    const fake = new FakeDrive()
    await word('estimator')
    await syncDrive({ ...device(fake), mode: 'folders' })
    expect(syncFile(fake).driveBooks).toBeUndefined()
    await reset()
    expect(await syncDrive(device(fake))).toMatchObject({ books: { imported: 0 }, merged: { added: 1 } })
  })
})

/** The whole database of one simulated device. */
async function backupDevice() {
  return Promise.all(db.tables.map(async t => ({ name: t.name, rows: await t.toArray() })))
}
async function restoreDevice(saved: Awaited<ReturnType<typeof backupDevice>>) {
  await reset()
  for (const { name, rows } of saved) await db.table(name).bulkPut(rows)
}

describe('findFolders', () => {
  it('finds folders by link, id or name, exact names first', async () => {
    const fake = new FakeDrive()
    const drive = driveClient(fake.token, fake.fetch)
    const mine = fake.folder('Bücher')
    fake.folder('Alte Bücher')
    expect((await findFolders(drive, `https://drive.google.com/drive/folders/${mine.id}?usp=sharing`)).map(f => f.id)).toEqual([mine.id])
    expect((await findFolders(drive, mine.id)).map(f => f.id)).toEqual([mine.id])
    expect((await findFolders(drive, ' bücher ')).map(f => f.name)).toEqual(['Bücher', 'Alte Bücher'])

    await expect(findFolders(drive, 'no-such-folder')).rejects.toThrow('Kein Ordner namens „no-such-folder“')
    await expect(findFolders(drive, 'https://example.com')).rejects.toThrow('kein Link')
    const file = fake.add({ name: 'x.pdf', id: 'aFileIdThatIsLongEnough' })
    await expect(findFolders(drive, file.id)).rejects.toThrow('nicht auf einen Ordner')
  })
})

describe('summarize', () => {
  it('says what changed', () => {
    expect(summarize({ imported: 0, failed: 0 }, null)).toBe('alles aktuell')
    expect(summarize({ imported: 2, failed: 0 }, { terms: 9, added: 3, updated: 1, removed: 2, highlights: 0 })).toBe(
      '2 neue Bücher, 3 neue Wörter, 1 Wort aktualisiert, 2 Wörter gelöscht',
    )
    expect(summarize({ imported: 0, failed: 0 }, { terms: 9, added: 0, updated: 0, removed: 0, highlights: 1 })).toBe(
      '1 Markierung abgeglichen',
    )
  })
})
