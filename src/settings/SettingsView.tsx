import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Lockup } from '../brand/Logo'
import { InstallSection } from '../pwa/InstallButton'
import type { CardType } from '../db/schema'
import { DriveSettings } from '../drive/DriveSettings'
import {
  DictDownloadError,
  downloadDictionary,
  loadIndex,
  offlineStatus,
  type DictIndex,
  type OfflineStatus,
} from '../dict/dictionary'
import { DEFAULT_GEMINI_MODEL } from '../enrich/gemini'
import { features } from '../edition'
import { TRANSLATOR_NAME, usableTranslators, type Translator } from '../translate/deepl'
import { DeeplKeyHelp, GeminiKeyHelp } from '../onboarding/KeyHelp'
import { LegalLinks } from '../legal/LegalLinks'
import { restartOnboarding } from '../onboarding/Onboarding'
import { countPendingTranslations, retryPendingTranslations } from '../translate/pending'
import { download, downloadBackup, restoreBackup, reviewLogCsv, vocabCsv } from '../vocab/export'
import { SettingNumber, SettingText } from './fields'
import { setSetting, useSettings, type DeeplMode } from './settings'

const CARD_LABEL: Record<CardType, string> = {
  'en-de': 'Englisch → Deutsch',
  'de-en': 'Deutsch → Englisch',
  cloze: 'Lückentext mit deinem Satz',
}

const today = () => new Date().toISOString().slice(0, 10)

const mb = (bytes: number) => `${Math.round(bytes / 1e6)} MB`

const LoginLink = ({ show }: { show: boolean }) => (show ? <> · <a href="/login">Anmelden</a></> : null)

function DictionarySection() {
  const [index, setIndex] = useState<DictIndex | null | undefined>(undefined)
  const [status, setStatus] = useState<OfflineStatus | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [error, setError] = useState<{ message: string; login: boolean } | null>(null)

  const refresh = () => void offlineStatus().then(setStatus)
  useEffect(() => {
    void loadIndex().then(setIndex)
    refresh()
  }, [])

  async function download() {
    setError(null)
    setProgress({ done: 0, total: status?.total ?? 0 })
    try {
      await downloadDictionary((done, total) => setProgress({ done, total }))
      void navigator.storage?.persist?.().catch(() => {})
    } catch (e) {
      setError({ message: (e as Error).message, login: e instanceof DictDownloadError && e.login })
    } finally {
      setProgress(null)
      refresh()
    }
  }

  if (index === undefined) return <p className="muted">Offline-Wörterbuch: …</p>
  if (index === null)
    return <p className="muted">Offline-Wörterbuch: fehlt oder nicht erreichbar (lokal: „npm run build:dict“ ausführen)</p>
  const complete = !!status && status.total > 0 && status.stored === status.total
  return (
    <div data-testid="dict-offline">
      <p className="muted">
        Offline-Wörterbuch: {index.source.split(' — ')[0]}, {index.entries.toLocaleString('de-DE')} Stichwörter, Lizenz GPL.
      </p>
      {status && !status.supported && (
        <p className="muted">Komplett offline speichern geht nur, wenn die App über https läuft (nicht über http://192.168…).</p>
      )}
      {status?.supported && complete && <p className="ok">✓ Komplett offline gespeichert</p>}
      {status?.supported && !complete && !progress && (
        <>
          <p className="muted">
            Offline gespeichert: {status.stored} von {status.total} Teilen. Ohne Download lädt die App nur die Teile, die du beim
            Nachschlagen brauchst; offline fehlen dann Wörter mit neuen Anfangsbuchstaben.
          </p>
          <div className="row">
            <button onClick={() => void download()} data-testid="dict-download">
              Ganzes Wörterbuch offline speichern{status.bytes ? ` (ca. ${mb(status.bytes)})` : ''}
            </button>
            <span className="muted">am besten im WLAN</span>
          </div>
        </>
      )}
      {progress && (
        <div className="row">
          <progress value={progress.done} max={progress.total || 1} />
          <span>
            Lade … {progress.done} / {progress.total}
          </span>
        </div>
      )}
      {error && (
        <p className="warn">
          {error.message}
          <LoginLink show={error.login} />
          {status && status.stored > 0 ? ' – ein erneuter Versuch macht dort weiter, wo er aufgehört hat.' : ''}
        </p>
      )}
    </div>
  )
}

function PendingTranslations() {
  const pending = useLiveQuery(countPendingTranslations, [], 0)
  const [msg, setMsg] = useState<{ text: string; login?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)
  if (!pending && !msg) return null
  async function retry() {
    setBusy(true)
    const r = await retryPendingTranslations()
    setBusy(false)
    setMsg(r.failed ? { text: `${r.done} nachgeholt, dann Fehler: ${r.failed}`, login: /angemeldet/.test(r.failed) } : { text: `${r.done} nachgeholt.` })
  }
  return (
    <div className="row" data-testid="deepl-pending-settings">
      {pending > 0 && <span>{pending} gespeicherte Wörter warten auf die Übersetzung im Satz.</span>}
      {pending > 0 && (
        <button disabled={busy} onClick={() => void retry()}>
          Jetzt nachholen
        </button>
      )}
      {msg && (
        <span className={msg.text.includes('Fehler') ? 'warn' : 'ok'}>
          {msg.text}
          <LoginLink show={!!msg.login} />
        </span>
      )}
    </div>
  )
}

function PersistentStorage() {
  const [persisted, setPersisted] = useState<boolean | null>(null)
  const [denied, setDenied] = useState(false)
  useEffect(() => {
    void navigator.storage?.persisted?.().then(setPersisted, () => {})
  }, [])
  if (persisted === null) return null
  if (persisted)
    return <p className="ok">✓ Dauerhafter Speicher: Der Browser löscht diese Daten nicht von sich aus, auch nicht bei Platzmangel.</p>
  return (
    <div data-testid="storage-persist">
      <p className="warn">
        Speicher nicht dauerhaft: Wird der Platz knapp, darf der Browser Bücher und Vokabeln löschen. Chrome erlaubt dauerhaften
        Speicher meist erst, wenn die App installiert ist.
      </p>
      <div className="row">
        <button
          onClick={() =>
            void navigator.storage.persist().then(ok => {
              setPersisted(ok)
              setDenied(!ok)
            })
          }
        >
          Dauerhaften Speicher anfordern
        </button>
        {denied && <span className="muted">Abgelehnt. Installiere die App (Chrome-Menü → App installieren) und versuch es dann noch einmal.</span>}
      </div>
    </div>
  )
}

function GeminiSection() {
  return (
    <>
      <GeminiKeyHelp />
      <label className="field">
        <span className="label">Modell</span>
        <SettingText
          name="geminiModel"
          autoComplete="off"
          spellCheck={false}
          placeholder={DEFAULT_GEMINI_MODEL}
          data-testid="gemini-model"
        />
      </label>
      <p className="muted">
        Standard „{DEFAULT_GEMINI_MODEL}“ hat das größte Gratis-Kontingent; „gemini-flash-latest“ ist gründlicher, erlaubt
        kostenlos aber nur wenige Anfragen am Tag.
      </p>
    </>
  )
}

/** `section`: id of a heading to scroll to (route #/settings/<section>, e.g. from "DeepL-Key eintragen") */
export function SettingsView({ section }: { section?: string } = {}) {
  const s = useSettings()
  const [storage, setStorage] = useState('')
  const [msg, setMsg] = useState('')
  const restoreInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (section) document.getElementById(section)?.scrollIntoView({ block: 'start' })
  }, [section])

  useEffect(() => {
    void navigator.storage?.estimate?.().then(e => {
      if (e.usage !== undefined) setStorage(`${(e.usage / 1e6).toFixed(0)} MB belegt`)
    })
  }, [])

  return (
    <section className="settings">
      <h1>Einstellungen</h1>

      <h2>App</h2>
      <InstallSection />
      {features.onboarding && (
        <div className="row">
          <button onClick={() => void restartOnboarding()} data-testid="setup-restart">
            Einrichtung erneut starten
          </button>
          <span className="muted">Keys und Installation Schritt für Schritt, wie beim ersten Start.</span>
        </div>
      )}

      <h2 id="deepl">Übersetzung</h2>
      <DeeplKeyHelp />
      <label className="field">
        <span className="label">Im Satz übersetzen</span>
        <select
          value={s.deeplMode}
          onChange={e => void setSetting('deeplMode', e.target.value as DeeplMode)}
          data-testid="deepl-mode"
        >
          <option value="manual">Nur auf Knopfdruck, sonst Wörterbuch</option>
          <option value="fallback">Automatisch, wenn das Wörterbuch nichts findet (nur Wörter)</option>
          <option value="always">Immer automatisch (Wörter und Sätze)</option>
        </select>
      </label>
      {usableTranslators(s).length > 1 && (
        <>
          <label className="field">
            <span className="label">Bevorzugter Übersetzer</span>
            <select
              value={s.translator}
              onChange={e => void setSetting('translator', e.target.value as Translator)}
              data-testid="translator"
            >
              <option value="deepl">{TRANSLATOR_NAME.deepl}</option>
              <option value="gemini">{TRANSLATOR_NAME.gemini}</option>
            </select>
          </label>
          <p className="muted">
            Beim Nachschlagen stehen beide zur Wahl. Der bevorzugte übersetzt, wenn die App von selbst fragt; ist sein
            Kontingent aufgebraucht, springt der andere ein.
          </p>
        </>
      )}
      <p className="muted">
        Markierst du im Übersetzen-Modus einen ganzen Satz oder mehr, geht der ganze Text an den Übersetzer. Bei DeepL
        zählt er voll zum Kontingent. Bei Gemini ist jede Übersetzung eine Anfrage, „Immer automatisch“ braucht das
        Tageskontingent also schnell auf.
      </p>
      {features.appTokenField && (
        <label className="field">
          <span className="label">
            App-Token (nur nötig, wenn auf dem Server APP_TOKEN gesetzt ist; mit Passwortschutz überflüssig)
          </span>
          <SettingText name="appToken" type="password" autoComplete="off" />
        </label>
      )}
      <PendingTranslations />

      <h2 id="gemini">Live-KI (Gemini)</h2>
      <GeminiSection />

      <h2>Wörterbuch</h2>
      <DictionarySection />

      <h2>Lesen & Speichern</h2>
      <label className="check">
        <input type="checkbox" checked={s.autoSave} onChange={e => void setSetting('autoSave', e.target.checked)} />
        Nachgeschlagene Wörter automatisch speichern
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={s.markVocab}
          onChange={e => void setSetting('markVocab', e.target.checked)}
          data-testid="mark-vocab"
        />
        Gespeicherte Wörter im Text unterstreichen
      </label>
      <p className="muted">
        Kräftig: neu oder noch unsicher. Blass: schon öfter gewusst. Bekannte und ignorierte Wörter bleiben ohne
        Linie. Im Buch schaltet ein Tipp mit drei Fingern (Taste w) das ein und aus.
      </p>

      <h2>Quiz</h2>
      <p className="muted">
        Kartentypen (Englisch → Deutsch, Deutsch → Englisch, Lückentext) wählst du oben im Quiz. Gerade gewählt:{' '}
        {s.cardTypes.map(t => CARD_LABEL[t]).join(', ')}.
      </p>
      <label className="field inline">
        <span className="label">Neue Karten pro Tag</span>
        <SettingNumber name="newCardsPerDay" min={0} max={200} data-testid="new-cards-per-day" />
      </label>

      <h2 id="drive">Google Drive</h2>
      <DriveSettings />

      <h2>Daten</h2>
      <p className="muted">
        Alles liegt lokal in diesem Browser{storage ? ` (${storage})` : ''}. Sicherungen enthalten Vokabeln, Kontexte und
        Lernstand, aber keine Bücher. So kannst du den Stand auch auf ein anderes Gerät übertragen.
        {' '}
        <span data-testid="backup-last">
          {s.lastBackupAt
            ? `Letzte Sicherung von diesem Gerät: ${new Date(s.lastBackupAt).toLocaleDateString('de-AT')}.`
            : 'Von diesem Gerät noch keine Sicherung.'}
        </span>
      </p>
      <PersistentStorage />
      <div className="row">
        <button onClick={() => void downloadBackup()} data-testid="backup-download">
          Sicherung herunterladen
        </button>
        <button onClick={() => restoreInput.current?.click()}>Sicherung einspielen</button>
        <input
          ref={restoreInput}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={e => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (f)
              void f
                .text()
                .then(restoreBackup)
                .then(r => setMsg(`${r.terms} Wörter eingespielt.`))
                .catch(err => setMsg(`Fehler: ${(err as Error).message}`))
          }}
        />
      </div>
      <div className="row">
        <button onClick={() => void vocabCsv().then(c => download(`vokabeln-${today()}.csv`, c, 'text/csv'))}>Vokabeln als CSV</button>
        <button onClick={() => void reviewLogCsv().then(c => download(`wiederholungen-${today()}.csv`, c, 'text/csv'))}>
          Wiederholungen als CSV (z. B. für R)
        </button>
      </div>
      {msg && <p className="ok">{msg}</p>}

      <footer className="about">
        <Lockup />
        <p className="muted">EPUB und PDF lesen, Wörter im Satz nachschlagen, mit FSRS wiederholen.</p>
        <LegalLinks />
      </footer>
    </section>
  )
}
