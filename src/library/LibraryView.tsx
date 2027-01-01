import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Emblem, Glyph } from '../brand/Logo'
import { InstallButton } from '../pwa/InstallButton'
import { allBooks, deleteBook, quizBooks, type QuizBook } from '../db/repo'
import { db, type Book } from '../db/schema'
import { booksFolders, DriveBar } from '../drive/DriveBar'
import { useDriveState } from '../drive/driveSync'
import { pickerConfigured, preloadGis, takeLogin } from '../drive/googleAuth'
import { importFromDrive, preloadPicker, type PickProgress } from '../drive/picker'
import { booksBySource } from '../drive/syncBooks'
import { features } from '../edition'
import { href, navigate } from '../router'
import { setSetting, useSettings } from '../settings/settings'
import { BackupReminder } from './BackupReminder'
import { HomeScreenHint } from './HomeScreenHint'
import { libraryGroups, type LibraryGroup } from './groups'
import { fileReadable, importBook } from './importBook'

const ACCEPT = '.epub,.pdf,.mobi,.azw3,.azw,.fb2,.fbz,.cbz'

function Cover({ book }: { book: Book }) {
  const url = useMemo(() => (book.cover ? URL.createObjectURL(book.cover) : null), [book.cover])
  // the browser can lose the cover along with the book's file
  const [broken, setBroken] = useState('')
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url)
  }, [url])
  if (url && broken !== url) return <img src={url} alt="" className="cover" onError={() => setBroken(url)} />
  return (
    <div className="cover cover-placeholder">
      <Glyph />
      <span>{book.format.toUpperCase()}</span>
    </div>
  )
}

/** Ids of the books whose file the browser lost (fileReadable); checked again whenever the list changes. */
function useLostBooks(books: Book[] | undefined): Set<string> {
  const [lost, setLost] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!books) return
    let current = true
    void Promise.all(books.map(async b => ((await fileReadable(b.file)) ? null : b.id))).then(ids => {
      if (current) setLost(new Set(ids.filter(id => id !== null)))
    })
    return () => {
      current = false
    }
  }, [books])
  return lost
}

/** The book's own quiz: only words saved while reading it. */
function BookQuizLink({ quiz }: { quiz?: QuizBook }) {
  if (!quiz) return null
  return (
    <a className="book-quiz" href={href({ name: 'quiz', bookId: quiz.bookId })} data-testid="book-quiz">
      Quiz · {quiz.due ? `${quiz.due} fällig` : `${quiz.terms} Wörter`}
    </a>
  )
}

/** Chips "Alle · Blatt-Reader · Uni · Sonstige"; only shown when the books come from more than one place. */
function GroupFilter({ total, groups, active }: { total: number; groups: LibraryGroup[]; active: string }) {
  const chip = (key: string, name: string, count: number) => (
    <button key={key} type="button" className="chip" aria-pressed={active === key} onClick={() => void setSetting('libraryFilter', key)}>
      {name} <span className="chip-count">{count}</span>
    </button>
  )
  return (
    <div className="chips" role="group" aria-label="Bücher nach Ordner filtern" data-testid="library-filter">
      {chip('', 'Alle', total)}
      {groups.map(g => chip(g.key, g.name, g.bookIds.size))}
    </div>
  )
}

export function LibraryView() {
  const books = useLiveQuery(allBooks, [])
  const lost = useLostBooks(books)
  const quiz = useLiveQuery(async () => new Map((await quizBooks()).map(q => [q.bookId, q])), [])
  const drive = useDriveState()
  const bySource = useLiveQuery(booksBySource, [])
  const { libraryFilter } = useSettings()
  const groups = useMemo(
    () => (books && bySource && drive?.connected && features.driveMode === 'folders' ? libraryGroups(books.map(b => b.id), booksFolders(drive), bySource) : []),
    [books, bySource, drive],
  )
  const showFilter = groups.length > 1
  const activeGroup = showFilter ? groups.find(g => g.key === libraryFilter) : undefined
  const shown = activeGroup ? books?.filter(b => activeGroup.bookIds.has(b.id)) : books
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [dragging, setDragging] = useState(false)
  const picker = pickerConfigured()
  const [fromDrive, setFromDrive] = useState<PickProgress | null>(null)
  useEffect(() => {
    if (!picker) return
    // loaded before the tap, so Google's login popup and picker open without delay; only once the user
    // signed in to Google on this device (before, the first tap loads them: nothing goes to Google unasked)
    preloadGis()
    preloadPicker()
    // back from Google's login (iPad, iPhone): on to the picker the user asked for
    const login = takeLogin('pick')
    if (login?.error) setError(login.error)
    else if (login) void pickFromDrive()
  }, [picker])

  /** "Aus Google Drive": Google's picker, then the picked books are downloaded and imported. */
  async function pickFromDrive() {
    setError('')
    setFromDrive({ done: 0, total: 0 })
    try {
      const { books: got, failed, lastError } = await importFromDrive(setFromDrive)
      if (failed) setError(failed > 1 ? `${failed} Dateien nicht geladen. ${lastError}` : lastError!)
      else if (got.length === 1) navigate({ name: 'read', bookId: got[0].id })
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setFromDrive(null)
    }
  }

  async function handleFiles(fileList: FileList | File[]) {
    // copy first: resetting the <input> empties its FileList
    const files = Array.from(fileList)
    setError('')
    setBusy(true)
    let last: Book | undefined
    for (const file of files) {
      try {
        last = await importBook(file)
      } catch (e) {
        console.error(e)
        setError(`„${file.name}“ konnte nicht geöffnet werden: ${(e as Error).message}`)
      }
    }
    setBusy(false)
    if (last && files.length === 1) navigate({ name: 'read', bookId: last.id })
  }

  return (
    <section
      className={`library ${dragging ? 'dragging' : ''}`}
      onDragOver={e => {
        e.preventDefault()
        setDragging(true)
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={e => {
        e.preventDefault()
        setDragging(false)
        if (e.dataTransfer.files.length) void handleFiles(e.dataTransfer.files)
      }}
    >
      <header className="page-head">
        <h1>Bibliothek</h1>
        <button className="primary" onClick={() => input.current?.click()} disabled={busy}>
          {busy ? 'Importiere …' : '+ Buch öffnen'}
        </button>
        {picker && (
          <button onClick={() => void pickFromDrive()} disabled={!!fromDrive} data-testid="drive-pick">
            {!fromDrive
              ? 'Aus Google Drive'
              : fromDrive.total
                ? `Lade ${Math.min(fromDrive.done + 1, fromDrive.total)} von ${fromDrive.total} …`
                : 'Google Drive …'}
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          hidden
          data-testid="book-input"
          onChange={e => {
            if (e.target.files?.length) void handleFiles(e.target.files)
            e.target.value = ''
          }}
        />
      </header>
      <DriveBar />
      <HomeScreenHint />
      <BackupReminder />
      {showFilter && books && <GroupFilter total={books.length} groups={groups} active={activeGroup?.key ?? ''} />}
      {error && <p className="error">{error}</p>}
      {books && books.length === 0 && (
        <div className="empty">
          <Emblem />
          <p>
            Noch keine Bücher. Öffne eine EPUB- oder PDF-Datei (oder zieh sie hierher)
            {picker ? ' oder hol sie aus deinem Google Drive' : ''}.
          </p>
          <p className="muted">Die Dateien bleiben auf diesem Gerät, im Speicher des Browsers.</p>
          <InstallButton className="primary" />
        </div>
      )}
      <ul className="book-grid">
        {shown?.map(book => (
          <li key={book.id} className="book">
            <button className="book-open" onClick={() => navigate({ name: 'read', bookId: book.id })}>
              <Cover book={book} />
              <span className="book-title">{book.title}</span>
              {book.author && <span className="book-author">{book.author}</span>}
              {lost.has(book.id) && <span className="book-lost warn">Datei fehlt – antippen</span>}
              <span className="progress-bar">
                <span style={{ width: `${Math.round((book.progress ?? 0) * 100)}%` }} />
              </span>
            </button>
            <BookQuizLink quiz={quiz?.get(book.id)} />
            <button
              className="icon danger"
              title="Buch entfernen"
              onClick={async () => {
                const fromDrive = await db.driveFiles.where('bookId').equals(book.id).count()
                const note = !fromDrive
                  ? ''
                  : features.driveMode === 'folders'
                    ? ' Aus Google Drive wird es nicht wieder geladen (Einstellungen → Google Drive → Wieder laden).'
                    : drive?.connected
                      ? ' Auf deinen anderen Geräten bleibt es, neue Geräte laden es nicht mehr. Mit „Aus Google Drive“ holst du es wieder.'
                      : ''
                if (confirm(`„${book.title}“ aus der Bibliothek entfernen? Deine Vokabeln bleiben erhalten.${note}`)) void deleteBook(book.id)
              }}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
