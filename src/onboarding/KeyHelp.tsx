// Getting your own DeepL and Gemini key, step by step: what the key is good for, what happens without
// it, a numbered guide with links, the input and a test. Used by the settings (both editions) and by
// the setup assistant of the public edition (Onboarding.tsx), so the guide exists only once.
//
// Facts in the texts were checked on 08.12.2026 (docs/veroeffentlichen.md, section "Keys"):
// DeepL's quickstart links the key page https://www.deepl.com/your-account/keys; free keys end in ":fx"
// (server/translate.ts picks the endpoint by that). Gemini API terms (effective 23.03.2026): for users
// in the EEA, Switzerland and the UK the data terms of the paid services apply to the free quota too.

import { useState, type ReactNode } from 'react'
import { features } from '../edition'
import { SettingText } from '../settings/fields'
import { useSettings, useStoredSettings } from '../settings/settings'
import { deeplUsable, translateWithDeepl, TranslateError } from '../translate/deepl'
import { translateWithGemini } from '../translate/geminiTranslate'

export const DEEPL_SIGNUP_URL = 'https://www.deepl.com/de/pro-api'
export const DEEPL_KEYS_URL = 'https://www.deepl.com/your-account/keys'
export const GEMINI_KEYS_URL = 'https://aistudio.google.com/apikey'

const Ext = ({ href, children }: { href: string; children: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener">
    {children}
  </a>
)

/**
 * The numbered steps, open while no key is there (where `openWithoutKey`). Decided once, when the settings
 * have loaded: folding away as soon as the first character is typed or pasted would pull the input below
 * up under the finger.
 */
function Guide({ title, open, children }: { title: string; open: boolean | undefined; children: ReactNode }) {
  const [initial, setInitial] = useState(open)
  if (initial === undefined && open !== undefined) setInitial(open)
  if (initial === undefined) return null // settings still loading: no flash of the wrong state
  return (
    <details className="key-guide" open={initial}>
      <summary>{title}</summary>
      <ol>{children}</ol>
    </details>
  )
}

/** `openWithoutKey`: the guide starts open when this device has no key yet (default: where a key is needed). */
export function DeeplKeyHelp({ openWithoutKey }: { openWithoutKey?: boolean }) {
  const s = useSettings()
  const loaded = useStoredSettings()
  const [test, setTest] = useState<{ text: string; ok?: boolean; login?: boolean }>({ text: '' })
  const needsOwn = !features.serverDeeplKey

  async function testDeepl() {
    setTest({ text: 'Teste …' })
    try {
      // DeepL itself, never from the cache and without Gemini stepping in
      const r = await translateWithDeepl('bank', 'We had a picnic on the bank of the river.', s)
      const notes = [
        r.billedCharacters !== undefined ? `abgerechnet: ${r.billedCharacters} Zeichen` : '',
        r.keySource === 'own' ? 'eigener Key' : r.keySource === 'server' ? 'Key des Servers' : '',
      ].filter(Boolean)
      setTest({ ok: true, text: `OK: „bank“ → „${r.translation}“${notes.length ? ` (${notes.join(', ')})` : ''}` })
    } catch (e) {
      setTest({ text: `Fehler: ${(e as Error).message}`, login: e instanceof TranslateError && e.login })
    }
  }

  return (
    <div className="key-help" data-testid="deepl-help">
      <p>
        {needsOwn
          ? 'Mit DeepL übersetzt die App ein Wort passend zu seinem Satz („bank“ am Fluss → „Ufer“, nicht „Bank“). Ohne Key bekommst du die Einträge aus dem Offline-Wörterbuch, mit einem Gemini-Key (weiter unten) übersetzt Gemini im Satz.'
          : 'Optional: Mit einem eigenen Key übersetzt DeepL auf diesem Gerät über dein Konto statt über das des Servers.'}
      </p>
      <Guide
        title="So bekommst du deinen kostenlosen DeepL-Key"
        open={loaded && (openWithoutKey ?? needsOwn) && !loaded.deeplKey.trim()}
      >
        <li>
          <Ext href={DEEPL_SIGNUP_URL}>deepl.com/pro-api</Ext> öffnen und bei der DeepL-API den <b>kostenlosen</b> Plan
          wählen (nicht „DeepL Pro“ für den Übersetzer).
        </li>
        <li>
          Ein Konto anlegen. Fragt DeepL nach Zahlungsdaten: Das dient der Prüfung gegen Missbrauch, im kostenlosen Plan
          wird nichts abgebucht.
        </li>
        <li>
          Unter <Ext href={DEEPL_KEYS_URL}>Konto → API-Schlüssel</Ext> den Schlüssel kopieren. Kostenlose Keys enden auf
          „:fx“.
        </li>
        <li>Hier einfügen und „DeepL testen“ tippen.</li>
      </Guide>
      <label className="field">
        <span className="label">{needsOwn ? 'Dein DeepL-Key' : 'Eigener DeepL-Key (optional)'}</span>
        <SettingText
          name="deeplKey"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder={needsOwn ? 'kostenlose Keys enden auf „:fx“' : 'leer = Key des Servers'}
          data-testid="deepl-key"
        />
      </label>
      <div className="row">
        <button disabled={!deeplUsable(s.deeplKey)} onClick={() => void testDeepl()} data-testid="deepl-test">
          DeepL testen
        </button>
        <span className={test.ok ? 'ok' : undefined} data-testid="deepl-test-result">
          {test.text}
          {test.login && (
            <>
              {' '}
              · <a href="/login">Anmelden</a>
            </>
          )}
        </span>
      </div>
      <p className="muted">
        Kosten: keine. Der kostenlose Plan hat ein begrenztes Zeichenkontingent (neue Konten zuletzt einmalig 1 Million
        Zeichen, ältere 500.000 im Monat; die aktuelle Zahl steht bei DeepL). Abgerechnet wird nur das
        nachgeschlagene Wort, nicht der Satz; schon Übersetztes kommt kostenlos aus dem Cache.
      </p>
      <p className="muted">
        Datenschutz: Wort und Satz gehen über den Server dieser App an DeepL. Beim kostenlosen Plan darf DeepL die Texte laut
        seinen Bedingungen speichern, schick also nichts Vertrauliches. Der Key bleibt auf diesem Gerät (keine Sicherung,
        kein Drive-Abgleich, auf jedem Gerät neu eintragen); der Server reicht ihn nur weiter und speichert ihn nicht.
      </p>
    </div>
  )
}

/** `openWithoutKey`: the guide starts open when this device has no key yet (the key is optional: default no). */
export function GeminiKeyHelp({ openWithoutKey = false }: { openWithoutKey?: boolean }) {
  const s = useSettings()
  const loaded = useStoredSettings()
  const [test, setTest] = useState<{ text: string; ok?: boolean }>({ text: '' })

  async function testGemini() {
    setTest({ text: '…' })
    try {
      // the same request as a lookup with Gemini, but never from the cache
      const answer = await translateWithGemini('bank', 'We had a picnic on the bank of the river.', {
        key: s.geminiKey,
        model: s.geminiModel,
      })
      setTest({ ok: true, text: `OK: „bank“ → „${answer.slice(0, 60)}“` })
    } catch (e) {
      setTest({ text: `Fehler: ${(e as Error).message}` })
    }
  }

  return (
    <div className="key-help" data-testid="gemini-help">
      <p>
        Optional: Gemini (Google) reichert deine Wörter unter „Anreichern“ in einem Schritt an, mit Erklärung,
        Beispielsätzen und Aussprache. Ohne Key geht das genauso gut per Copy-Paste mit claude.ai oder ChatGPT. Außerdem
        übersetzt Gemini Wörter und Sätze passend zum Satz, als Alternative zu DeepL: Sind beide eingerichtet, wählst du
        beim Nachschlagen zwischen „+ DeepL“ und „+ Gemini“.
      </p>
      <Guide title="So bekommst du deinen kostenlosen Gemini-Key" open={loaded && openWithoutKey && !loaded.geminiKey.trim()}>
        <li>
          <Ext href={GEMINI_KEYS_URL}>aistudio.google.com/apikey</Ext> öffnen und mit einem Google-Konto anmelden. Beim
          ersten Mal die Nutzungsbedingungen bestätigen; Google legt dabei selbst ein Projekt an.
        </li>
        <li>Falls dort noch kein Key steht: „Create API key“ (API-Schlüssel erstellen). Den Key kopieren.</li>
        <li>Hier einfügen und „Gemini testen“ tippen.</li>
      </Guide>
      <label className="field">
        <span className="label">Gemini-Key (optional)</span>
        <SettingText
          name="geminiKey"
          type="password"
          autoComplete="off"
          spellCheck={false}
          placeholder="leer = keine Live-KI"
          data-testid="gemini-key"
        />
      </label>
      <div className="row">
        <button disabled={!s.geminiKey.trim()} onClick={() => void testGemini()} data-testid="gemini-test">
          Gemini testen
        </button>
        <span className={test.ok ? 'ok' : undefined} data-testid="gemini-test-result">
          {test.text}
        </span>
      </div>
      <p className="muted">
        Kosten: keine, solange du in Google Cloud keine Abrechnung einrichtest. Das Gratis-Kontingent ist begrenzt (je nach
        Modell einige Dutzend bis einige Hundert Anfragen am Tag); ein Durchgang beim Anreichern ist eine Anfrage, jede
        Übersetzung im Satz auch (schon Übersetztes kommt aus dem Cache). Ist es aufgebraucht, meldet die App das.
      </p>
      <p className="muted">
        Datenschutz: Die Wörter gehen mit ihrem Satz (beim Anreichern auch mit dem Buchtitel) direkt von deinem Browser an
        Google, nicht über den Server dieser App. Wer in der EU (EWR), der Schweiz oder Großbritannien ist, dessen Eingaben nutzt Google laut seinen
        Gemini-Bedingungen auch im kostenlosen Kontingent nicht zur Verbesserung seiner Produkte; anderswo schon. Der Key
        bleibt auf diesem Gerät (keine Sicherung, kein Drive-Abgleich).
      </p>
    </div>
  )
}
