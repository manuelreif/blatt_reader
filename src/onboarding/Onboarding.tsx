// Setup assistant of the public edition (features.onboarding): shown on the first start of every device
// (App.tsx) and again from the settings ("Einrichtung erneut starten", route #/setup).
//
// Order on purpose: the keys come first, the installation last. Chrome fires `beforeinstallprompt` only
// after a tap and some time on the page (web.dev install criteria); by the install step both are usually
// given, so the button is there. Scanning a QR code can never open the install dialog right away.
//
// Progress is stored in LOCAL_SETTING_KEYS (onboardingStep, onboardingDone): keys and installation are per
// device, and whoever installs mid-way finds the assistant on the same step inside the installed app (same
// origin, same IndexedDB).

import { useLiveQuery } from 'dexie-react-hooks'
import type { ReactNode } from 'react'
import { Emblem, Lockup } from '../brand/Logo'
import { LegalLinks } from '../legal/LegalLinks'
import { InstallButton, InstallHelp } from '../pwa/InstallButton'
import { isAppleTouch } from '../util/platform'
import { useInstallPrompt } from '../pwa/install'
import { navigate } from '../router'
import { getSettings, setSetting, useSettings } from '../settings/settings'
import { DeeplKeyHelp, GeminiKeyHelp } from './KeyHelp'

export const STEPS = ['Start', 'DeepL', 'Gemini', 'App', 'Fertig'] as const

/** Clamps a stored step (an old or broken value must not leave the assistant empty). */
export const clampStep = (n: unknown): number =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(Math.max(0, Math.round(n)), STEPS.length - 1) : 0

/**
 * Navigates first: App.tsx shows the library as soon as onboardingDone is stored, and a navigation after
 * the writes could pull someone who opened another page in between (e.g. the settings) back to the library.
 */
export async function finishOnboarding() {
  navigate({ name: 'library' })
  await setSetting('onboardingDone', true)
  await setSetting('onboardingStep', 0)
}

export async function restartOnboarding() {
  await setSetting('onboardingStep', 0)
  navigate({ name: 'setup' })
}

function goTo(step: number) {
  void setSetting('onboardingStep', clampStep(step))
  window.scrollTo?.(0, 0)
}

function Progress({ step }: { step: number }) {
  return (
    <ol className="setup-steps" aria-label={`Schritt ${step + 1} von ${STEPS.length}`}>
      {STEPS.map((label, i) => (
        <li key={label} className={i === step ? 'current' : i < step ? 'done' : undefined} aria-current={i === step ? 'step' : undefined}>
          {label}
        </li>
      ))}
    </ol>
  )
}

function StepNav({ step, next, children }: { step: number; next?: string; children?: ReactNode }) {
  return (
    <div className="setup-nav">
      {step > 0 ? (
        <button onClick={() => goTo(step - 1)} data-testid="setup-back">
          Zurück
        </button>
      ) : (
        <span />
      )}
      {children ??
        (next && (
          <button className="primary" onClick={() => goTo(step + 1)} data-testid="setup-next">
            {next}
          </button>
        ))}
    </div>
  )
}

export function Onboarding() {
  const stored = useLiveQuery(async () => (await getSettings()).onboardingStep, [])
  const s = useSettings()
  const install = useInstallPrompt()
  if (stored === undefined) return null // still loading: no flash of the first step
  const step = clampStep(stored)
  const hasDeepl = s.deeplKey.trim() !== ''
  const hasGemini = s.geminiKey.trim() !== ''

  return (
    <section className="onboarding" data-testid="onboarding">
      <header className="onboarding-head">
        <Lockup />
        {step < STEPS.length - 1 && (
          <button
            className="link"
            onClick={() => void finishOnboarding()}
            aria-label="Einrichtung überspringen"
            data-testid="setup-skip"
          >
            Überspringen
          </button>
        )}
      </header>
      <Progress step={step} />

      {step === 0 && (
        <>
          <Emblem className="onboarding-emblem" />
          <h1>Willkommen beim Blatt-Reader</h1>
          <p>Lies englische Bücher (EPUB und PDF) und lerne die Wörter, die dir darin begegnen:</p>
          <ul>
            <li>
              <b>Antippen:</b> Wort im Buch antippen, die Übersetzung kommt aus dem Offline-Wörterbuch, auf Wunsch von DeepL
              (oder Gemini) passend zum Satz.
            </li>
            <li>
              <b>Speichern:</b> das Wort mit seinem Satz in deine Vokabeln.
            </li>
            <li>
              <b>Üben:</b> im Quiz, jedes Wort wieder dann, wenn du es sonst vergessen würdest.
            </li>
          </ul>
          <p>
            Deine Bücher und Vokabeln bleiben auf diesem Gerät, ein Konto gibt es nicht. Sichern kannst du sie jederzeit als
            Datei (Einstellungen → Daten).
          </p>
          <p className="muted">
            Gleich fragt die App nach zwei kostenlosen Keys, für DeepL und für Gemini. Beide sind freiwillig, „Später“ geht
            immer, und alles lässt sich in den Einstellungen nachholen.
          </p>
          <LegalLinks />
          <StepNav step={step} next="Los geht’s" />
        </>
      )}

      {step === 1 && (
        <>
          <h1>Übersetzung mit DeepL</h1>
          <DeeplKeyHelp openWithoutKey />
          <StepNav step={step} next={hasDeepl ? 'Weiter' : 'Später'} />
        </>
      )}

      {step === 2 && (
        <>
          <h1>Live-KI mit Gemini</h1>
          <GeminiKeyHelp openWithoutKey />
          <StepNav step={step} next={hasGemini ? 'Weiter' : 'Später'} />
        </>
      )}

      {step === 3 && (
        <>
          <h1>App installieren</h1>
          {install.installed ? (
            <p className="ok" data-testid="setup-installed">
              ✓ Läuft schon als installierte App.
            </p>
          ) : (
            <>
              <p>
                Installiert startet der Blatt-Reader wie eine eigene App: mit Symbol auf dem Startbildschirm, ohne
                Browserleiste und auch ohne Internet. Der Browser löscht die Daten einer installierten App außerdem nicht so
                leicht.
              </p>
              {install.canInstall ? (
                <div className="row">
                  <InstallButton className="primary" />
                </div>
              ) : (
                <p className="muted">
                  Dein Browser bietet die Installation gerade nicht direkt an. Manchmal erscheint der Knopf nach ein paar
                  Sekunden hier noch, sonst geht es über das Menü:
                </p>
              )}
              <InstallHelp open={!install.canInstall} />
              <p className="muted">
                {isAppleTouch()
                  ? 'Am iPad und iPhone beginnt die App am Home-Bildschirm mit eigenem, leerem Speicher: Starte sie danach von dort und trag deine Keys dort ein.'
                  : 'Was du schon eingetragen hast, ist danach auch in der App da.'}
              </p>
            </>
          )}
          <StepNav step={step} next={install.installed ? 'Weiter' : 'Später'} />
        </>
      )}

      {step === 4 && (
        <>
          <h1>Fertig</h1>
          <ul className="setup-summary" data-testid="setup-summary">
            <li>{hasDeepl ? '✓ DeepL: eigener Key eingetragen' : '– DeepL: noch kein Key (Einstellungen → Übersetzung)'}</li>
            <li>{hasGemini ? '✓ Gemini: eigener Key eingetragen' : '– Gemini: kein Key, anreichern geht per Copy-Paste'}</li>
            <li>{install.installed ? '✓ Als App installiert' : '– Nicht installiert (geht jederzeit über das Browsermenü)'}</li>
          </ul>
          <p>Jetzt dein erstes Buch: In der Bibliothek „+ Buch öffnen“ tippen und eine EPUB- oder PDF-Datei wählen.</p>
          <StepNav step={step}>
            <button className="primary" onClick={() => void finishOnboarding()} data-testid="setup-finish">
              Zur Bibliothek
            </button>
          </StepNav>
        </>
      )}
    </section>
  )
}
