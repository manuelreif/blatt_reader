import { useLiveQuery } from 'dexie-react-hooks'
import { useInstallPrompt } from '../pwa/install'
import { getSettings, setSetting } from '../settings/settings'
import { isAppleTouch } from '../util/platform'

/**
 * In the library on iPad and iPhone, while the app runs in a browser tab: WebKit deletes everything a website
 * stored after 7 days without a visit (webkit.org/tracking-prevention), except for apps on the home
 * screen. Those have a storage of their own, so the hint should come before the first book.
 */
export function HomeScreenHint() {
  const { installed } = useInstallPrompt()
  // undefined while loading: no flicker for those who closed it
  const off = useLiveQuery(async () => (await getSettings()).homeScreenHintOff, [])
  if (installed || off !== false || !isAppleTouch()) return null
  return (
    <div className="backup-reminder" role="status" data-testid="home-screen-hint">
      <p>
        <b>Leg den Blatt-Reader auf den Home-Bildschirm:</b> Teilen-Symbol → „Zum Home-Bildschirm“ → „Hinzufügen“. Im Browser
        können iPad und iPhone deine Bücher und Vokabeln löschen, wenn du eine Woche nicht hier warst, am Home-Bildschirm
        bleiben sie. Die App beginnt dort leer, mach es also am besten, bevor du Bücher lädst.
      </p>
      <div className="row">
        <button onClick={() => void setSetting('homeScreenHintOff', true)}>Verstanden</button>
      </div>
    </div>
  )
}
