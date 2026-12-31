import { features } from '../edition'
import { isAppleTouch } from '../util/platform'
import { promptInstall, useInstallPrompt } from './install'

/** Button that appears only while the browser offers installation. */
export function InstallButton({ className }: { className?: string }) {
  const { canInstall } = useInstallPrompt()
  if (!canInstall) return null
  return (
    <button className={className} onClick={() => void promptInstall()} data-testid="install-app">
      App installieren
    </button>
  )
}

/** The way for iPad and iPhone; on those devices it comes first. */
const AppleSteps = () => (
  <li>
    <b>iPad, iPhone</b> (Safari oder Chrome, noch nicht am Gerät getestet): Teilen-Symbol, manchmal unter „⋯“ → „Zum
    Home-Bildschirm“ → „Hinzufügen“. Das legt nur ein Symbol an, mit dem App Store hat es nichts zu tun. Auf Geräten von
    Schule oder Firma kann es gesperrt sein. Die App beginnt dort mit leerem Speicher: am besten hinzufügen, bevor du
    Keys einträgst und Bücher lädst.
  </li>
)

/**
 * Where the browsers keep "install" when they do not offer it to the app (no `beforeinstallprompt`:
 * Chrome before its engagement check, Samsung Internet, Firefox, Safari, in-app views of other apps).
 * Menu names as of 12/2026; they vary between versions, the device checklist in docs/stand.md checks them.
 */
export function InstallHelp({ open = false }: { open?: boolean }) {
  const apple = isAppleTouch()
  return (
    <details className="key-guide" open={open} data-testid="install-hint">
      <summary>So installierst du die App über das Browsermenü</summary>
      <ul>
        {apple && <AppleSteps />}
        <li>
          <b>Chrome (Android):</b> Menü ⋮ → „App installieren“, oder „Zum Startbildschirm hinzufügen“ → „Installieren“.
        </li>
        <li>
          <b>Chrome, Edge (Computer):</b> das Installieren-Symbol rechts in der Adressleiste, sonst im Menü unter „Apps“ bzw.
          „Streamen, speichern und teilen“.
        </li>
        <li>
          <b>Samsung Internet:</b> Menü ≡ → „Seite hinzufügen zu“ → „Startbildschirm“.
        </li>
        <li>
          <b>Firefox (Android):</b> Menü ⋮ → „Zum Startbildschirm hinzufügen“. Firefox am Computer installiert keine Apps,
          dort läuft der Blatt-Reader als Website.
        </li>
        <li>
          <b>Aus einer anderen App geöffnet</b> (QR-Scanner, Messenger): erst „Im Browser öffnen“ wählen, dann wie oben.
        </li>
        {!apple && <AppleSteps />}
      </ul>
      {features.passwordGate && <p className="muted">Der Browser bietet das erst nach dem Anmelden und einmal Neuladen an.</p>}
    </details>
  )
}

/** Settings section: button, "installed" note, or where to find it in the browser menu. */
export function InstallSection() {
  const { canInstall, installed } = useInstallPrompt()
  if (installed) return <p className="ok">✓ Läuft als installierte App.</p>
  return (
    <>
      <p className="muted">
        Installiert startet der Blatt-Reader wie eine eigene App, ohne Browserleiste, und der Browser löscht seine Daten
        nicht so leicht.
      </p>
      {canInstall ? (
        <div className="row">
          <InstallButton className="primary" />
        </div>
      ) : (
        <InstallHelp />
      )}
    </>
  )
}
