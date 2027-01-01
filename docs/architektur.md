# Architektur im Detail

Ausführliche Notizen pro Modul: Entscheidungen, Gründe, Zusammenspiel. `CLAUDE.md` enthält nur den Überblick
und die Regeln, die man nie brechen darf. Vor Änderungen an einem Modul den passenden Abschnitt hier lesen,
nach Änderungen hier nachtragen.

- Vite 8 + React 19 + TS (strict), Hash-Router in `src/router.ts`, keine UI-Bibliothek, CSS in `src/styles.css`
  (CSS-Variablen, Hell/Dunkel).
- **Logo und Design:** Quellen in `images/*.svg` (nachgezeichnet vom Nutzer; die PNG-Vorlagen liegen nur lokal). `scripts/make-icons.mjs` macht
  daraus `src/brand/logoPaths.ts` (Pfade, generiert), Favicon, PWA-Icons (rund; maskable und Apple randlos navy),
  `public/brand/pattern.svg` (Wasserzeichen-Kachel) und `public/brand/blatt-reader.svg` (Logo mit Schriftzug).
  Kreis und Ring sind dabei exakte Kreise, nur Blatt-Symbol und Schriftzug kommen aus der Vorlage.
  Komponenten in `src/brand/Logo.tsx` (`Emblem`, `Glyph`, `Lettering`, `Lockup`), Farben über `--logo-disc`/`--logo-ink`.
  Palette: Navy `#141f2d` + Creme `#e6dfca`, hell = Creme-Papier mit Navy-Schrift, dunkel = Navy mit Creme.
  Platzierung: rundes Emblem = Favicon/App-Icon, Reader-Leiste (zurück zur Bibliothek), leere Bibliothek,
  Ladeanzeige im Reader, Einband für Bücher ohne Titelbild (nur Blatt); Logo mit Schriftzug = Kopfleiste (unter 720 px nur Emblem),
  Anmeldeseite, Fuß der Einstellungen, README. Wasserzeichen = `.app::before` (CSS-Maske, Farbe `--watermark`),
  bewusst nicht im Reader, damit der Buchtext ruhig bleibt. Die Anmeldeseite (`server/auth.ts`) bringt ihre
  Farben selbst mit; Palette dort mitziehen.
- **Titelbild oder Einband** (`src/library/Cover.tsx`, seit 01.01.2027): `importBook` speichert das Titelbild des Buchs, bei
  PDFs die erste Seite. Zeigt die nur Text, sah die Kachel aus wie ein leeres Blatt. Darum bekommt so ein PDF, wie jedes
  Buch ohne Bild, einen Navy-Einband mit Titel und Autor. `isTextPage` (`textPage.ts`) urteilt aus der Ferne: 40 Felder pro
  Zeile, helles Papier, weniger als 1 % dunkle und 3 % farbige Felder. Im Zweifel bleibt das Bild, vergilbte Scans auch.
  Eingestellt an 126 Anleitungen und Papern und 170 Buchcovern. Nur für PDFs, Titelbilder von EPUBs gelten immer. Entschieden
  wird beim Anzeigen und im Speicher gemerkt, denn Zeilen in `books` werden nie neu geschrieben; so wirkt es auch für
  alte Bücher. Bis dahin ist das Bild unsichtbar, sonst blitzte die weiße Seite auf. Die Schrift des Titels richtet sich nach
  Kachelbreite (`cqi`) und längstem Wort. `plainTitle` (`repo.ts`) lässt Dateiendungen im Titel weg („Skript.pdf.pdf“ → „Skript“), beim
  Import und beim Lesen; der Titel bei schon gespeicherten Wörtern bleibt. Tests: `tests/text-page.test.ts`, „library: a PDF that
  starts with text …“ in `e2e/public.spec.ts`.
- **Zwei Ausgaben** (`src/edition.ts`, Anleitung und Begründungen in `docs/veroeffentlichen.md`): `private` (Besitzer,
  Passwort, Server-DeepL-Key, Drive-Ordnerabgleich) und `public` (alle, eigene Domain, eigene Keys pro Gerät,
  Bücher aus Drive nur einzeln über Googles Auswahlfenster, Abgleich optional). Gebaut wird die öffentliche mit `vite build --mode public` (`npm run
  build:public`, Ausgabe `dist-public/`); `vite.config.ts` macht aus dem Modus per `define`
  `import.meta.env.VITE_EDITION` (für den Dev-Server geht auch `VITE_EDITION=public`). Der Code fragt nur
  `features` ab (`driveMode`, `serverDeeplKey`, `appTokenField`, `onboarding`, `passwordGate`), nie den Namen der
  Ausgabe, damit sich eine Funktion an einer Stelle umhängen lässt. `featuresFor()` ist rein und getestet
  (`tests/edition.test.ts`).
  - **Google-IDs:** Die öffentliche Ausgabe hat ein eigenes Google-Cloud-Projekt (nur `drive.file`). Ihre IDs heißen
    `VITE_PUBLIC_GOOGLE_*`; `vite.config.ts` setzt sie im öffentlichen Build an die Stelle von `VITE_GOOGLE_*`
    (`define`). Grund: `--mode public` lädt `.env` mit, und sonst stünde die private Client-ID im öffentlichen
    Bundle. Die App liest weiter nur `VITE_GOOGLE_CLIENT_ID`.
  - **Dev-/Preview-Server** der öffentlichen Ausgabe verhalten sich wie Cloudflare dort: kein `APP_PASSWORD`,
    kein Server-Key, `DEEPL_REQUIRE_OWN_KEY=1` (fest in `vite.config.ts`, egal was in `.env` steht).
  - **Cloudflare-Dateien:** Das Plugin `pages-files` (`vite.config.ts`) schreibt beim Build `_headers` und in der
    öffentlichen Ausgabe `_routes.json` (`server/pagesConfig.ts`). Ohne `_routes.json` ruft Pages für *jede*
    Anfrage die Middleware auf, und jeder Aufruf zählt gegen 100.000 Function-Requests pro Tag (Free-Plan);
    statische Dateien sind dagegen kostenlos und unbegrenzt. Die private Ausgabe braucht die Middleware überall
    (Passwort), die öffentliche nur für `/api/*`. `_headers` setzt `nosniff`,
    `Referrer-Policy`, `Permissions-Policy` und `frame-ancestors 'self'` (geht nur als Header, nicht im
    CSP-`<meta>`; `'self'` lässt foliates `blob:`-Frames zu), privat dazu `X-Robots-Tag: noindex`. Pages wendet
    `_headers` nur auf statische Antworten an, nicht auf Antworten von Functions.
  - **Deploy:** `scripts/deploy.mjs` (`npm run deploy`, `deploy:private`, `deploy:public`, `deploy:website`,
    `-- --dry-run`). Drei Ziele, je ein Cloudflare-Projekt. Liest nur die Projektnamen aus `.env`
    (`CF_PAGES_PROJECT_*`, per `util.parseEnv`, nicht in die Umgebung des Builds, sonst hätten sie Vorrang vor
    `.env.public`), wirft `VITE_*`, `IMPRESSUM_*`, `PUBLIC_APP_URL`, `PUBLIC_SITE_URL` und `SOURCE_URL` der
    aufrufenden Shell weg (`BUILD_ONLY_FROM_FILES`; Vite und `website/prerender.ts` ließen die Shell sonst gewinnen),
    baut frisch, bricht ab bei anderem Branch als `main`, uncommitteten Änderungen, fehlendem Wörterbuch (nur Apps),
    fehlenden rechtlichen Seiten, der Markierung für fehlende Impressum-Angaben oder der E2E-Test-Client-ID im Build.
    Die Website prüft `checkWebsite` zusätzlich über `website/_build/build.json`: App- und Website-Adresse
    verschiedene https-Adressen, kein `localhost` in HTML/XML/TXT/SVG (die Rückfallwerte von `prerender.ts`).
  - **E2E:** `E2E_EDITION=public` → `e2e/public.spec.ts` statt `app.spec.ts` (`testMatch`), Dev-Server mit
    `--mode public` auf Port 5180 bzw. Preview 4180, damit nie ein laufender privater Server wiederverwendet wird.
    `E2E_EDITION=website` → `e2e/website.spec.ts`: `npm run build:website` mit `E2E_SITE` und `E2E_IMPRINT` aus
    `playwright.config.ts` (die Shell gewinnt in `prerender.ts` über `.env.public`), dann `e2e/serve-website.mjs`
    auf 4181. Der kleine Server wendet `_headers` an (CSP wie auf Pages), beantwortet Ordner mit `index.html`,
    leitet Ordner ohne `/` um und gibt für Unbekanntes `404.html` mit Status 404, wie Pages. Ohne `404.html`
    gäbe Pages die Startseite mit 200 aus; darum schreibt `websitePages` eine eigene (noindex, nur absolute Pfade,
    weil sie unter jeder Adresse ausgeliefert wird). Der
    QR-Code wird im Browser auf eine Leinwand gezeichnet und mit jsQR (nur devDependency) gelesen. Nie
    wiederverwendet: Ein laufendes `quarto preview` hätte die echten Adressen.
  - **Umfang der E2E-Tests** (01.01.2027 verschlankt): Gegen den Build laufen nur Tests mit dem Tag `@build` oder `@build-only`,
    denn nur CSP, Service Worker, Passwort, rechtliche Seiten und das ungebündelte foliate/PDF.js sind dort anders. Was beide
    Ausgaben gleich machen, steht nur in einer Suite (CSP gegen Skripte im EPUB und das Popup beim Hineinzoomen: öffentlich).
    Jeder gestrichene Test hat eine Gegenprobe: Der Fehler, vor dem er schützte, macht einen verbliebenen Test rot.
- **iPad und iPhone** (seit 31.12.2026): Jeder Browser dort (auch Chrome) ist WebKit in der Version des Betriebssystems.
  Was davon abhängt:
  - **Fehlendes JavaScript** (`public/compat/`): Das PDF.js in foliate-js ruft Funktionen auf, die WebKit teils
    erst ab 26.2 hat (`Map.getOrInsertComputed`; „… is not a function“ beim Öffnen jedes PDFs). `polyfills.mjs`
    ergänzt nur, was fehlt. PDF.js braucht sie in der Seite **und** im Worker: `loadFoliate()`
    (`src/reader/foliate.ts`) lädt sie vor foliate und setzt `GlobalWorkerOptions.workerSrc` auf
    `compat/pdf.worker.mjs` (Ergänzungen, dann der originale Worker). `foliate-js/pdf.js` wird dafür nur einmal
    importiert (`preparePdf`): Zwei gleichzeitige `import()` eines Moduls mit Top-Level-`await` lassen in WebKit das
    zweite zu früh durch („Cannot access uninitialized variable“). Nach einem Update von PDF.js: läuft
    `npm run e2e:ipad` noch? Tests: `tests/polyfills.test.ts`, in Chromium „a PDF opens without the newer
    JavaScript …“ in `e2e/public.spec.ts` (löscht die Funktionen in Seite und Worker). Nur dieser zeigt, ob auch der Worker
    sie lädt: WebKit 18.5 öffnet das Test-PDF ohne sie im Worker ebenfalls.
  - **Buchdatei und Lesestand getrennt** (Schema Version 4): Der Lesestand (`openedAt`, `lastLocation`, `progress`,
    `progressAt`) liegt in `readingStates`, nicht mehr in `books`. Früher schrieb jedes Öffnen und Blättern die
    Zeile mit der Datei neu; in WebKit ließ sich das Buch danach nicht mehr öffnen („The object can not be found
    here“, nach zwei Neuladen dauerhaft). Ohne dieses Schreiben trat es nicht mehr auf. Mit nacktem IndexedDB ließ es
    sich nicht nachstellen, der genaue Mechanismus in WebKit ist also offen. Zugriff: `getBook`, `allBooks`,
    `saveReadingState` (`src/db/repo.ts`); alte Felder in `books` gelten weiter, bis das Buch einmal bewegt wurde.
    Ist eine Datei verloren, siehe nächster Punkt. Test: `tests/books.test.ts`.
  - **Bücher nie über einen Index lesen** (gefunden 01.01.2027): Bis Safari 18 gibt WebKit bei einem Zugriff über einen Index
    (`orderBy`, `where`; Cursor, `get` und `getAll` gleichermaßen) gespeicherte Dateien ohne ihren Ort auf der Platte heraus
    (`SQLiteIDBCursor::internalFetchNextRecord`, im Zweig von Safari 26 behoben). Solange der Browser läuft, der sie gespeichert
    hat, fällt das nicht auf, nach dem nächsten Start sind sie unlesbar (`NotFoundError`). Die Bibliothek sortierte über
    `addedAt`: Statt der Titelbilder standen dort Fragezeichen, und die Prüfung auf verlorene Dateien meldete bei jedem Buch
    „Datei fehlt“. Der Reader liest über die ID und öffnete alles. Jetzt liest `allBooks` mit `toArray()` (`getAll` über die
    ID) und sortiert selbst. Die eigene Lesetransaktion umgeht Dexies Zwischenspeicher für Live-Abfragen: Der lieferte nach
    einem Import die eben gewählte Datei statt der gespeicherten, und die Prüfung sah am Speicher vorbei.
    Nachgemessen in WebKit 18.5 und 26.0 (Playwright 1.53.2 und 1.54.2), mit dem aus 1.58.0 ist es behoben.
    Tests: `tests/books.test.ts` und „after the browser was closed“ in `e2e/ipad.spec.ts`. Der startet den Browser mit
    demselben Profil neu (`launch`), Neuladen zeigt den Fehler nicht. Das Buch kommt dort aus dem Speicher: Zu einer Datei mit
    Pfad findet WebKit unter Linux das Original wieder.
  - **Verlorene Buchdatei** (nicht nur WebKit; seit 01.01.2027 repariert die App sie selbst): Auf einem Android-Tablet
    (Chrome 138) fehlte die Datei eines Buchs samt Cover (`NotFoundError`), der Eintrag war da. Kurz nach dem letzten
    Blättern war das Tablet ohne Herunterfahren neu gestartet; die App schrieb damals das Buch bei jedem Blättern neu. Der
    Zusammenhang ist aus den Zeiten geschlossen. Nachgemessen in Chromium 159: Jedes Neuschreiben legt eine volle Kopie an
    (12 MB → zeitweise 744 MB), Buchdateien werden auch ohne `durability: 'strict'` sofort auf die Platte gebracht, `strict`
    kostet nur etwa 10 ms pro Schreibvorgang. Darum ist es nicht gesetzt.
    `fileReadable` (`importBook.ts`) liest erstes und letztes Byte. Die Bibliothek zeigt „Datei fehlt“ (`useLostBooks`), der
    Reader „Aus Google Drive neu laden“ (`restoreFromDrive`, auch ohne eingeschalteten Abgleich), und jeder Abgleich lädt
    solche Bücher neu (`isLost` in `syncBooks.ts`, beide Ausgaben; `BookSyncResult.repaired`). Mit ✕ entfernte Bücher bleiben
    weg. Schlägt es fehl, bleibt die Zeile in `driveFiles`, der nächste Abgleich versucht es wieder. Wurde die Datei in Drive
    geändert, hat sie eine andere `fileId` und kommt als eigenes Buch; die Zeile zeigt dann auf dieses, der alte Eintrag
    bleibt. Bücher, die nicht aus Drive kamen: „+ Buch öffnen“ mit derselben Datei, `importBook` setzt sie wieder ein.
    Tests: `tests/drive-sync.test.ts`; „book files on disk“ in `e2e/app.spec.ts` löscht die Dateien wirklich aus dem
    Browserprofil, zählt beim Blättern die Kopien auf der Platte und öffnet (nur Preview) ein Buch ohne Netz.
  - **Google-Anmeldung ohne Popup** (`src/drive/redirectLogin.ts`): siehe Google Drive.
  - **Home-Bildschirm:** WebKit löscht nach 7 Tagen ohne Besuch alles, was eine Website gespeichert hat, außer bei Apps
    am Home-Bildschirm. Die haben einen eigenen, anfangs leeren Speicher. Darum weist `HomeScreenHint` in der
    Bibliothek darauf hin (nur `isAppleTouch()` und nicht `runningStandalone()`, `src/util/platform.ts`; „Verstanden“
    setzt `homeScreenHintOff`, pro Gerät), und `InstallHelp` nennt den Weg dort zuerst.
  - **Auswahl per Finger:** `selectstart` wird wie auf Android verhindert. Ob iPadOS beim Gedrückthalten trotzdem
    selbst auswählt, zeigt nur ein Gerät; für den Fall hebt der `selectionchange`-Handler die fremde Auswahl auf,
    solange die eigene läuft. `user-select: none` ginge nicht: Safari zeichnet dann `::highlight()` nicht
    (webkit.org/b/278455), also keine Markierungen.
  - **Schriftgröße in PDFs:** Chrome am iPad setzt `-webkit-text-size-adjust` in jedem Rahmen, wenn die Textgröße des
    Geräts nicht die normale ist. Der unsichtbare Text über der PDF-Seite wird dann größer als der gedruckte, und Auswahl,
    Markierungen und Griffe sitzen daneben. PDF.js verbietet das, in foliate-js aber nur ohne Präfix (die Rohfassung der
    CSS-Datei), und WebKit kennt nur die Fassung mit. Darum setzt `prepareDocument` sie selbst. Das WebKit der iPad-Tests
    (Linux) kennt die Eigenschaft nicht, darum steht der Test in Chromium: „Chrome on an iPad“, „… with larger text its text layer stays …“ in
    `e2e/public.spec.ts`.
  - **Hineingezoomt** (mit zwei Fingern) zählt WebKit die Client-Rects der App-Seite (`getBoundingClientRect`) ab dem
    sichtbaren Ausschnitt, `position: fixed` aber weiter ab der ganzen Seite (`LocalFrameView::documentToClientOffset`,
    Safari 17 bis heute). Chrome zählt beides ab der ganzen Seite. Bis 01.01.2027 saßen die Griffe darum um den
    verschobenen Ausschnitt neben dem Wort, und `sheetPlacement` wählte die falsche Seite. Wer etwas nach einem
    Client-Rect platziert, rechnet mit `layoutBox` um (`src/util/visualViewport.ts`: Abstand zu einem Element mit
    `position: fixed; inset: 0`, in Chrome 0). Zwei Client-Rects untereinander vergleichen geht ohne Umrechnung
    (`onTurnTap`, Lesefläche in `SelectionHandles`, Kachel-Quiz). Rects im Buch-Frame sind nicht betroffen.
    `window.innerWidth`/`innerHeight` sind dort ebenfalls nur der Ausschnitt.
    Test: „zoomed in, the handles sit at the word …“ in `e2e/public.spec.ts`. WebKit lässt sich im Test nicht mit zwei
    Fingern zoomen, darum zoomt dort Chromium echt (CDP `Input.synthesizePinchGesture`), und `getBoundingClientRect` der
    App zählt wie in WebKit.
  - **Verschieben nach dem Zoomen** geht am iPad nur senkrecht oder waagrecht, außer man zieht gleich zu Beginn deutlich
    schräg: Die Hauptansicht jedes iPad-Browsers hat diese Sperre (`directionalLockEnabled` in `WKScrollView`), eine
    Webseite kann sie nicht abschalten. Innere Scrollbereiche haben sie nicht. Ausweg wäre ein eigener PDF-Zoom
    (`docs/stand.md`, offene Punkte).
  - **Tests:** `npm run e2e:ipad` (`scripts/e2e-ipad.mjs`) startet `e2e/ipad.spec.ts` in WebKit 18.5 und 26.0, je im
    Playwright-Container (`podman`) mit dem ältesten Playwright, das diese Version mitbringt; spätere nennen sich noch
    26.0, können aber schon mehr. Vor einem Commit reicht 18.5 (kein bisher gefundener Fehler trat nur in 26.0 auf), vor einem
    Deploy laufen beide. Jeder Test hat ein eigenes Profil auf der Platte, denn im privaten Fenster speichert
    WebKit keine Dateien in IndexedDB. Es ist WebKit auf Linux, kein iPadOS: kein Home-Bildschirm, keine „Dateien“-App,
    kein echtes Google, keine native Auswahl per Finger. Das erste Bildschirmfoto nach dem Setzen einer Markierung
    zeigt sie im PDF manchmal nicht, am Bildschirm ist sie da (mit Videoaufnahme geprüft).
- **Name:** sichtbar überall „Blatt-Reader“. Interne Kennungen heißen absichtlich weiter `vokabel-reader`:
  DB-Name, `app` in Sicherungen, Sync-Datei `vokabel-reader-sync.json`, `appProperties.vokabelReader`,
  verstecktes Benutzerfeld der Anmeldeseite (Passwortmanager). Nicht umbenennen, sonst passen alte Daten nicht mehr.
- **Daten:** Dexie in `src/db/schema.ts` (DB `vokabel-reader`, Version 2: v1 + Tabellen `driveFiles`,
  `tombstones`; Version 3: + `highlights`; Version 4: + `readingStates`, siehe iPad und iPhone). Zugriff zentral über `src/db/repo.ts` (`saveLookup`, `recordReview`, `loadQuizSession` …).
  Schema ändern = neue `this.version(n)` mit Upgrade, nie ältere Versionen umschreiben (Nutzerdaten liegen
  schon im Browser). Jede Änderung an einem Wort setzt `updatedAt` (auch `recordReview`), davon lebt der Sync.
- **IDs:** `Term.id` = Lemma-Schlüssel (`termKey`), `CardRow.id` = `${termId}|${type}`,
  `Book.id` = `fileId()` aus Größe und den ersten/letzten 256 KB (absichtlich ohne `crypto.subtle`,
  das fehlt über plain http im LAN).
- **Einstellungen** liegen in `db.settings` (`src/settings/settings.ts`); der offene Anreicherungs-Durchgang
  unter dem Schlüssel `enrichBatch`, die Drive-Verbindung unter `drive`. Beide stehen in `LOCAL_SETTING_KEYS`:
  nie in einer Sicherung, nie von einer überschrieben.
- **Eingabefelder für Einstellungen** (`src/settings/fields.tsx`): Freie Text- und Zahlenfelder nehmen
  `SettingText`/`SettingNumber`, nie `value={s.x}` mit `onChange → setSetting`. Der Wert käme erst nach dem
  Schreiben über `useLiveQuery` zurück, dazwischen setzt React das Feld auf den alten Wert: Schnelles Tippen
  verlor Zeichen („abc…“ → „x“), der Cursor sprang ans Ende, Zahlenfelder ließen sich nicht leeren (13.12.2026).
  Die Felder zeigen beim Tippen einen Entwurf und schreiben jede Änderung durch; nach dem Verlassen gilt wieder der
  gespeicherte Wert. Zahlen: leer oder ungültig wird nicht gespeichert, sonst gerundet und auf `min`/`max`
  begrenzt (`parseNumberSetting`). Auswahllisten und Haken sind davon nicht betroffen (ein Ereignis, kein Tippen).
- **Nachschlagen:** `src/reader/selection.ts` findet Wort und Satz unter Finger/Maus
  (`caretPositionFromPoint`, `Intl.Segmenter`, Blocktext mit ` ` als Absatzgrenze, Silbentrennung
  über Zeilen hinweg). Ein PDF-Textlayer hat keine Absätze: `buildBlockText` liest sie aus der Geometrie
  (`lineStep`: andere Schriftgröße, Leerraum, Sprung gegen die Leserichtung → ` `; ein `<br>` wird dabei
  ersetzt, nicht ergänzt, damit Offsets gespeicherter Markierungen gleich bleiben). Bindestrich am Zeilenende
  bleibt, wenn der Text das Wort (oder eine verwandte Form) sonst mit Bindestrich schreibt
  (`hyphenatedWords`: „fine-⏎tuned“ → „fine-tuned“, „statis-⏎tical“ → „statistical“).
  `Intl.Segmenter` beendet einen Satz auch nach „Mrs.“; `findSentence` verbindet die Teile wieder (`ANNOUNCING`: Titel,
  „Fig.“, „e.g.“ …, dazu Initialen wie „J. K.“), nie über einen Absatz hinweg. Was auch am Satzende stehen kann („etc.“,
  „No.“, „U.S.“, „vitamin C.“), beendet ihn weiter. An „Pride and Prejudice“ gemessen waren 1155 von 5438 Satzenden falsch.
  `src/lookup/LookupSheet.tsx` zeigt zuerst das Wörterbuch; DeepL nur aus dem Cache
  (`cachedTranslations`, kostet nichts) oder je nach Setting `deeplMode`: `manual` (Standard, Knopf „+ DeepL“),
  `fallback` (Wort ohne Wörterbuch-Eintrag), `always`. Das Setting wird im Popup per `getSettings()` gelesen, weil
  `useSettings()` direkt nach dem Mounten noch die Defaults liefert. Kommt DeepL erst nach dem Speichern
  (Auto-Speichern), zieht `applyContextTranslation` (`src/db/repo.ts`, auch von `pending.ts` genutzt) Kontext und
  Wort nach, solange dort noch der Wörterbuch-Ersatz steht.
- **Satz übersetzen:** Im Übersetzen-Modus wird eine Auswahl über 6 Wörter/80 Zeichen zur Passage
  (`passageFromSelection` in `selection.ts`, Kontext = bis 800 Zeichen davor/danach) und öffnet
  `src/lookup/PassageSheet.tsx`: DeepL auf Knopfdruck (bei `always` sofort), max. 1500 Zeichen (Server-Grenze),
  nichts in die Vokabeln. „Markieren“ speichert die Auswahl als Markierung mit der Übersetzung als Notiz
  (`saveMark(…, note)` in `ReaderView.tsx`). Mit der Maus bleibt die native Auswahl stehen, solange das Popup offen
  ist; am Touch-Gerät gibt es keine native Auswahl (siehe Reader-Modi).
- **Rückmeldung beim Speichern:** `LookupSheet` ersetzt „Speichern“ durch das grüne Abzeichen „✓ Gespeichert“
  (`saved-state`) und meldet Speichern/Ignorieren per Knopf über `onSaved` an den Toast des Readers
  (`reader-toast`); Auto-Speichern toastet absichtlich nicht. Fehler beim Speichern stehen im Popup.
- **Popups beim Zoomen:** Alle Sheets und der Toast des Readers liegen in `.overlay-layer`, das per
  `--vv-*`-Variablen (`trackVisualViewport` in `src/util/visualViewport.ts`) genau den sichtbaren Ausschnitt
  (Visual Viewport) abdeckt und mit `scale(1 / --vv-scale)` die Pinch-Zoom-Vergrößerung aufhebt. `.sheet` ist darum
  `position: absolute` (nicht `fixed`) mit Höhen in `%`. Nebeneffekt: Die Android-Tastatur (verkleinert seit
  Chrome 108 nur den Visual Viewport) verdeckt das Popup nicht. Neue Sheets im Reader in diese Ebene legen.
  Unter 1100 px Breite nehmen Sheets die ganze Breite ein (bis 01.01.2027 höchstens 640 px, am Tablet blieben
  Streifen daneben frei), darüber stehen sie mit 380 px rechts neben dem Text.
- **Grundform:** `src/nlp/lemmatize.ts` mit compromise, **asynchron** (compromise wird erst beim ersten
  Nachschlagen geladen, spart ~340 kB beim Start). Kandidaten fürs Wörterbuch in Reihenfolge [Grundform, Wort wie im
  Text, Suffix-Varianten]; `lookupDictionary` nimmt den ersten Treffer, das gespeicherte Wort bleibt die Grundform
  (außer der Treffer steht vor ihr). Zwei Ausnahmen, weil compromise dort falsch umformt: **Adverb auf -ly** bleibt
  („jointly“, nicht das Adjektiv „joint“ → „ausfugen“), das Adjektiv ist nur Ersatzkandidat. **Wort mit Bindestrich**
  bleibt wie geschrieben: compromise formt jeden Teil einzeln um und fügt mit Leerzeichen zusammen („fine grained“,
  „left-to-right“ → „leave to right“); Wortart kommt vom letzten Teil („well-known“ → Adjektiv).
  **Ohne compromise geht es weiter:** Der Chunk importiert aus dem Haupt-Chunk und heißt darum nach jedem Deploy
  anders. Läuft eine Seite noch mit der alten Version, während der neue Service Worker schon übernommen und den
  alten Precache gelöscht hat, schlägt das Nachladen fehl. Dann sucht `lemmatize` ohne Grundform weiter (Wort wie im
  Text + Suffix-Varianten) und versucht den Import beim nächsten Mal neu. Früher blieb das abgelehnte Promise
  gespeichert, und bis zum Neustart zeigte jedes Wort „Kein Eintrag im Offline-Wörterbuch“.
- **DeepL:** Browser → `/api/translate` → `server/translate.ts` → DeepL. Derselbe Handler läuft als
  Cloudflare Pages Function (`functions/api/translate.ts`) und als Vite-Middleware (dev und preview,
  `vite.config.ts`). Wort geht als `text`, Satz als `context` (wird nicht abgerechnet). Free-Keys enden
  auf `:fx` → `api-free.deepl.com`. Optionales `APP_TOKEN` als Header `x-app-token`.
  Client `src/translate/deepl.ts` cached in `translationCache` und fasst gleichzeitige gleiche Anfragen zusammen.
  **Eigener Key pro Gerät:** Setting `deeplKey` (in `LOCAL_SETTING_KEYS`, also nie in Sicherung/Drive) geht als
  Header `x-deepl-key` mit und ersetzt auf dem Server `DEEPL_API_KEY` (Formatprüfung, sonst 400). Antwort sagt
  `keySource: 'own' | 'server'`. `DEEPL_REQUIRE_OWN_KEY=1` → ohne eigenen Key 403, der Server-Key wird nie benutzt.
  Der Übersetzungs-Cache ist davon unabhängig.
  **DeepL und Gemini zur Wahl** (Gemini seit 13.12.2026 als Ersatz, wählbar seit 01.01.2027): `usableTranslators(settings)`
  in `deepl.ts` nennt, wer auf diesem Gerät übersetzen kann, den bevorzugten (Setting `translator`, Standard DeepL)
  zuerst; leer = niemand (`noKey`, keine Anfrage). `translateInContext` kennt zwei Fälle: **mit `by`** (angetippt) fragt es
  genau diesen Dienst und meldet dessen Fehler, der andere Knopf steht ja daneben. **Ohne `by`** (Automatik laut `deeplMode`,
  `pending.ts`) reicht jede Übersetzung im Cache, sonst fragt es den bevorzugten; ist dessen Kontingent leer (DeepL 456 →
  `quota: true`, Gemini 429), springt der andere ein. Andere Fehler bleiben Fehler; `TranslateError.by` sagt, wer scheiterte.
  Die Cache-Zeile hält beide Fassungen: `translation`/`source` die zuletzt gezeigte, `other` die des anderen Dienstes (nicht
  indiziert, darum keine Schema-Version; ältere Zeilen ohne `source` zählen als DeepL).
  Beide Popups teilen sich `src/lookup/useContextTranslation.ts` (Cache, Dienste, Laden, Fehler, `choose`). Kann nur
  ein Dienst, zeigen sie den einen Knopf („+ DeepL“ oder „+ Gemini“, Test-IDs `deepl-request`, `passage-deepl`), sonst
  `TranslatorSwitch` (`translate-deepl`, `translate-gemini`): erst abrufen, dann ohne Anfrage umschalten. Ein angetippter Dienst
  ersetzt auch Getipptes im Feld, sobald er geantwortet hat, außer man tippt währenddessen weiter. Nach dem Speichern
  zieht das Wort beim Umschalten mit (`applyContextTranslation`).
  „DeepL testen“ und „Gemini testen“ rufen ihren Dienst direkt auf (`translateWithDeepl`, `translateWithGemini`), nie über
  `translateInContext`: Sonst könnte der andere antworten und der Test trotzdem „OK“ melden.
  Gemini (`src/translate/geminiTranslate.ts`) läuft direkt aus dem Browser über `askGemini` (`json: true`), der Prompt
  verlangt nur das Wort in seiner Form aus dem Satz („grabbed“ bleibt Vergangenheit, wie bei DeepL), Passagen (>6
  Wörter oder >80 Zeichen, Grenzen wie `wordAt`) als Ganzes; `parseGeminiTranslation` nimmt JSON, Code-Fence oder eine
  nackte Antwort.
  **Google Cloud Translation geprüft und verworfen** (13.12.2026): Abrechnungskonto mit Karte Pflicht, Tageskontingent
  standardmäßig unbegrenzt (Kosten über 500.000 Zeichen/Monat), kein Kontext-Parameter (der ganze Satz würde
  mitgeschickt und voll berechnet), Einrichtung pro Person viel schwerer als DeepL Free.
  **Öffentliche Ausgabe** (`features.serverDeeplKey = false`, auf dem Server `DEEPL_REQUIRE_OWN_KEY=1`):
  `deeplUsable(deeplKey)` in `deepl.ts` sagt, ob eine Anfrage überhaupt Sinn hat. Ohne Key wirft
  `requestTranslation` sofort `TranslateError` mit `noKey` (`NO_KEY_MESSAGE`), **ohne** Anfrage: Jede vergebliche
  Anfrage wäre ein Function-Aufruf aus dem Gratis-Kontingent. Davon profitieren alle Aufrufer (Popup, Satz-Popup,
  `pending.ts`). `LookupSheet`/`PassageSheet` kennen dafür den Zustand `noKey`: statt „+ DeepL“
  ein Link „DeepL-Key eintragen“ auf `#/settings/deepl` (Route `settings` mit `section`, `SettingsView` scrollt per
  `scrollIntoView` zur Überschrift mit dieser `id`). Ein ohne Key gespeichertes Wort bekommt kein `deeplPending`
  (sonst liefe beim Start jedes Mal ein Nachholversuch). In den Einstellungen fehlen öffentlich App-Token und der
  Platzhalter „leer = Key des Servers“ (`features.appTokenField`, `features.serverDeeplKey`).
  **Herkunft:** `foreignOrigin` in `server/translate.ts` lehnt eine Anfrage mit fremdem `Origin` ab (403 „Nur aus
  der App selbst erlaubt“), in beiden Ausgaben. Browser schicken `Origin` bei jedem POST mit, so kann keine andere
  Website ihre Besucher über den Proxy übersetzen lassen. Ohne `Origin` (curl, Tests) geht es durch; gegen Skripte
  hilft nur eine Ratenbegrenzung auf der Domain (`docs/veroeffentlichen.md`).
  Scheitert DeepL beim Speichern, bekommt der Kontext `deeplPending: true` (kein Index, daher ohne
  Schema-Version); `src/translate/pending.ts` holt das nach (App-Start, `online`-Event, nächster
  erfolgreicher Lookup, Knopf in den Einstellungen) und ersetzt `Term.translation` nur, solange dort
  noch der Wörterbuch-Ersatz von damals steht.
- **Key-Hilfen** (`src/onboarding/KeyHelp.tsx`): `DeeplKeyHelp` und `GeminiKeyHelp` bündeln pro Dienst, was man
  zum eigenen Key wissen muss: wofür er gut ist und was ohne ihn passiert, eine nummerierte Anleitung mit Links
  (`<details class="key-guide">`, offen, solange öffentlich noch kein DeepL-Key da ist, sonst zu; im Assistenten
  `openWithoutKey` für beide). Ob sie offen ist, entscheidet `Guide` einmal, sobald die Einstellungen geladen sind
  (`useStoredSettings`): Klappte sie beim ersten getippten Zeichen zu, rutschte das Feld unter dem Finger nach
  oben. Eingabefeld (`SettingText`), Test-Knopf mit Ergebnis (`deepl-test-result`/`gemini-test-result`, Klasse `ok`
  bei Erfolg), Kosten und Datenschutz. Dieselben Blöcke stehen in den Einstellungen (beide Ausgaben; das
  Gemini-Modell bleibt dort extra) und im Einrichtungs-Assistenten der öffentlichen Ausgabe, damit die Anleitung
  nur einmal existiert. Links: `DEEPL_SIGNUP_URL`, `DEEPL_KEYS_URL` (laut DeepL-Quickstart), `GEMINI_KEYS_URL`.
  Die Texte vermeiden unsichere Zahlen (DeepL-Kontingent nur „zuletzt“, Stand bei DeepL nachsehen, Zahlungsdaten „falls DeepL
  fragt“), Stand der geprüften Fakten in `docs/veroeffentlichen.md`.
- **Einrichtungs-Assistent** (`src/onboarding/Onboarding.tsx`, nur öffentlich, `features.onboarding`): fünf
  Schritte Start → DeepL → Gemini → App → Fertig, mit „Zurück“, „Weiter“ bzw. „Später“ (ohne Key) und
  „Überspringen“. `App.tsx` zeigt ihn statt der normalen Seiten, solange `onboardingDone` fehlt (nicht im Reader),
  und immer unter der Route `#/setup` („Einrichtung erneut starten“ in den Einstellungen setzt den Schritt auf 0
  und springt dorthin). `finishOnboarding` navigiert vor dem Speichern: Danach hätte es jemanden, der inzwischen
  eine andere Seite geöffnet hat, zurück in die Bibliothek gezogen. Bis die Einstellung gelesen ist, rendert `App` nichts, sonst blitzte die Bibliothek auf;
  die private Ausgabe fragt die Datenbank dafür gar nicht (Startwert `true`).
  **Warum die Installation zuletzt kommt:** Chrome feuert `beforeinstallprompt` erst nach einem Tippen und etwas Zeit
  auf der Seite. Nach den Key-Schritten ist das meist erfüllt, der Knopf erscheint dann direkt im Schritt „App“
  (`useInstallPrompt` ist reaktiv). Bietet der Browser nichts an, ist `InstallHelp` (`src/pwa/InstallButton.tsx`,
  auch in den Einstellungen) aufgeklappt: Menüwege für Chrome, Edge, Samsung Internet, Firefox, In-App-Ansichten,
  iPad und iPhone (dort zuoberst). Der Hinweis „erst nach dem Anmelden“ steht nur in der privaten Ausgabe (`features.passwordGate`).
  **Fortschritt** (`onboardingStep`, `onboardingDone`) liegt in `LOCAL_SETTING_KEYS`: Keys und Installation gelten pro
  Gerät, und wer mittendrin installiert, landet in der App wieder im selben Schritt (gleiche Herkunft, gleiche
  IndexedDB). `clampStep` fängt kaputte oder alte Werte ab.
- **Rechtliche Seiten** (`server/pages.ts`, Plugin `legal-pages` in `vite.config.ts`): `/datenschutz`,
  `/lizenzen` und öffentlich `/impressum` (`features.imprint`) entstehen beim Build als statische HTML-Dateien,
  dazu `third-party-licenses.txt`. **Warum statisch:** Öffentlich läuft so keine Function dafür (`_routes.json`
  nur `/api/*`), und die Seiten sind ohne JavaScript lesbar. Aussehen aus `server/pageShell.ts` (auch die
  Anmeldeseite), eigene strenge CSP über `_headers`. Der Dev-Server rendert sie bei jeder Anfrage, der
  Preview-Server liefert die Dateien des Builds; beide hängen hinter dem Gate (Reihenfolge der Plugins).
  **Angaben:** `imprintFromEnv` liest `IMPRESSUM_NAME`, `IMPRESSUM_ADDRESS`, `IMPRESSUM_EMAIL`, `IMPRESSUM_EXTRA`
  (Zeilen mit `|`) aus `.env.public`, nie aus dem Repo; fehlen sie, trägt die Seite `MISSING_IMPRINT`, und
  `scripts/deploy.mjs` lädt nichts hoch. Die E-Mail-Adresse schreibt `emailLink` Zeichen für Zeichen als HTML-Entities
  (gegen Adress-Sammler, und Cloudflares E-Mail-Verschleierung bleibt so draußen, deren Skript die CSP verbieten
  würde). Der Link zum Quellcode kommt aus `SOURCE_URL` oder `git remote get-url
  origin` (`repoWebUrl`). **Lizenzen:** `server/licenses.ts` sammelt in `generateBundle` die Pakete aller Module
  mit `renderedLength > 0` (`packageDirOf`, innerstes `node_modules`), dazu die Workbox-Pakete des Service
  Workers (`SW_PACKAGES`, der entsteht außerhalb des Bundles), und liest `package.json` und Lizenzdateien.
  Feste Einträge: Ding (GPL, Version aus `public/dict/en-de/index.json`, Volltext `public/licenses/GPL-2.0.txt`,
  Hinweis auf Kürzung und Umwandlung, Link auf `scripts/build-dictionary.mjs`), foliate-js mit PDF.js, zip.js,
  fflate (Volltexte in `public/licenses/` aus den npm-Paketen der vendorten Versionen bzw. bei foliate-js).
  **Service Worker:** alle diese Pfade stehen in `navigateFallbackDenylist`, sonst bekäme man die App statt der
  Seite. **Verlinkt** über `LegalLinks` (`src/legal/LegalLinks.tsx`) im Fuß der Einstellungen und im
  Willkommensschritt; jede Seite hat unten „Zur App“, Datenschutz, Impressum, Lizenzen. **Website:** `websitePages`
  liefert dieselben Texte (Datenschutz wie öffentlich, Impressum, eigene Lizenzseite für Schrift und QR-Bibliothek)
  im dunklen Stil der Website und als Ordner (`impressum/index.html`); `website/postrender.ts` schreibt sie.
- **Website** (`website/`, Plan und Pflege: `docs/website.md`): eigenes Quarto-Projekt neben der App, ausgeliefert
  unter `<domain>`, die App unter `app.<domain>`. `minimal: true` (kein Bootstrap), Aussehen ganz aus
  `assets/style.css`, Verhalten aus `assets/site.js` ohne Build-Schritt. Die Texte stehen in `index.qmd`, Klassen
  der `:::`-Blöcke steuern das Aussehen; das Gerät für den Installations-Reiter bestimmt
  `visitorDevice` (`demo-lib.js`, iPad wie `isAppleTouch`); Demo-Wörter tragen ihre Bedeutungen als Attribute (`[word]{.w de=…}`), den
  Satz sucht `site.js` mit `Intl.Segmenter`. `prerender.ts` (Node, vor jedem Rendern) schreibt `_variables.yml`
  (App-Adresse aus `PUBLIC_APP_URL`, Wörterbuchgröße, Quellcode-Link) und `_generated/` (QR-Code aus `qr.ts`,
  Symbol, Screenshots, Schrift) und `_build/` (Kopfzeilen `meta.html`, `build.json`), alle gitignored: So steht
  keine echte Adresse im Repo. `postrender.ts` (nach jedem Rendern, auch in der Vorschau) schreibt in die Ausgabe
  die rechtlichen Seiten, `robots.txt`, `sitemap.xml` und `_headers`; die CSP erlaubt Inline-Stile nur mit Hash,
  den es aus allen HTML-Dateien der Ausgabe rechnet (darum nach dem Rendern). `server/pages.ts` läuft auch in reinem
  Node (`import.meta.env?.` in `src/edition.ts`), die Website importiert `repoWebUrl` und `websitePages` direkt.
- **Manifest** (`vite.config.ts`, vite-plugin-pwa): `id: '/'` ist dasselbe, was Chrome ohne `id` aus `start_url`
  ableitet, schon installierte Apps behalten also ihre Identität. `screenshots` (je `form_factor` ein
  Seitenverhältnis) holen das große Installationsfenster auf Android; `npm run screenshots`
  (`scripts/screenshots/`, eigene Playwright-Konfiguration, Port 5182) nimmt sie aus der öffentlichen Ausgabe auf,
  mit einem gemeinfreien Buch aus `e2e/epub.mjs` und gestubbtem DeepL. Sie stehen in `globIgnores`, der Service
  Worker lädt sie also nicht auf jedes Gerät. `tests/manifest.test.ts` vergleicht `sizes` mit den echten Bildern;
  der Preview-E2E-Test fragt Chromes eigene Prüfung ab (`Page.getAppManifest`, `Page.getInstallabilityErrors`).
- **App installieren:** `src/pwa/install.ts` fängt `beforeinstallprompt` ab (`initInstallPrompt()` in `main.tsx`,
  vor dem ersten Render, sonst ist das Ereignis schon vorbei), unterdrückt damit Chromes eigenes Banner und spielt
  den Dialog per Knopf ab (`InstallButton`: leere Bibliothek, Einstellungen → „App“). Ein Ereignis taugt nur für einen
  Dialog; lehnt man ab, schickt Chrome später ein neues. Installiert erkennt die App an `display-mode: standalone`
  bzw. `appinstalled`. Firefox und Safari kennen das Ereignis nicht, dort steht nur ein Hinweis auf das Browsermenü;
  auf iPad und iPhone zeigt ihn auch die Bibliothek (`HomeScreenHint`).
- **Updates übernehmen:** `src/pwa/update.ts` (`initAutoUpdate()` in `main.tsx`) registriert den Service Worker
  über `virtual:pwa-register` statt über das von vite-plugin-pwa eingefügte `registerSW.js` (`injectRegister: false`).
  Dieses Skript registrierte nur: Der neue Worker übernahm im Hintergrund, die offene Seite lief aber mit altem Code
  weiter, bis sie neu geladen wurde, und Android hält Tab und installierte App tagelang am Leben (so ein Handytest
  am 24.11.2026 mit dem alten, abgeschnittenen Popup). Jetzt: Update-Prüfung beim Zurückkehren in die App
  (`visibilitychange`, höchstens einmal pro Minute) und stündlich, danach neu laden, sobald die neue Version aktiv
  ist (`onNeedReload`). Neu geladen wird sofort, wenn die App im Hintergrund liegt oder höchstens 10 s geöffnet bzw.
  zurück ist und kein Eingabefeld den Fokus hat, sonst erst beim nächsten Wechsel in den Hintergrund. 1 s Verzögerung,
  damit die Leseposition (600 ms entprellt) noch gespeichert wird. **Achtung:** Mit `injectRegister: false` setzt das
  Plugin `skipWaiting`/`clientsClaim` nicht mehr selbst, darum stehen sie ausdrücklich unter `workbox` in
  `vite.config.ts`; ohne sie würde eine neue Version nie aktiv.
- **Passwortschutz:** `server/auth.ts` (`authGate`), als Pages-Middleware `functions/_middleware.ts` vor
  allen Anfragen und in `vite.config.ts` vor dev/preview. Aus, solange `APP_PASSWORD` fehlt. Cookie
  `vr_session` = `v1.<ablauf>.<HMAC mit dem Passwort>`, 400 Tage, verlängert sich unter 200 Tagen Rest.
  Seiten ohne Sitzung → 303 auf `/login`, alles andere → 401-JSON mit `login: '/login'` (Client zeigt
  „Anmelden“-Link). Manifest, Icons und `public/screenshots/*.jpg` bleiben öffentlich (Chrome holt das Manifest
  und was darin steht ohne Cookies; neue Screenshots in `PUBLIC_PATHS` eintragen, `tests/manifest.test.ts` prüft das).
  Die rechtlichen Seiten und ihre Lizenztexte (`LEGAL_PATHS` aus `server/pages.ts`, ohne `/impressum`) lässt das
  Gate ohne Sitzung durch; sie sind statische Dateien des Builds. Google braucht `/datenschutz`, um die OAuth-App
  auf „In Produktion“ zu stellen. (Bis 12/2026 hat das Gate die Datenschutzseite selbst gerendert.)
  **Fehlversuche** begrenzt `server/loginLimit.ts` (`loginLimiter`): 5 pro Stunde ab dem ersten, pro IPv4 bzw.
  IPv6-/64 (`clientKey`), dann 429 + `Retry-After` ohne Passwortprüfung, Erfolg löscht den Zähler. IP aus
  `cf-connecting-ip` (Cloudflare) bzw. `opts.ip` = Socket-Adresse (Vite). Zähler in KV (Binding `LOGIN_ATTEMPTS`,
  nur im Dashboard gebunden, kein `wrangler.toml`), im Vite-Server `memoryAttemptStore()`. Fehlt der Store oder
  wirft KV (Free: 1000 Schreibvorgänge/Tag), geht es ohne Begrenzung weiter: nie den Besitzer aussperren.
- **Wörterbuch:** `src/dict/dictionary.ts` lädt Shards nach Bedarf; `index.json` listet alle Shards, ein
  Wort aus einem nicht gelisteten Shard ist also „kein Eintrag“, ein nicht ladbarer Shard „nicht
  verfügbar“ (`lookupKey` → `null`, Popup zeigt Hinweis). `downloadDictionary` legt alles in den Cache
  `dict`, denselben, den der Service Worker für `/dict/` nutzt (Namen synchron halten). Ohne aktiven
  Service Worker (dev, erster Besuch) liest `fetchJson` offline direkt über `caches.match`.
- **Reader-Modi** (`src/reader/modes.ts`, Symbole `ModeIcon.tsx`: Linien-SVGs mit denselben Pfaden wie die
  Website, `read`/`translate-mode`/`mark` in `website/assets/style.css`, nur gemeinsam ändern; entworfen mit
  Codex, keine Emojis; dort auch `VocabIcon`, die Vokabelkarte des Vokabel-Links): `read` / `translate` / `mark`, Setting `readerMode` (in
  `LOCAL_SETTING_KEYS`, also pro Gerät). `attachReaderHandlers` in `selection.ts` verteilt Tippen/Auswahl nach Modus;
  Zwei-Finger-Tipp über den reinen `createGestureTracker` (Taps der beteiligten Finger werden verworfen); `end()`
  liefert die Fingerzahl, 3 schaltet die Unterstreichung gespeicherter Wörter (s. u.).
  Lesemodus blättert per Drittel (`tapZone`, x über `frameElement` in Fensterkoordinaten umgerechnet).
  **Links gelten nur im Lesemodus:** sonst schlägt ein Tipp auf einen Link das Wort nach. `ReaderView` bricht
  foliates abbrechbare Ereignisse `link`/`external-link` ab; im PDF liegt der Link als leere Box über dem Text,
  darum macht `prepareDocument` den `.annotationLayer` durchlässig, solange `html[data-vr-mode]`
  (`setDocumentMode`, folgt dem Setting) nicht `read` ist.
  **Welle beim Wechsel:** `switchMode` zeigt statt eines Toasts `ModeWave.tsx`: ein SVG-Band mit gewellten Kanten
  in der Farbe des Modus zieht in 1,1 s über den Schirm (nur `transform`, `pointer-events: none`, liegt in
  `.overlay-layer`), darauf `title` („Lesemodus“) und `hint` aus `READER_MODES`. Der Wirt bleibt als Live-Region
  stehen, damit Screenreader den Modus ansagen; `key={n}` startet die Animation bei schnellem Wechsel neu,
  `animationend` (Rückfall: Timer 2 s) hängt sie aus. Mit `prefers-reduced-motion` nur Einblenden der Schrift.
  **Eigene Touch-Auswahl:** Nach einem Finger-`pointerdown` lehnt `attachReaderHandlers` außerhalb des Lesemodus
  `selectstart` und `contextmenu` ab (keine native Auswahl, also keine Griffe, kein Android-Menü mit „Websuche“,
  kein Chrome „Touch to Search“). Stattdessen: Wort 450 ms gedrückt halten (`LONG_PRESS_MS`, Automat
  `createPressTracker`), dann ziehen; `extendSelection` erweitert wortweise im Sektionstext, gezeichnet mit dem
  Highlight `vr-lookup`. Der `touchmove`-Listener sitzt in der Capture-Phase am Fenster des Buchs und stoppt das
  Ereignis (`preventDefault` + `stopPropagation`), sonst blättert foliates Paginator mit (er scrollt bei jeder
  Ein-Finger-Bewegung). Das gilt schon, **während der Finger ruht** (`press.pending`): Sonst verschiebt das Zittern
  die Seite, oder der Browser beginnt zu scrollen, und danach lassen sich die Bewegungen nicht mehr abbrechen.
  Erst ab `PRESS_MOVE` gilt es als Wischen, und foliate bekommt die Ereignisse wieder. Chromes eigenes
  Gedrückthalten (`contextmenu`, Android ab 12 schon nach 400 ms) startet die Auswahl ebenfalls; es zählt, was
  zuerst kommt. Loslassen → `hitFromRange` bzw. `passageFromRange` bzw. `onMarkSelection(span)`. Maus,
  programmatische Auswahl und Lesemodus behalten die native Auswahl.
  Welcher Bereich gerade `vr-lookup` trägt (Wort, Passage, wartende Markierung), setzt ein Effekt in
  `ReaderView` aus dem Zustand, nicht die einzelnen Handler. Während eine Auswahl gezogen wird (`onSelecting`),
  zeichnet `attachReaderHandlers` selbst, und der Effekt hält still.
  **Griffe:** `SelectionHandles.tsx` zeichnet zwei Tropfen an Anfang und Ende dieses Bereichs (nur bei
  Finger-Eingabe, `onTouchInput`) in einer festen Ebene: `outerRect` rechnet vom Buch-Frame in Client-Rects der App um,
  `layoutBox` in den Platz in dieser Ebene (Unterschied nur am iPad, siehe „iPad und iPhone“). Sie folgen dem `scroll`
  des Renderers, denn ein PDF in Seitenbreite scrollt dort und nicht im Buchdokument, und fehlen, sobald ihr
  Wort die Lesefläche verlässt. Sie sind **nur Bild** (`pointer-events: none`): Der Finger trifft das Buch, und
  `attachReaderHandlers` erkennt per `edgeAt` an `activeRange()`, dass er auf einem Ende liegt. Dann zieht er
  sofort (`press.grab`), mit dem Wort am anderen Ende als Anker von `extendSelection`. Unverändert losgelassen,
  passiert nichts. So bleibt die ganze Touch-Logik in `selection.ts`.
  **Sheets weichen aus:** `.overlay-layer.selecting` blendet sie beim Ziehen aus (`visibility`, bleiben
  gemountet). `sheetPlacement` (`src/util/visualViewport.ts`, mit `layoutBox`) setzt sie nach oben (`sheets-top`, der
  Toast dann nach unten), wenn der Bereich in der unteren Hälfte des sichtbaren Teils liegt. `--sheet-room` begrenzt ihre
  Höhe auf den Platz bis zum Text (30–55 %, nur unter 1100 px Breite).
- **Buch schließen** (`closeView` in `src/reader/foliate.ts`, seit 01.01.2027): Der Effekt in `ReaderView`, der das Buch öffnet, ist ein
  `useLayoutEffect`, und zwar wegen seines Aufräumens. Das läuft, solange das Buch noch in der Seite steht; bei `useEffect` hat
  React es da schon entfernt. foliates `View.destroy()` meldet seinen `ResizeObserver` nur ab, wenn der iframe noch sein Dokument
  hat (`if (this.document)`). Blieb er hängen, meldete Chrome in jedem Bild „ResizeObserver loop“, bis zum Neuladen der App.
  foliate beobachtet zusätzlich seinen Rahmen und meldet ihn nie richtig ab (`observe(#container)`, `unobserve(this)`); das ist
  gemessen harmlos. `closeView` fängt außerdem Fehler aus `close()` ab: Vor der ersten Seite hat der Paginator noch keine View und
  wirft, und ein Fehler im Aufräumen eines Effekts nimmt in React die ganze App mit (weiße Seite).
- **Markierungen** (`src/reader/highlights.ts`, Tabelle `highlights`): verankert über Offsets im Text von
  `buildBlockText(doc.body)` der Sektion (PDF: Seite) plus `text`; passt der Text nicht mehr, gilt das nächste
  Vorkommen. `cfi` nur zum Hinspringen. Gezeichnet mit der CSS Custom Highlight API (`vr-hl-<farbe>`,
  `vr-hl-note`), **nicht** mit foliates Overlayer (den hat der PDF-Renderer nicht). Ein `MutationObserver` malt
  neu, weil der PDF-Textlayer erst nach `load` (und bei jedem Zoom neu) entsteht. `renderer.getContents()` liefert
  bei PDFs keinen Index, darum merkt sich `ReaderView` Dokument → Sektion selbst. Löschen = `deleted: true` +
  `updatedAt` (kein Grabstein), `mergeBackup` nimmt je `id` das neuere `updatedAt`.
- **Gespeicherte Wörter im Text** (`src/reader/vocabMarks.ts`, Setting `markVocab`, Standard aus, synchronisiert wie
  die Schriftgröße): unterstrichen mit der CSS Custom Highlight API, `vr-vocab-new` (Status 1–2, kräftig) und
  `vr-vocab-learning` (3–5, blass); bekannt (6) und ignoriert (0) ohne Linie. Linie statt Hintergrund, damit sie sich
  mit Markierungen und dem Nachschlage-Feld verträgt. Stile in `prepareDocument` (`VOCAB_CSS`); PDF-Seiten bleiben im
  Dunkelmodus weiß, darum bekommt `.textLayer` dort die hellen Farben. `buildVocabIndex` sammelt `id`, `lemma` und
  `forms` (Phrasen getrennt, nach erstem Wort), `matchVocab` geht über die Wörter der Sektion (`wordSpans`, verbindet
  wie `wordAt` über Bindestrich + Zeilenende; normalisiert wie die gespeicherten Formen) und probiert Phrase, Wort,
  dann `inflectionBases`. Diese Beugungsregel ist absichtlich strenger als `stemVariants` (nur -s/-es/-ies/-ed/-ied/-ing,
  ab 4 Buchstaben): -ly/-er/-est hätten „corner“ für ein gespeichertes „corn“ markiert. Segmentieren ist der teure
  Teil (≈ 55 ms für 300.000 Zeichen am Desktop), darum hält `paintVocab` die Wörter pro Dokument, solange der Text
  gleich bleibt; ein neues Wort kostet nur den Abgleich (≈ 10 ms). `ReaderView.paint` baut `buildBlockText` einmal
  für Markierungen und Wörter; ein `useLiveQuery` auf die Wörter zeichnet nach Speichern, Quiz und Abgleich neu.
  Umschalten: Haken in den Einstellungen, Tipp mit drei Fingern (`onToggleVocab`) oder Taste `w`
  (`isVocabToggleKey`), Rückmeldung über den Reader-Toast. Kein Kreis als Geste: Ein Wisch mit einem Finger blättert
  bei foliate schon um, bevor ein Kreis erkennbar wäre, zwei Finger gehören dem Zoom.
- **Claude-Anreicherung:** `src/enrich/templates.ts` (Prompt + zod-Schema), `importResponse.ts`
  (JSON aus Antwort holen, abgeschnittene Arrays reparieren, pro Eintrag prüfen), `apply.ts`. `applyEnrichment`
  ersetzt `Term.translation` automatisch, wenn sie leer ist, einem Wörterbuch-Sinn aus `dictSenses` gleicht
  (`translationFromDictionary`, roh oder per `plainSense`) oder zu einer anderen Form als der Grundform gehört
  (`translatedForm`, s. Quiz: DeepL „schnappte“ für „grabbed“, gespeichert als „grab“); sonst nur mit dem Haken
  „auch übernehmen“ (`replacesTranslation`). Kein eigenes Herkunftsfeld, damit greift es auch für alte Wörter.
  Der Prompt verlangt `translation_de` in der Bedeutung des Satzes, aber in der Grundform (Infinitiv, Singular,
  ungebeugt), passend zum Lemma, das das Quiz fragt. `ENRICH_VERSION` blieb dafür absichtlich bei 2: Ein Hochzählen
  hätte alle angereicherten Wörter noch einmal in Durchgänge gestellt.
  **Beispielsätze:** Claude liefert `examples_en` (3 Stück, Schema 1–5); gespeichert in `Term.exampleEn`, einer pro
  Zeile, gelesen über `exampleSentences()` (`schema.ts`). Kein neues Feld, damit alte Wörter, Sicherungen, CSV und
  Merge unverändert funktionieren. `liftExamples` nimmt auch einen String oder das alte `example_en` an.
  **Versionen:** `ENRICH_VERSION` (jetzt 2) landet als `Term.enrichVersion`; fehlt = 1. `createBatch` nimmt erst
  neue Wörter, dann veraltete (älter als `ENRICH_VERSION`), höchstens `enrichMax` (Standard und Obergrenze 200).
  Enthält der Durchgang veraltete, ist `Batch.redo` gesetzt und der Haken „Übersetzung auch übernehmen“ vorbelegt;
  `applyEnrichment` überschreibt die übrigen Felder ohnehin. Neue Felder im Prompt → `ENRICH_VERSION` erhöhen,
  dann kommen alle Wörter von selbst noch einmal dran.
  **Gemini (optional)**: `gemini.ts` (`askGemini`) ruft `generateContent` der Gemini-API direkt aus dem Browser
  (CORS erlaubt, kein Proxy) mit dem Gerät-Key `geminiKey` (in `LOCAL_SETTING_KEYS`) als Header
  `x-goog-api-key`, nie als `?key=`. Modell aus `geminiModel` (Standard `gemini-flash-lite-latest`, größtes
  Gratis-Kontingent), `responseMimeType: application/json`. `EnrichView` baut den Prompt für „Mit Gemini
  anreichern“ jedes Mal neu aus den ids des offenen Durchgangs (nach teilweisem Übernehmen geht nur der Rest
  raus) und prüft die Antwort mit demselben `parseEnrichResponse` wie eine eingefügte; der packt auch
  `{"words": [...]}` aus. Fehlertexte (429 Kontingent, Key, Modell) auf Deutsch in `gemini.ts`. Bewusst kein
  Server-Key: Googles Bedingungen verlangen für Apps mit Nutzern im EWR den bezahlten Tarif. CSP `connect-src`
  und die Datenschutzseiten (`server/pages.ts`) sind ergänzt.
- **Sicherungs-Erinnerung** (`src/vocab/backupReminder.ts`, Anzeige `src/library/BackupReminder.tsx`): in der
  Bibliothek, wenn Drive auf diesem Gerät nicht verbunden ist, Wörter gespeichert sind (ohne ignorierte) und die
  letzte Sicherung mindestens 30 Tage alt ist; ohne Sicherung zählt das erste gespeicherte Wort, sonst käme der
  Hinweis gleich am ersten Tag. „Später“ setzt `backupSnoozedUntil` (7 Tage). `downloadBackup()` in `export.ts`
  (Knopf im Hinweis und in den Einstellungen) setzt `lastBackupAt`. Beide Zeitpunkte in `LOCAL_SETTING_KEYS`:
  Eine Sicherung auf dem Tablet sagt nichts über die Daten am Handy. Gilt für beide Ausgaben; privat ist Drive
  meist verbunden, dann bleibt der Hinweis weg.
- **Sicherung/Merge:** `src/vocab/export.ts`. `backupJson` (Format `version: 1`, optional `tombstones` und
  `bookProgress`), `mergeBackup` (neueres `updatedAt` gewinnt, Karte mit späterem `last_review` gewinnt,
  Kontexte/Reviews vereinigt, Grabstein neuer als `updatedAt` → Wort samt Zeilen weg, `suspended` folgt dem
  Status, Lesefortschritt nach `progressAt`). Auch „Sicherung einspielen“ läuft über `mergeBackup`.
- **Google Drive** (`src/drive/`, optional, nur mit `VITE_GOOGLE_CLIENT_ID` beim Build). Privat der
  Ordnerabgleich (`driveConfigured()`, `features.driveMode === 'folders'`), öffentlich Googles Auswahlfenster
  (`pickerConfigured()`, `'picker'`, braucht dazu `VITE_GOOGLE_API_KEY` und `VITE_GOOGLE_APP_ID`):
  - `googleAuth.ts`: Google Identity Services, Token-Modell, nur im Browser, kein Secret. Scopes `scopesFor(mode)`:
    privat `drive.readonly` + `drive.file`, öffentlich nur `drive.file`. Token ca. 1 h in `localStorage`
    (`vr_google_token`), ein neues braucht eine Nutzergeste (Popup).
  - **Google erst bei Bedarf** (seit 14.12.2026): Googles Skripte (`gsi/client`, `api.js`) laden erst, wenn
    jemand eine Drive-Funktion wählt; vorher geht keine Anfrage an Google (so steht es in beiden Datenschutztexten).
    `googleUsedHere()` = ein Token liegt in `localStorage`, auch ein abgelaufenes; `revokeToken`/`forgetToken`
    (Abmelden, Trennen, abgelehntes Token) beenden das. Nur dann bzw. mit verbundenem Abgleich
    (`preloadGis(connected)`) laden Bibliothek, `DriveBar` und Einstellungen vor. Beim allerersten Tippen lädt
    `requestToken()` das Skript selbst und öffnet das Popup gleich danach; ist die Nutzergeste dann schon
    verbraucht (`navigator.userActivation.isActive` falsch, Safari erlaubt etwa 1 s), kommt statt eines
    blockierten Popups `TAP_AGAIN` („Bitte noch einmal tippen“). `importFromDrive` lädt das Auswahlfenster
    parallel zur Anmeldung (es braucht keine Geste). Test: `tests/google-load.test.ts`, E2E in `e2e/public.spec.ts`
    zählt die Skript-Anfragen.
  - **Ohne Popup auf iPad und iPhone** (`redirectLogin.ts`, seit 31.12.2026): Googles Popup muss sein Ergebnis an das
    öffnende Fenster melden, das hängt dort. `requestToken(resume)` wechselt stattdessen mit der ganzen Seite zu Google
    (`response_type=token`), das Token kommt hinter `#` zurück. `finishLogin()` liest es in `main.tsx` **vor** dem Router
    und setzt sofort die alte Adresse ein. Es gilt nur mit dem `state`, den das Gerät selbst erzeugt hat (einmal, 10
    Minuten) und mit allen Berechtigungen. `resume` sagt, was danach weiterläuft: `pick` (Bibliothek öffnet das
    Auswahlfenster), `sync` (`startSync()` in `App.tsx`), `none` (noch einmal tippen, z. B. im Ordner-Browser).
    `preloadGis` tut dort nichts, das Anmeldeskript braucht dieser Weg nicht. Google nennt ihn veraltet, die empfohlene
    Alternative bräuchte ein Geheimnis auf einem Server. Die App-Adresse **mit** `/` am Ende muss als
    Weiterleitungs-URI im OAuth-Client stehen, sonst `redirect_uri_mismatch`. Tests: `tests/redirect-login.test.ts`,
    `tests/platform.test.ts`, `e2e/ipad.spec.ts` (Attrappe statt Google).
  - **Auswahlfenster** (`picker.ts`, nur öffentlich): Knopf „Aus Google Drive“ in der Bibliothek →
    `importFromDrive`: Token (gespeichertes oder `requestToken()` direkt im Tippen) → `gapi.load('picker')` von
    `apis.google.com` (vorgeladen beim Öffnen der Bibliothek, sobald Google auf dem Gerät genutzt wurde) → `DocsView` mit `BOOK_MIME_TYPES`, Ordner zum
    Durchklicken, Mehrfachauswahl, am Handy Listenansicht → `pickedDocs` liest die Antwort (`cancel` → `[]`,
    `loaded` u. Ä. ignoriert) → `importPicked` lädt jede Datei mit dem Token über `driveApi.download` und gibt sie
    an `importBook` (Platzprüfung, falsches Format, 404 zählen als Fehler, die anderen laufen weiter; 401 bricht ab,
    `forgetToken`, Hinweis „noch einmal tippen“). Jedes importierte Buch bekommt eine Zeile in `driveFiles`
    (`sourceId = PICKED_SOURCE` = `'picker'`, `pickedAt` = jetzt), auch ohne eingeschalteten Abgleich, damit es
    beim späteren Einschalten mitzählt. Ein entferntes Buch lässt sich jederzeit wieder holen. Ein Buch genau → es
    öffnet sich; mit Abgleich startet danach `syncDrive()` (das Token ist frisch). Die CSP der
    öffentlichen Ausgabe erlaubt dafür `script-src https://apis.google.com` und `frame-src https://docs.google.com`
    (`cspFor` in `vite.config.ts`), die private bleibt ohne. Einstellungen zeigen öffentlich eine Erklärung,
    den Abgleich (nächster Punkt) und ohne ihn „Google-Zugriff auf diesem Gerät beenden“ (`revokeToken`). E2E: `e2e/public.spec.ts` ersetzt GIS und
    `api.js` durch Attrappen (`window.__pick` bestimmt die Auswahl) und prüft Scope, Schlüssel, Projektnummer,
    Download mit Token und Import.
  - **Abgleich in der öffentlichen Ausgabe** (seit 14.12.2026): Mit `drive.file` sieht die App genau den Ordner
    und die Datei, die sie selbst angelegt hat, und jede Datei, die einmal im Auswahlfenster gewählt wurde, auf
    jedem Gerät desselben Google-Kontos (die Berechtigung gilt pro OAuth-App, nicht pro Gerät). `syncDrive` ist
    darum dasselbe wie privat, mit Zweig `runPicked` (`SyncOptions.mode`, Standard `features.driveMode`):
    App-Ordner (gleicher Tag, gleicher Name) → `syncVocabulary` → `syncPickedBooks`. Keine Bücherordner, keine
    `sources`; Dateien, die jemand von Hand in den Ordner legt, sieht die App nicht (sagen die Einstellungen).
    `syncConfigured()` (`googleAuth.ts`) = `driveConfigured() || pickerConfigured()` schaltet Abgleich,
    `DriveBar` und den Satz in der Sicherungs-Erinnerung frei. Eingeschaltet wird in den Einstellungen
    (`PickerSettings`, „Mit Google verbinden“), getrennt mit `disconnectDrive`.
    **Kein Konflikt mit der privaten Ausgabe:** `appProperties` sind privat pro OAuth-App. Der private Client
    findet den Ordner der öffentlichen nicht über den Tag und umgekehrt. Wer beide Ausgaben mit demselben Konto
    nutzt (nur der Besitzer), hat zwei Ordner „Blatt-Reader“.
  - **Gewählte Bücher auf allen Geräten** (`pickedBooks.ts`): Die Liste steht in der Sync-Datei als Feld
    `driveBooks` (`DriveBookEntry`: Drive-ID, Name, Größe, MIME-Typ, `bookId`, `addedAt`, `removedAt`). Nicht in
    `appProperties`: höchstens 30 pro App und Datei. `syncVocabulary` liest das Feld (`parseDriveBooks`, verwirft
    Kaputtes), führt es mit `localDriveBooks()` zusammen (`mergeDriveBooks`: pro ID größtes `addedAt` mit dessen
    Name, größtes `removedAt`) und schreibt es über `backupJson(extra)` mit. Das gilt auch privat (dort leer),
    damit das Feld nie verloren geht. Manuelle Sicherungen enthalten es nicht. Aktiv (`isActive`) = nie entfernt
    oder danach wieder gewählt. `localDriveBooks` liest `driveFiles` mit `PICKED_SOURCE`: `imported` →
    `addedAt = pickedAt`, `dismissed` (von `deleteBook`) mit `updatedAt > pickedAt` → `removedAt`.
    `syncPickedBooks` lädt aktive Einträge ohne lokale Zeile. Ein Buch mit gleicher `bookId`, das schon in der
    Bibliothek steht, bekommt nur die Zeile. Fehlt eine Datei bei Google (404/403), wird eine `error`-Zeile
    geschrieben (`downloadBook(…, { rememberMissing })`), damit nicht jeder Abgleich neu fragt. Beim Import durch
    den Abgleich ist `pickedAt` = `addedAt` des Eintrags, nicht die lokale Zeit: Sonst holte ein spät
    abgleichendes Gerät ein woanders entferntes Buch zurück.
    **Regel:** Entfernen auf einem Gerät nimmt das Buch von der Liste. Die anderen Geräte behalten ihre Kopie,
    neue Geräte laden es nicht mehr. Erneutes Wählen setzt ein neues `addedAt`. Öffentlich gibt es kein
    „Wieder laden“, der Lösch-Dialog sagt das.
    Download und Import für beide Ausgaben: `downloadBook` in `syncBooks.ts`.
  - `driveApi.ts`: REST v3 mit injizierbarem `fetchImpl`. Uploads resumable (kein 5-MB-Limit).
  - `driveSync.ts` (`syncDrive`): App-Ordner „Blatt-Reader“ (gefunden über `appProperties.vokabelReader=root`,
    nicht über den Namen; vor der Umbenennung angelegte Ordner heißen „Vokabel-Reader“ und bleiben in Gebrauch,
    angezeigt wird der echte Name aus `DriveState.appFolderName`) → `syncBooks.ts` (neue Drive-IDs
    herunterladen → `importBook`; `driveFiles.state` `imported`/`dismissed`/`error`, `deleteBook` setzt
    `dismissed`) → `syncVocab.ts` (`vokabel-reader-sync.json` laden, `mergeBackup` ohne Einstellungen,
    Stand hochladen).
  - **Mehrere Bücherordner** (seit 25.11.2026): Der App-Ordner ist immer einer, weitere stehen für alle Geräte
    als `appProperties` am App-Ordner, **ein Schlüssel pro Ordner** `bookSource_<id>` = `'1'`. Eine Liste in einem
    Wert passt nicht, weil Drive 124 Byte für Schlüssel und Wert zusammen erlaubt. Das alte `booksFolderId`
    (einzelner Ordner statt App-Ordner) zählt weiter als Quelle und wird erst beim Entfernen gelöscht.
    `sourceIdsOf(app)` liest die Liste, `loadSources` holt die Namen. Ein gelöschter oder nicht mehr
    freigegebener Ordner bekommt nur `error` in `DriveState.sources`, der Rest (auch Vokabeln) läuft weiter.
    Dasselbe gilt für Fehler beim Auflisten (`BookSyncResult.folderErrors`). `listFolderTree(id, skip)`
    überspringt die anderen Quellen, so gehört eine Datei in verschachtelten Quellen zur nächstliegenden.
    `driveFiles.sourceId` (ohne Index, also ohne neue Schema-Version) merkt sich die Quelle und wird bei
    bekannten Dateien nachgetragen bzw. umgehängt. `addBookSource`/`removeBookSource` brauchen ein Tippen
    (Token) und starten danach `syncAgain`. Entfernen lässt die Bücher in der Bibliothek.
  - `FolderPicker.tsx`: eigener Ordner-Browser statt Google Picker (der braucht API-Key und CSP-Einträge und
    taugt am Handy wenig). Er nutzt den vorhandenen Scope `drive.readonly` mit `listChildren`,
    `sharedFolders` (`sharedWithMe = true`), `sharedDrives` (`/drives`) und `findFolders` (Link/ID → genau
    dieser Ordner; Name → `name contains`, exakte Treffer zuerst). Ein eingefügter Link führt direkt in
    den Ordner. Die virtuellen Ebenen („Meine Ablage“ usw.) lassen sich nicht hinzufügen.
  - **Bibliotheksfilter** (`src/library/groups.ts`, `LibraryView`, nur `driveMode === 'folders'`): Chips pro Quelle mit Büchern plus
    „Sonstige“ (vom Gerät oder aus entfernten Quellen), nur bei mindestens 2 Gruppen. Die Zuordnung kommt aus
    `booksBySource()` (`driveFiles` mit `imported`). Ein Buch mit gleichem Inhalt in zwei Ordnern steht in
    beiden. Die Auswahl liegt im Setting `libraryFilter` (in `LOCAL_SETTING_KEYS`).
  - Läuft beim Start, bei `online`, nach einer Quizrunde und per Knopf. Ohne gültiges Token setzt ein
    Hintergrundlauf nur `needsLogin`, dann zeigt `DriveBar` in der Bibliothek den Knopf.
- **Quiz:** `src/quiz/scheduler.ts` (ts-fsrs, Retention 0.9, Fuzz an), Kartentypen `en-de`, `de-en`,
  `cloze`. Welche das Karten-Quiz fragt, wählt `TypeSwitch` oben im Quiz (Setting `cardTypes`, synchronisiert, auch
  die Typen neuer Wörter; mindestens einer bleibt an). Ein neu gewählter Typ ruft `addCardTypes` auf: neue Karten
  für alle Wörter, die nicht ignoriert oder bekannt sind (das Tageslimit für neue Karten gilt). Abgewählte Typen
  behalten ihre Karten, sie werden nur nicht gefragt (Filter `types` in `loadQuizSession`, `countDue` usw.; auch
  das Abzeichen in der Navigation). Die Kacheln fragen immer nur `en-de`, ihr Endbildschirm nennt die übrigen
  gewählten Typen. Lückentext ohne passenden Lesesatz nimmt einen Beispielsatz, nach `fsrs.reps` reihum.
  **Form aus dem Text:** DeepL übersetzt die angetippte Form im Satz („grabbed“ → „schnappte“), gespeichert wird
  unter dem Lemma („grab“). Damit beide Seiten zusammenpassen, setzt `loadQuizSession` `QuizItem.form`
  (`translatedForm` in `src/vocab/forms.ts`): die Form eines Kontexts, dessen Übersetzung gleich `Term.translation`
  ist und die nicht das Lemma ist (hat auch ein Kontext mit dem Lemma diese Übersetzung, bleibt es beim Lemma).
  Englisch→Deutsch, die Antwort von Deutsch→Englisch, Kacheln und das ⓘ-Blatt zeigen dann die Form, klein darunter
  „Grundform: …“. Rein abgeleitet, kein Feld in der DB; ersetzt Claude die Übersetzung durch die der Grundform, fragt
  das Quiz von selbst wieder das Lemma. Term-Status 1–5 ergibt sich aus der kleinsten Stabilität der Karten; 0 = ignoriert, 6 = bekannt.
  - **Antworten:** drei Knöpfe, „Falsch“ = `Again`, „Richtig, langsam“ = `Hard`, „Richtig, schnell“ = `Good`.
    `Easy` gibt es im Quiz nicht mehr (der Bonus vergrößert die Abstände sprunghaft), alte Logs mit Rating 4
    bleiben gültig und zählen als richtig. Unter jedem Knopf steht der Abstand, den FSRS daraus macht.
    Die Knöpfe stehen in der Rückseite direkt nach Antwort und IPA (Prop `ratings` von `Back`), Erklärung,
    Lesesatz und Beispiele erst darunter: sonst rutschen sie bei viel Inhalt aus dem Bild.
  - **Satz unter dem Wort:** Englisch→Deutsch zeigt klein einen englischen Satz (`hintSentence`): einen
    Beispielsatz von Claude, nach `fsrs.reps` reihum, ohne Beispiele den Lesesatz. Die Rückseite wiederholt den
    Satz der Vorderseite nicht (`frontSentence` → Prop `shown`, gilt auch für den Lückentext).
  - **Ohne Ende:** `QuizView` lädt in Stapeln zu 20 (`loadQuizSession`). Ist ein Stapel durch, kommt sofort der
    nächste. „Geschafft!“ erscheint erst, wenn nichts mehr fällig ist. „Weiter üben“ lädt mit `extra: true`:
    erst Fälliges, dann gelernte, nicht fällige Karten (`practiceCards`: `state !== 0`, nicht gesperrt,
    `due > now`, nach `due` aufsteigend, also die am ehesten vergessenen zuerst). `exclude` = Karten des letzten
    Stapels, damit dieselben nicht gleich wieder kommen; bleibt sonst nichts, werden sie doch genommen. Neue
    Wörter bleiben beim Tageslimit (Wunsch des Nutzers). Freie Antworten laufen ganz normal durch FSRS: bei hoher
    Abrufwahrscheinlichkeit wächst die Stabilität kaum, ein „Falsch“ holt das Wort zurück. Drive-Abgleich nach
    jedem Übungsstapel, beim Beenden und beim Verlassen der Seite, wenn neue Antworten da sind.
  - **Statistik pro Wort:** `termStats(termId)` → `summarizeReviews` (`src/quiz/stats.ts`) über alle
    `reviewLogs` des Wortes (alle Kartentypen): gefragt, richtig (alles außer `Again`), falsch, Anzahl lokaler
    Kalendertage, zuletzt. Kein eigenes Feld: die Logs sind schon in Sicherung und Drive-Abgleich
    (`mergeBackup`, doppelte über `cardId + reviewedAt` erkannt) und verschwinden mit dem Wort. Anzeige im
    Wortdetail (`term-stats`) und als Zeile auf der Kartenrückseite (`card-stats`).
- **Kacheln** (`src/quiz/TileQuiz.tsx`, reine Logik in `tiles.ts`): zweite Quiz-Art neben den Karten,
  Umschalter „Karten | Kacheln“ im Quiz, Setting `quizStyle` pro Gerät (`LOCAL_SETTING_KEYS`). `QuizView` ist nur
  die Weiche und liest `quizStyle` per `getSettings()` (mit `useSettings()` liefe kurz das Karten-Quiz an);
  gemeinsame Teile (`Back`, `BookPicker`, Endbildschirm `QuizEnd`, `StyleSwitch`) in `QuizParts.tsx`.
  - **Runde:** 8 Kacheln am Handy (≤ 600 px, 2 × 4), sonst 12 (4 × 3), Zeilenhöhe aus `100dvh`, damit die Runde
    ohne Scrollen passt. Abgelegte Kacheln lassen eine leere Stelle, damit nichts nachrutscht.
  - **Nur `en-de`:** Vorderseite = Lemma, Rückseite = Übersetzung und IPA. Lückentext-Sätze sind für eine
    Kachel zu lang. Dafür haben `loadQuizSession`, `countDue`, `countPractice`, `nextDueAt` und `quizBooks`
    einen optionalen Filter `types`. Der Endbildschirm nennt fällige Karten anderer Art („Im Karten-Modus
    weiter“).
  - **Bewertung:** „Kenn ich“ = `Good`, „Kenn ich nicht“ = `Again`, das Umdrehen kostet nichts (Wunsch des
    Nutzers: Nachprüfen soll nicht bestraft werden). Gespeichert wird sofort beim Ablegen, in einer
    Warteschlange (`queue`), damit „Rückgängig“ auf die Schreibvorgänge wartet. Logs tragen `via: 'tiles'`
    (nicht indiziert, keine neue Version), für spätere Statistik.
  - **Rückgängig:** `recordReview` gibt `{ next, undo }` zurück, `undoReview(undo)` stellt Karte, Log und
    Wortstatus wieder her (mit neuem `updatedAt`). Schrittweise bis zum Rundenanfang, auch noch in der
    Sekunde „Runde n: …“, danach ist die Runde fest. Ein Drive-Abgleich sperrt alles bis dahin (`locked`):
    die Gegenseite hätte die Antwort schon und brächte sie beim nächsten Abgleich zurück. Bekannte Lücke: ein
    Abgleich, den nicht das Quiz startet (`online`-Ereignis), sperrt nicht.
  - **Nächste Runde:** ohne Tippen. Die „Kenn ich nicht“-Wörter der Runde (frisch aus der DB, `recordReview`
    rechnet vom übergebenen Kartenstand) plus neue aus `loadQuizSession`, zufällig gemischt (`nextRound`).
    Drive-Abgleich beim Rundenwechsel erst ab 20 Antworten (etwa ein Stapel des Karten-Quiz), sonst beim
    Beenden und beim Verlassen.
  - **Ziehen:** Pointer Events, kein HTML5-DnD (geht nicht mit Touch). Die Kachel fängt den Zeiger
    (`setPointerCapture`), `touch-action: none`. `createTileDrag` unterscheidet Tippen und Ziehen (8 px), die
    Verschiebung geht direkt in `style.transform` (kein Render pro Bewegung). Abgelegt wird nach `zoneAt`:
    alles ab 16 px über der Zonenleiste zählt, linke Hälfte „Kenn ich nicht“, rechte „Kenn ich“.
  - **Knöpfe ✗ ⓘ ✓** auf der Rückseite: Ziehen soll auch auf ihnen beginnen können, darum fängt die Kachel
    den Zeiger auch dort. Ein gefangener Zeiger klickt aber die Kachel, nicht den Knopf. Deshalb löst
    `onPointerUp` bei einem Tippen die Aktion aus (`data-action`), der native `click` zählt nur mit
    `detail === 0` (Tastatur). Nach einem Fingertipp schickt Chrome noch einen `click` an die Stelle, und der
    traf den eben von ⓘ geöffneten Blatt-Hintergrund und schloss das Blatt gleich wieder (E2E-Test). Darum
    `preventDefault` bei `touchend` auf der Kachel.
  - **Tastatur:** Leertaste/Enter dreht um, ← oder 1 „Kenn ich nicht“, → oder 3 „Kenn ich“ (fokussierte
    Kachel, sonst die erste), danach Fokus zur nächsten. Strg+Z nimmt zurück.
  - **Drehung:** CSS 3D (`rotateY`, `backface-visibility`). Die abgewandte Seite hat `pointer-events: none`.
    Bei `prefers-reduced-motion` wird überblendet. Der Block muss *nach* den Kachel-Regeln stehen, sonst
    gewinnen diese bei gleicher Spezifität.
- **Quiz pro Buch:** Route `#/quiz/<bookId>`. Ein Wort gehört zu einem Buch, wenn es dort einen Kontext hat
  (`termIdsForBook`, Index `contexts.bookId`, kein eigenes Feld, also kein Schema-Update). Nur ein Filter:
  Karten, FSRS-Stand und Tageslimit für neue Karten bleiben gemeinsam. `quizBooks()` liefert Bücher mit
  Wörtern im Quiz und fälligen Karten (Auswahl im Quiz, Link „Quiz · n fällig“ in der Bibliothek),
  `booksWithWords()` den Buchfilter der Vokabelliste. Titel kommen aus den Kontexten, damit auch aus der
  Bibliothek entfernte Bücher erscheinen. Wörter ohne Satz gehören zu keinem Buch, nur zu „Alle Bücher“.

