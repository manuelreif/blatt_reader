# Blatt-Reader – Hinweise für die Weiterarbeit

EPUB/PDF-Reader als PWA zum Englischlernen (bis 22.11.2026 „Vokabel-Reader“): Wort antippen → Offline-Wörterbuch
+ DeepL im Satzkontext → speichern mit Satz → Quiz mit FSRS. Anreicherung (Erklärung, Beispiel, IPA)
durch Claude per Copy-Paste.

**Zwei Ausgaben aus einem Code** (`src/edition.ts`): `private` (Besitzer: Passwort, Server-DeepL-Key,
Drive-Ordnerabgleich) und `public` (alle, eigene Domain: eigene Keys pro Gerät, Bücher aus Drive nur einzeln über Googles Auswahlfenster, `src/drive/picker.ts`; Abgleich von Vokabeln und gewählten Büchern optional, `src/drive/pickedBooks.ts`).
`npm run deploy` baut und lädt beide hoch, dazu die Website (`<domain>`, die öffentliche App liegt unter `app.<domain>`).
Anleitung und Begründungen: `docs/veroeffentlichen.md`.

Weitere Dokumente, **bei Bedarf lesen**:
- `docs/architektur.md`: ausführliche Notizen pro Modul (Gründe, Zusammenspiel). Vor Änderungen an einem Modul
  den Abschnitt lesen, danach dort nachtragen.
- `docs/stand.md`: was fertig ist, was echt geprüft wurde, Android-Testcheckliste, offene Punkte, Phase 2/3.
  Nach einem Feature oder Test dort ergänzen (nicht hier).
- `docs/veroeffentlichen.md`: öffentliche Ausgabe Schritt für Schritt (Domain, Cloudflare, Google, Deploy, Fehler).
- `docs/website.md`: Website mit QR-Code (Quarto, `website/`): Entscheidungen, Aufbau, offene Schritte, Pflege-Anleitung.
- `README.md` (Setup, Deploy, Bedienung), `docs/google-drive-einrichten.md`, `docs/plan.md` (Ursprungsplan, veraltet).
- `CLAUDE.local.md` (gitignored): Live-Adresse, Cloudflare-/Google-Projekte, Deploy-Befehl.

## Harte Vorgaben

- **Keine kostenpflichtigen APIs.** Die App soll ohne laufende Kosten auskommen; Chat-Abos haben keinen API-Zugang.
  Erlaubt sind DeepL API Free, Offline-Daten und Copy-Paste in claude.ai/ChatGPT. Eine Live-KI höchstens
  kostenlos (Gemini Free Tier, lokales Ollama), optional und nie als Voraussetzung.
- **Kein Code aus AGPL-Projekten** (Readest, Koodo Reader, KOReader): nur Ideen übernehmen.
- **Ding-Wörterbuch ist GPL:** bleibt eine getrennte, generierte Datendatei (`public/dict/`, gitignored,
  `npm run build:dict`). Nicht ins Repo und nicht in den Quellcode übernehmen.
- Plattformen: Linux-Desktop, Android/Tablet, Browser. Alles muss auch am Handy (Touch, ~400 px Breite) gehen.
- Oberfläche auf Deutsch, Code und Kommentare auf Englisch.
- **Das Repo ist öffentlich.** Live-Adresse, Cloudflare-Projektname (= Subdomain), Google-Cloud-Projekt, KV-ID
  und Ähnliches nur in `CLAUDE.local.md`, in committeten Dateien Platzhalter wie `<projekt>`. Keine persönlichen
  Angaben (Abos, Pfade). Die Logo-PNGs in `images/` (mit C2PA-Daten) sind gitignored.

## Befehle

```bash
npm run dev            # Vite-Dev-Server inkl. /api/translate (Key aus .env)
npm run typecheck
npm test               # Vitest
npm run e2e            # Playwright gegen Dev-Server (Port 5179), erzeugt Fixtures selbst
npm run build && E2E_PREVIEW=1 npm run e2e   # gegen Produktions-Build (Port 4179), nur die Tests mit @build/@build-only
E2E_EDITION=public npm run e2e               # öffentliche Ausgabe: e2e/public.spec.ts, Dev-Server Port 5180
npm run build:public && E2E_PREVIEW=1 E2E_EDITION=public npm run e2e   # dist-public/, Port 4180
npm run e2e:ipad       # öffentliche Ausgabe in WebKit 18.5 und 26.0 wie am iPad (podman); -- 18.5 nur eine, -- 26.0 -g PDF; E2E_PREVIEW=1 gegen dist-public/
npm run deploy         # beide Ausgaben + Website bauen und hochladen (nur von main, alles committet); deploy:private/public/website
npm run build:dict     # Ding laden (.cache/) → public/dict/en-de/*.json
node scripts/make-icons.mjs                 # Logo-Bausteine + PWA-Icons aus images/*.svg neu erzeugen
npm run screenshots    # Bilder fürs Installationsfenster (public/screenshots/) aus der öffentlichen Ausgabe
npm run dev:website    # Website (Quarto) mit Live-Vorschau, Port 5181; build:website → dist-website/
E2E_EDITION=website npm run e2e   # Website frisch mit Testadressen bauen und prüfen (Port 4181)
```

Was wann laufen muss (Suiten nacheinander, nie gleichzeitig, sonst Zeitüberschreitungen):

| Geändert | Vor dem Commit |
|---|---|
| nur Doku | nichts |
| nur `website/` | `npm run typecheck && npm test && E2E_EDITION=website npm run e2e` |
| App | `npm run typecheck && npm test && npm run e2e && E2E_EDITION=public npm run e2e` |
| `server/pages.ts` | wie App, dazu die Website-Suite |
| Reader, Import, Daten, Drive, `public/compat/`, foliate-js | wie App, dazu `npm run e2e:ipad -- 18.5` |

Vor einem Deploy der Apps zusätzlich gegen den fertigen Build: `npm run build` und `npm run build:public`, dann
`E2E_PREVIEW=1` privat, öffentlich (`E2E_EDITION=public`) und `E2E_PREVIEW=1 npm run e2e:ipad` (beide WebKit-Versionen).

## Wo was liegt

Vite 8 + React 19 + TS (strict), Hash-Router `src/router.ts`, keine UI-Bibliothek, CSS in `src/styles.css`
(CSS-Variablen, Hell/Dunkel, Palette Navy `#141f2d` / Creme `#e6dfca`).

| Bereich | Dateien |
|---|---|
| Ausgaben | `src/edition.ts` (`features`), `server/pagesConfig.ts` (`_routes.json`, `_headers`), `scripts/deploy.mjs` |
| Daten (Dexie) | `src/db/schema.ts`, Zugriff zentral über `src/db/repo.ts` |
| Reader, Modi, Auswahl | `src/reader/ReaderView.tsx`, `selection.ts`, `modes.ts`, `highlights.ts`, `pdfLayers.ts`, `foliate.ts` |
| Bibliothek | `src/library/LibraryView.tsx`, `Cover.tsx` (Titelbild oder Einband, `textPage.ts`), `importBook.ts`, `groups.ts` |
| Nachschlagen | `src/lookup/LookupSheet.tsx`, `PassageSheet.tsx`, `useContextTranslation.ts` (DeepL/Gemini, beide Popups), `src/dict/dictionary.ts`, `src/nlp/lemmatize.ts` |
| DeepL | `server/translate.ts` (Handler) ← `functions/api/translate.ts` (Pages) und `vite.config.ts` (dev/preview); Client `src/translate/deepl.ts`, `pending.ts` |
| Passwortschutz | `server/auth.ts`, `server/loginLimit.ts` ← `functions/_middleware.ts` und `vite.config.ts` |
| Rechtliche Seiten | `server/pages.ts` (Datenschutz, Impressum, Lizenzen), `server/licenses.ts`, `server/pageShell.ts`, `public/licenses/`, `src/legal/LegalLinks.tsx` |
| Claude-Anreicherung | `src/enrich/` (`templates.ts`, `importResponse.ts`, `apply.ts`), optional Gemini `gemini.ts` |
| Sicherung/Merge | `src/vocab/export.ts` (`backupJson`, `mergeBackup`) |
| Google Drive | `src/drive/` (`googleAuth.ts`, `driveApi.ts`, `driveSync.ts`, `syncBooks.ts`, `syncVocab.ts`; öffentlich `picker.ts`, `pickedBooks.ts`) |
| Quiz | `src/quiz/scheduler.ts` (ts-fsrs), `QuizView.tsx` (Weiche Karten/Kacheln), `TileQuiz.tsx` + `tiles.ts`, `QuizParts.tsx` |
| Einstellungen | `src/settings/settings.ts` (`db.settings`) |
| Einrichtung, Key-Hilfen | `src/onboarding/` (`Onboarding.tsx` öffentlich beim ersten Start, `KeyHelp.tsx` auch in den Einstellungen) |
| iPad, iPhone | `public/compat/` (fehlendes JavaScript für PDF.js), `src/util/platform.ts`, `src/drive/redirectLogin.ts`, `src/library/HomeScreenHint.tsx`, `e2e/ipad.spec.ts` |
| Logo | `images/*.svg` → `scripts/make-icons.mjs` → `src/brand/logoPaths.ts` (generiert), `src/brand/Logo.tsx` |
| Website | `website/index.qmd` (Texte), `assets/style.css`, `assets/site.js`, `prerender.ts` (Variablen, QR-Code), `postrender.ts` (rechtliche Seiten, `_headers`) |

## Regeln, die man nicht aus dem Code sieht

- **Ausgaben:** Was sich zwischen privat und öffentlich unterscheidet, fragt `features` aus `src/edition.ts` ab,
  nie direkt den Modus. Neue Unterschiede dort als Schalter anlegen und in `tests/edition.test.ts` prüfen. Die
  öffentliche Ausgabe hat eigene Google-IDs (`VITE_PUBLIC_GOOGLE_*`, in `vite.config.ts` auf `VITE_GOOGLE_*`
  umgelegt). Hochladen nur mit `npm run deploy` (baut frisch, prüft), nie von Hand mit `wrangler`.

- **Interne Kennungen heißen absichtlich weiter `vokabel-reader`** (DB-Name, `app` in Sicherungen,
  `vokabel-reader-sync.json`, `appProperties.vokabelReader`, verstecktes Benutzerfeld der Anmeldeseite).
  Nicht umbenennen, sonst passen alte Daten nicht mehr. Sichtbar heißt alles „Blatt-Reader“.
- **Schema ändern** = neue `this.version(n)` mit Upgrade, nie ältere Versionen umschreiben (Nutzerdaten liegen
  schon im Browser). Jede Änderung an einem Wort setzt `updatedAt` (auch `recordReview`), davon lebt der Sync.
  Gelöschte Markierungen: `deleted: true` + `updatedAt`, gelöschte Wörter: Grabstein.
- **IDs:** `Term.id` = `termKey` (Lemma), `CardRow.id` = `${termId}|${type}`, `Book.id` = `fileId()` aus Größe und
  ersten/letzten 256 KB, absichtlich ohne `crypto.subtle` (fehlt über plain http im LAN).
- **`LOCAL_SETTING_KEYS`** (`enrichBatch`, `drive`, `readerMode`, `deeplKey` …): nie in einer Sicherung, nie im
  Drive-Abgleich, nie von einer Sicherung überschrieben. Neue gerätebezogene Settings dort eintragen.
- **Sheets und Toasts im Reader** gehören in `.overlay-layer` (`position: absolute`, Höhen in `%`), sonst
  stimmen sie beim Pinch-Zoom nicht (`src/util/visualViewport.ts`).
- **Touch-Auswahl ist selbst gebaut**: außerhalb des Lesemodus keine native Auswahl am Touch-Gerät (Chromes
  „Touch to Search“ ließe sich sonst nicht verhindern). Links gelten nur im Lesemodus.
- **Markierungen** zeichnet die CSS Custom Highlight API, nicht foliates Overlayer (den hat der PDF-Renderer
  nicht). Verankert über Offsets in `buildBlockText(doc.body)`; diese Offsets dürfen sich nicht verschieben.
- **compromise** (Grundform) wird erst beim ersten Nachschlagen geladen, `lemmatize` ist asynchron.
- **Neue externe Quellen** (z. B. Live-KI) brauchen einen `connect-src`-Eintrag in der CSP (`cspPlugin` in
  `vite.config.ts`, nur im Produktions-Build aktiv) und eine Ergänzung beider Datenschutztexte in
  `server/pages.ts` (`privatePrivacy`, `publicPrivacy`, dann `PRIVACY_UPDATED`). Anmeldeseite und rechtliche Seiten
  bringen ihre Farben selbst mit (`server/pageShell.ts`); Palette dort mitziehen.
- **Rechtliche Seiten** sind statische Dateien des Builds (`server/pages.ts`). Persönliche Angaben (Impressum,
  Verantwortlicher) nur über `IMPRESSUM_*` in `.env.public`, nie in Code, Tests oder Doku. Neue Lizenztexte, die
  `/lizenzen` verlinkt, gehören in `LEGAL_PATHS` (sonst sperrt sie das Gate), `tests/pages.test.ts` prüft das.
- `progressAt` nur setzen, wenn sich die Position wirklich bewegt, sonst schlägt bloßes Öffnen auf Gerät B
  den echten Fortschritt von Gerät A.

## Stolperfallen (alle schon einmal passiert)

- **foliate-js** ist Git-Submodule in `public/foliate-js` (gepinnt auf 78914ae, API laut Autor instabil) und wird
  **ungebündelt** geladen (PDF-Adapter holt PDF.js über `import.meta.url`). Nur über `loadFoliate()` in
  `src/reader/foliate.ts` mit **absoluter URL** laden; relativ hängt Vite `?import` an → 500. Nie aus `src/`
  importieren. foliate-js selbst nicht ändern.
- **Buch nur über `closeView` schließen**, und solange es noch in der Seite steht: Der öffnende Effekt in `ReaderView` bleibt
  ein `useLayoutEffect`, sonst läuft foliates `ResizeObserver` nach dem Schließen in jedem Bild weiter (`docs/architektur.md`).
- **foliate stapelt PDF-Textlayer** (`render()` leert die Layer nie und läuft parallel): `guardPdfLayers`
  (`src/reader/pdfLayers.ts`) serialisiert und leert. Nicht entfernen.
- **Zeilen in `books` nie neu schreiben** (`update`/`put`), außer um die Datei zu ersetzen: WebKit (iPad, iPhone) verliert
  sonst die Buchdatei, und Chrome legt jedes Mal eine volle Kopie an (Test „book files on disk“). Lesestand nur über `saveReadingState` (Tabelle `readingStates`), lesen mit `getBook`/`allBooks`.
- **`books` nie über einen Index lesen** (`orderBy`, `where`): WebKit bis iPadOS 18 gibt die Dateien dann so heraus, dass Buch
  und Titelbild nach dem nächsten Start des Browsers unlesbar sind. Ein Test dafür muss den Browser neu starten (`launch` in
  `e2e/ipad.spec.ts`), Neuladen zeigt es nicht.
- **iPad = WebKit der iPadOS-Version**, auch in Chrome. Neueres JavaScript in PDF.js fehlt dort: `public/compat/polyfills.mjs`
  ergänzen (gilt für Seite und Worker). Kein `user-select: none` im Buch, sonst zeichnet Safari keine Markierungen.
  Mit zwei Fingern hineingezoomt zählt `getBoundingClientRect()` dort ab dem sichtbaren Ausschnitt, `position: fixed` ab der
  ganzen Seite: zum Platzieren `layoutBox` (`src/util/visualViewport.ts`) nehmen.
- PDFs absichtlich einseitig (`rendition.spread = 'none'`). `renderer.getContents()` liefert bei PDFs keinen
  Index, `ReaderView` merkt sich Dokument → Sektion selbst.
- `Intl.Segmenter` beendet Sätze an jedem `\n`; `findSentence` ersetzt Zeilenumbrüche vorher durch Leerzeichen.
- `useSettings()` liefert direkt nach dem Mounten noch Defaults; wo es sofort zählt (Popup), `getSettings()` lesen.
- Freie Eingabefelder für Einstellungen nur mit `SettingText`/`SettingNumber` (`src/settings/fields.tsx`), nie
  `value={s.x}` + `onChange → setSetting`: Der Wert kommt erst nach dem Schreiben zurück, Tippen verliert Zeichen.
- Eine `FileList` aus `<input type=file>` wird leer, sobald man das Input zurücksetzt: erst `Array.from(files)`.
- **Google-Popup nur nach einem Tippen:** `requestToken()` direkt im Klick-Handler starten (iPad/iPhone: kein Popup, die Seite
  wechselt zu Google; `finishLogin()` muss in `main.tsx` vor dem Router laufen). `preloadGis()` lädt
  vorher, aber nur wenn Google auf dem Gerät schon genutzt wurde: Vorher darf keine Anfrage an Google gehen
  (Datenschutztexte). Kein Google-Skript ohne diese Bedingung laden. Google erlaubt als JavaScript-Quelle nur https
  und `localhost`, keine LAN-IP.
- `/login`, `/logout` und die rechtlichen Seiten (`/datenschutz`, `/impressum`, `/lizenzen`, `/licenses/`,
  `/third-party-licenses.txt`) müssen in `navigateFallbackDenylist` bleiben, sonst liefert der Service
  Worker die gecachte App statt der Seite. Manifest, Icons und Screenshots (`PUBLIC_PATHS`) bleiben ohne Login
  erreichbar: Chrome holt sie ohne Cookies.
- **Website (Quarto):** nur aus `website/` heraus rendern (die npm-Skripte tun das), sonst liest Quarto `.env.example`
  und bricht ab. Keine Block-Klassen `section`, `aside`, `column-margin` (Pandoc/Quarto deuten sie um). Echte
  Adressen nur über `{{< var … >}}` aus `prerender.ts`. Die CSP der Website erlaubt Inline-Stile nur per Hash
  (`postrender.ts`): kein `style="…"` in `index.qmd`, Stile gehören nach `assets/style.css`.
- Wörterbuch-Cache `dict` teilen sich `downloadDictionary` und der Service Worker: Namen synchron halten.

### Tests

- **Wenige Tests, jeder mit eigenem Grund:** Logik in Unit-Tests, E2E nur für das Zusammenspiel im Browser. Vor einem
  neuen Test schauen, ob ein vorhandener den Fehler schon meldet oder sich um einen Schritt erweitern lässt (Buch öffnen
  kostet am meisten). Einen Test erst streichen, wenn der Fehler, vor dem er schützt, einen anderen rot macht.
- **Tags:** `@build` läuft im Dev-Server und gegen den Build, `@build-only` nur gegen den Build (`playwright.config.ts`). Nur für
  das, was der Build ändert: CSP, Service Worker, Passwort, rechtliche Seiten, foliate/PDF.js. `E2E_PREVIEW=all` lässt alles
  gegen den Build laufen (nach Updates von Vite oder dem PWA-Plugin).
- Unit-Tests laufen in `node`; DOM-Tests brauchen `// @vitest-environment jsdom`, DB-Tests `fake-indexeddb/auto`.
- Playwright-Browser einmalig: `npx playwright install chromium`.
- foliate nutzt **geschlossene Shadow Roots**: an den Buchtext nur über `page.frames()` (`blob:`-URLs);
  Hilfsfunktionen `bookFrame`/`clickWord` in `e2e/app.spec.ts`.
- `page.route('**/dict/**')` trifft im Dev-Modus auch `/src/dict/dictionary.ts` → `**/dict/en-de/**` nehmen.
- Mit aktivem Service Worker sieht `page.route` dessen Anfragen nicht: `test.use({ serviceWorkers: 'block' })`.
- Ein `Blob` als Request-Body ist für `page.route` unsichtbar, darum lädt `driveApi.ts` als ArrayBuffer hoch.
- Headless-Chromium wählt bei CDP-Touch-Gedrückthalten nicht aus; der E2E-Test schickt `selectstart`/`contextmenu`
  direkt und prüft `defaultPrevented`.
- Drive-E2E-Test (`tests/fake-drive.ts` + GIS-Stub) läuft nur mit `VITE_GOOGLE_CLIENT_ID` im Build:
  `VITE_GOOGLE_CLIENT_ID=e2e-client.apps.googleusercontent.com npm run build` (der Dev-Server setzt sie selbst). `npm run deploy` baut ohnehin frisch
  ohne `VITE_*` aus der Shell und lädt nichts hoch, was die Test-ID enthält.
- `--mode public` lädt `.env` **mit**: Was dort steht, gilt auch für die öffentliche Ausgabe, außer `.env.public`
  setzt es anders. Darum heißen öffentliche Google-IDs anders (`VITE_PUBLIC_*`).
- Ein privater Dev-Server auf 5179 würde von `E2E_EDITION=public` nicht wiederverwendet (eigener Port 5180), umgekehrt
  ebenso. `vite preview --mode public` liefert `dist-public/` aus, ohne `--mode public` `dist/`.
- Preview-E2E läuft mit `APP_PASSWORD=e2e-password`, Login in `beforeEach`. Alle Anfragen kommen von derselben
  IP: höchstens 4 Fehlversuche ohne Erfolg dazwischen, sonst sperrt die Login-Bremse den Rest aus.
