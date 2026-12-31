import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect } from 'react'
import { APP_NAME, Lockup } from './brand/Logo'
import { countDue } from './db/repo'
import { db } from './db/schema'
import { startSync, syncDrive } from './drive/driveSync'
import { features } from './edition'
import { EnrichView } from './enrich/EnrichView'
import { LibraryView } from './library/LibraryView'
import { Onboarding } from './onboarding/Onboarding'
import { QuizView } from './quiz/QuizView'
import { ReaderView } from './reader/ReaderView'
import { href, useRoute, type Route } from './router'
import { getSettings } from './settings/settings'
import { SettingsView } from './settings/SettingsView'
import { retryPendingTranslations } from './translate/pending'
import { VocabView } from './vocab/VocabView'

function Nav({ route }: { route: Route }) {
  // the card types chosen in the quiz (the tile quiz asks a part of them)
  const due = useLiveQuery(async () => countDue(new Date(), undefined, (await getSettings()).cardTypes), [], 0)
  const unenriched = useLiveQuery(() => db.terms.filter(t => !t.enrichedAt && t.status !== 0).count(), [], 0)
  const items: { route: Route; label: string; badge?: number }[] = [
    { route: { name: 'library' }, label: 'Bibliothek' },
    { route: { name: 'vocab' }, label: 'Vokabeln' },
    { route: { name: 'quiz' }, label: 'Quiz', badge: due },
    { route: { name: 'enrich' }, label: 'Anreichern', badge: unenriched },
    { route: { name: 'settings' }, label: 'Einstellungen' },
  ]
  return (
    <nav className="nav">
      <a className="brand" href={href({ name: 'library' })} title={APP_NAME} aria-label={APP_NAME}>
        <Lockup />
      </a>
      {items.map(it => (
        <a key={it.route.name} href={href(it.route)} className={route.name === it.route.name ? 'active' : ''}>
          {it.label}
          {it.badge ? <span className="badge">{it.badge}</span> : null}
        </a>
      ))}
    </nav>
  )
}

export function App() {
  const route = useRoute()
  useEffect(() => {
    // ask the browser not to evict books and vocabulary under storage pressure
    navigator.storage?.persist?.().catch(() => {})
    // DeepL translations for words saved while offline; Google Drive sync while the
    // last login is still valid (otherwise the library shows a button)
    const retry = () => {
      void retryPendingTranslations()
      void syncDrive()
    }
    void retryPendingTranslations()
    startSync()
    window.addEventListener('online', retry)
    return () => window.removeEventListener('online', retry)
  }, [])
  // public edition: the setup assistant on the first start of a device (undefined while loading, so the
  // library does not flash first; the private edition knows the answer without asking the database)
  const setupDone = useLiveQuery(
    async () => !features.onboarding || (await getSettings()).onboardingDone,
    [],
    features.onboarding ? undefined : true,
  )
  if (route.name === 'read') return <ReaderView key={route.bookId} bookId={route.bookId} cfi={route.cfi} />
  if (setupDone === undefined) return null
  if (route.name === 'setup' || !setupDone)
    return (
      <div className="app">
        <main className="page">
          <Onboarding />
        </main>
      </div>
    )
  return (
    <div className="app">
      <Nav route={route} />
      <main className="page">
        {route.name === 'library' && <LibraryView />}
        {route.name === 'vocab' && <VocabView termId={route.termId} />}
        {route.name === 'quiz' && <QuizView key={route.bookId ?? ''} bookId={route.bookId} />}
        {route.name === 'enrich' && <EnrichView />}
        {route.name === 'settings' && <SettingsView section={route.section} />}
      </main>
    </div>
  )
}
