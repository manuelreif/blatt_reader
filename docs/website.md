# Website für den Blatt-Reader

Stand: 01.01.2027. Die Seite ist seit 12.12.2026 online. Hochgeladen wird sie mit `npm run deploy:website` (auch Teil von
`npm run deploy`), lokal läuft sie mit `npm run dev:website`. Pflege: Abschnitt 9.

## 1. Ziel

Eine eigene Website, schlank und hochwertig:

- **Am Computer** zeigt sie einen QR-Code. Wer ihn mit dem Handy scannt, landet in der öffentlichen App: zuerst im
  Einrichtungs-Assistenten, danach bei „App installieren“.
- **Am Handy** steht statt des QR-Codes ein großer Knopf „App öffnen“.

Die Seite ist auf Deutsch, denn sie richtet sich an Deutschsprachige, die Englisch lernen. Eine englische Fassung
kann später dazukommen.

## 2. Entscheidungen (11.12.2026)

- **Adresse:** Die Website liegt unter `<domain>`, die App unter `app.<domain>`. So bleiben beide getrennt und schlank:
  Wer nur schaut, lädt nicht die rund 6,5 MB der App mit Service Worker, und an der App ändert sich nichts. Die
  Domain ist gemietet (Name nur in `CLAUDE.local.md`).
  - In `docs/veroeffentlichen.md` wird die App-Adresse zu `app.<domain>`: Custom Domain in Cloudflare,
    JavaScript-Quellen im Google-Projekt `https://app.<domain>`.
  - Der QR-Code zeigt auf `https://app.<domain>/` (`PUBLIC_APP_URL`).
- **Stil: Dunkel & modern.** Der Besitzer hat aus drei Stilproben gewählt (Editorial, Dunkel & modern, Mischung).
  Eine Produktseite wie bei Tech-Start-ups: fast schwarzer Grund mit Lichtschein und feinem Raster, fette
  serifenlose Schrift, Glas-Flächen, schräg gestelltes Handy. Die Farben bleiben die der App (Abschnitt 5).
- Verworfen: App unter `<domain>/app/` (die App müsste umgebaut werden: Pfade, Service Worker, Manifest,
  `_routes.json`, rechtliche Seiten und Tests gehen von `/` aus) und eine Startseite in der App (Besucher laden die
  ganze App, Suchmaschinen finden wenig).

## 3. Aufbau im Repo

Die Website ist ein **Quarto-Projekt** im Ordner `website/`, damit der Besitzer die Texte selbst in Markdown pflegen
kann (Anleitung: Abschnitt 9). Quarto läuft mit `minimal: true`: kein Bootstrap, keine Quarto-Skripte, das Aussehen
kommt ganz aus dem eigenen CSS.

| Datei | Inhalt |
|---|---|
| `website/index.qmd` | alle Texte und der Aufbau der Seite (Markdown mit `:::`-Blöcken) |
| `website/assets/style.css` | das Aussehen; jede Block-Klasse aus `index.qmd` hat hier ihre Regeln |
| `website/assets/site.js` | Demo, Installations-Reiter, aufklappbare Fragen (reines JavaScript, ohne Build) |
| `website/assets/demo-lib.js` | reine Hilfsfunktionen (Satz finden, Wort trennen, Gerät erkennen), getestet |
| `website/prerender.ts` | läuft vor jedem Rendern: schreibt `_variables.yml`, `_generated/` und `_build/` (gitignored) |
| `website/postrender.ts` | läuft nach jedem Rendern: rechtliche Seiten, `robots.txt`, `sitemap.xml`, `_headers` in die Ausgabe |
| `website/qr.ts`, `website/site.ts` | QR-Code als SVG; Variablen, Kopfzeilen, Header, Sitemap (reine Funktionen, getestet) |
| `website/make-og.ts`, `assets/og.jpg` | `npm run og:website`: das Vorschaubild für geteilte Links (committet) |
| `website/_quarto.yml`, `head.html`, `foot.html` | Quarto-Einstellungen, Kopf- und Fußzeilen des HTML |

- **Befehle:** `npm run dev:website` (`quarto preview`, Port 5181, lädt bei jeder Änderung neu) und
  `npm run build:website` (`quarto render`) → `dist-website/`. Beide wechseln erst in den Ordner `website/`: Aus dem
  Repo-Ordner heraus liest Quarto `.env.example` und bricht ab, weil die Variablen dort leer sind.
- **Was der Build einfüllt** (`prerender.ts`): `{{< var app_url >}}` und `app_host` aus `PUBLIC_APP_URL` in
  `.env.public` (fehlt sie, zeigt alles auf den Dev-Server der öffentlichen App, `http://localhost:5180/`),
  `dict_entries` aus `public/dict/en-de/index.json`, `source_url` aus `SOURCE_URL` oder dem Git-Remote. Dazu kommen nach
  `_generated/`: QR-Code, App-Symbol, die zwei App-Screenshots aus `public/screenshots/` und die Schrift Inter
  (latin und latin-ext) aus `@fontsource-variable/inter`. Nach `_build/` (nicht in die Ausgabe): `meta.html` mit
  kanonischer Adresse, Vorschau für geteilte Links (Open Graph) und JSON-LD, Titel und Beschreibung aus dem Kopf von
  `index.qmd`, die Website-Adresse aus `PUBLIC_SITE_URL` (fehlt sie: `http://localhost:5181/`).
- **Was danach dazukommt** (`postrender.ts`, schreibt direkt in die Ausgabe, auch in der Vorschau):
  `impressum/`, `datenschutz/`, `lizenzen/` aus `websitePages()` in `server/pages.ts` (derselbe Text wie in der App,
  im dunklen Stil der Website, Angaben aus `IMPRESSUM_*` in `.env.public`); was diese Seiten verlinken (`icon.svg`,
  `brand/pattern.svg`, Lizenztext der Schrift); `robots.txt`, `sitemap.xml`; `_headers` mit strenger CSP. Die Seiten
  liegen als Ordner (`impressum/index.html`), damit die Vorschau und Cloudflare Pages dieselben Links bedienen.
- **Echte Adressen nie ins Repo:** `index.qmd` enthält nur Variablen, `tests/website.test.ts` prüft das.
- **Gewicht** (ungepackt): HTML 18 KB, CSS 25 KB, JavaScript 19 KB, Schrift 48 KB (latin), Symbol 13 KB, QR-Code
  23 KB. Ohne die zwei Screenshots also deutlich unter 150 KB. `npm run build:website` leert `dist-website/` vorher,
  denn Quarto räumt den Ausgabeordner nicht selbst auf.
- **Hochladen:** `npm run deploy:website` (`scripts/deploy.mjs`, Projektname aus `CF_PAGES_PROJECT_WEBSITE`, ohne
  `PUBLIC_APP_URL` und `PUBLIC_SITE_URL` kein Upload; Quarto muss installiert sein). Nur von `main`, kein Push und kein
  Deploy ohne ausdrückliches Wort des Besitzers.

## 4. Seitenaufbau

1. **Kopfzeile:**
   - Logo
   - Navigation: Funktionen · So geht's · Datenschutz · Fragen
   - Knopf „App öffnen“
2. **Startbereich:**
   - Überschrift, Vorschlag: „Englisch lernen mit den Büchern, die du ohnehin lesen willst.“
   - ein Satz darunter, z. B. „Kostenlos, ohne Konto, deine Daten bleiben auf deinem Gerät.“
   - am Computer der QR-Code mit der Adresse als Text darunter, am Handy der Knopf
   - eine echte App-Ansicht in einem Handy-Rahmen
3. **„Probier's aus“**, eine kleine Demo zum Antippen:
   - Text: der Anfang von „Pride and Prejudice“ (1813, gemeinfrei), wie bei den Screenshots
   - Ablauf: Wort antippen → Karte mit Übersetzung. „Speichern“ → die Karte dreht sich wie im Quiz.
   - Die Bedeutungen werden von Hand geschrieben, ohne Daten aus dem Ding-Wörterbuch (GPL, darf nicht in den
     Quellcode).
   - Die Demo braucht keine Netzverbindung.
4. **In drei Schritten:** Lesen → Antippen → Wiederholen. Spaced Repetition (FSRS) einfach erklärt: Ein Wort kommt
   wieder, kurz bevor man es vergessen würde.
5. **Funktionen als Kachelraster:**
   - EPUB und PDF
   - Offline-Wörterbuch: die Zahl der Einträge liest der Build aus `public/dict/en-de/index.json` (derzeit 392.065)
   - DeepL im Satzkontext (freiwillig, eigener Key)
   - Markierungen
   - Quiz mit Karten und Kacheln
   - Erklärungen per KI (Copy-Paste oder Gemini)
   - funktioniert offline
   - hell und dunkel
   - Google Drive, Gemini im Satz und das Unterstreichen gespeicherter Wörter stehen in den passenden Kacheln: Mit dem
     Quiz (zwei Zeilen hoch) füllen acht Kacheln das Raster genau, eine neunte stünde allein in einer Zeile
6. **Datenschutz-Versprechen** auf Navy-Grund:
   - kein Konto
   - kein Tracking
   - die Daten liegen im eigenen Browser, mit Abgleich auch im eigenen Google Drive
   - der Quellcode ist offen
7. **Installieren** mit drei Reitern:
   - Android (Chrome)
   - Computer (Chrome, Edge)
   - iPad und iPhone, mit dem Hinweis, die App zuerst auf den Home-Bildschirm zu legen. Ein iPad nennt sich meist Mac,
     darum erkennt `visitorDevice` (`demo-lib.js`) es am Touchscreen
8. **Fragen und Antworten:**
   - Was kostet das?
   - Brauche ich DeepL?
   - Wo liegen meine Bücher?
   - Welche Sprachen gehen? (nur Englisch → Deutsch)
   - Geht das am iPad und iPhone?
   - Wie sichere ich meine Daten?
9. **Fußzeile:** Impressum, Datenschutz, Lizenzen, Quellcode.

**Ehrlichkeit:**

- keine erfundenen Bewertungen, Nutzerzahlen oder Funktionen
- jede Aussage muss die App heute schon erfüllen

## 5. Gestaltung (Dunkel & modern)

- **Farben** aus `src/styles.css`, in `website/assets/style.css` als Variablen:

  | Farbe | Wert | Einsatz |
  |---|---|---|
  | Grund | `#070b11` | Seite |
  | Navy | `#141f2d` | Datenschutz-Band, Text auf Creme |
  | Creme | `#e6dfca` | Schrift, Hauptknopf |
  | Papier | `#f4efe3` | Buchseite der Demo, QR-Code |
  | Markierungsgelb | `#f3d97a` | Überschriften-Kicker, markiertes Wort, Fokusrahmen |
  | Blau `rgb(54 92 158)` | | Lichtschein |

  Nur dunkel (`color-scheme: dark`), kein heller Modus: Der Stil lebt vom dunklen Grund.
- **Schrift:** Inter (SIL OFL) als variable Schrift, selbst gehostet über `@fontsource-variable/inter`, ohne
  Verbindung zu Google Fonts (DSGVO). Die Buchseite der Demo nutzt eine Systemserife wie die App.
- **Gestaltungselemente:**
  - Lichtschein und Raster hinter dem oberen Teil (`.backdrop`)
  - schwebende Glas-Leiste oben (`backdrop-filter`), Glas-Kacheln mit feinem Rand
  - Überschrift mit Farbverlauf von Creme nach Blaugrau
  - ein Handy-Rahmen aus CSS, ohne Abbildungen echter Herstellergeräte, im Startbereich leicht schräg
- **Bewegung:** Kacheln und Abschnitte gleiten beim Scrollen herein (CSS scroll-driven animations, nur als Zugabe).
  Ohne Unterstützung bleibt alles sichtbar, `prefers-reduced-motion` schaltet alle Bewegungen ab. Achtung:
  Ganzseiten-Screenshots von Playwright zeigen die Elemente unsichtbar, dafür `reducedMotion: 'reduce'` setzen.
- **Barrierefreiheit:**
  - Kontrast nach WCAG AA
  - alles per Tastatur bedienbar: Demo-Wörter sind Knöpfe, Escape schließt die Karte, Reiter nach dem
    WAI-ARIA-Muster (Pfeiltasten, Pos1/Ende)
  - sichtbarer Fokus (gelber Rahmen), „Zum Inhalt“-Link
  - Alt-Texte

## 6. Technik

- **QR-Code** (fertig): `website/qr.ts` mit npm `qrcode` (MIT), Fehlerkorrektur H, das App-Emblem in der Mitte (deckt
  rund 7 % der Felder ab, H verkraftet 30 %), Navy auf Creme, runde Felder. Geprüft: Screenshot der gerenderten
  Seite, mit jsQR dekodiert, Ergebnis genau `PUBLIC_APP_URL`. Der E2E-Test prüft dasselbe bei jedem Lauf.

- **Bilder:**
  - Vorschaubild zum Teilen (fertig): `website/make-og.ts` setzt es mit Playwright aus Überschrift (`# …` in
    `index.qmd`), Symbol, Schrift und `public/screenshots/narrow-1.jpg` zusammen, 1200×630, JPEG, ohne Adresse
    (darum darf es ins Repo). Die Website selbst braucht zum Bauen keinen Browser.
  - Mehr App-Screenshots (Bibliothek, Quiz, Dunkelmodus) zurückgestellt: Sie brauchen neue Plätze auf der Seite,
    das würde das gewählte Aussehen ändern. Erst nach Rücksprache mit dem Besitzer.
- **Rechtliche Seiten** (fertig):
  - Impressum, Datenschutz und Lizenzen baut `postrender.ts` aus `server/pages.ts` (`websitePages`), damit es nur
    einen Text gibt. Der Datenschutztext (App und Website gleich) hat einen Absatz „Website“; „Hosting“ nennt beide.
  - Die E-Mail-Adresse steht nur als HTML-Entities im Quelltext (`emailLink`): Browser zeigen und öffnen sie wie
    gewohnt, einfache Adress-Sammler finden sie nicht. Das gilt auch für die Seiten der App.
  - `/lizenzen/` der Website nennt die Schrift (SIL OFL, Volltext unter `/licenses/Inter-OFL.txt`), die
    QR-Bibliothek und verlinkt die Lizenzen der App.
  - Impressum nur mit Name und Wohnort (§ 25 Abs. 5 MedienG für kleine Websites): Die Seite ist kostenlos, ohne
    Werbung und ohne Einnahmen. Kommt je Geld ins Spiel (Werbung, Spenden), braucht es eine Anschrift (§ 5 ECG),
    dann reicht eine Zustelladresse. Keine Rechtsberatung.
- **Suchmaschinen und Teilen** (fertig):
  - `meta description` (aus dem Kopf von `index.qmd`), `canonical`, Open Graph, `twitter:card`
  - JSON-LD `WebApplication` (Unterart von `SoftwareApplication`): kostenlos, im Browser, Sprache Deutsch
  - `sitemap.xml` (nur die Startseite) und `robots.txt`; die Website ist indexierbar, anders als die private Ausgabe.
- **Sicherheit und Datenschutz** (fertig):
  - `_headers`: CSP ohne fremde Quellen (`default-src 'none'`, Skript, Stile, Schrift und Bilder nur `'self'`,
    CSS-Masken als `data:`), Inline-Stile nur mit Hash (Quartos `<style>` im Kopf und die der rechtlichen Seiten,
    `postrender.ts` rechnet sie aus jeder HTML-Datei der Ausgabe aus, kein `'unsafe-inline'`), dazu `nosniff`,
    `Referrer-Policy`, `Permissions-Policy` und `frame-ancestors 'none'`.
  - keine Cookies und kein Tracking, darum auch kein Cookie-Banner
  - **Cloudflare:** Die „E-Mail-Adressverschleierung“ der Zone (Scrape Shield) würde Adressen im Klartext durch ein
    Skript ersetzen, das die CSP verbietet. Weil die Adresse nur als Entities im HTML steht, greift sie nicht.

## 7. Reihenfolge (je ein Commit mit Doku)

1. [x] **Entwurf:** drei Stilproben als Screenshots, der Besitzer hat „Dunkel & modern“ gewählt (11.12.2026).
2. [x] **Die ganze Seite** mit allen Abschnitten, Texten und der Demo, als Quarto-Projekt. QR-Code beim Build.
   Geprüft: Unit (`tests/website.test.ts`: Adresse, Variablen, QR-Code, Demo-Wörter), Screenshots mit 390 und
   1440 px, Demo per Klick (Wort → Karte → Speichern → Aufdecken), kein Querscrollen bei 390 px, keine Fehler in der
   Konsole, QR-Code der gerenderten Seite dekodiert.
3. [x] Das Vorschaubild zum Teilen (`npm run og:website`, 12.12.2026). Mehr App-Screenshots zurückgestellt (Abschnitt 6).
4. [x] Rechtliche Seiten, `_headers` und die Dateien für Suchmaschinen (12.12.2026). Geprüft: Unit
   (`tests/website.test.ts`: Kopfzeilen, JSON-LD, Vorschaubild, Sitemap, CSP-Hashes, rechtliche Seiten, Adresse nur
   als Entities), gebaute Seite mit den Headern aus `_headers` in Chromium: Start und alle drei Seiten bei 390 und
   1440 px ohne CSP-Fehler, ohne fehlgeschlagene Anfragen, ohne Querscrollen, Demo per Klick; Vorschau von leerem
   Stand (`quarto preview`) liefert alle Seiten.
5. [x] Das Deploy-Ziel `website` in `scripts/deploy.mjs` (`npm run deploy:website`, auch in `npm run deploy`,
   12.12.2026). Prüft zusätzlich zu den Apps: alle Seiten und `_headers` im Build, `PUBLIC_APP_URL` und
   `PUBLIC_SITE_URL` sind verschiedene https-Adressen, keine Datei nennt `localhost`; Adressen und Impressum nur aus
   den `.env`-Dateien, nie aus der Shell. Geprüft: Probelauf mit `--dry-run`, ohne `PUBLIC_APP_URL` bricht er ab.
6. [x] **E2E-Tests** (`E2E_EDITION=website npm run e2e`, `e2e/website.spec.ts`, 12.12.2026): baut die Seite frisch
   mit Testadressen (`E2E_SITE` in `playwright.config.ts`) und liefert sie mit ihren `_headers` aus wie Pages
   (`e2e/serve-website.mjs`, Port 4181, unbekannte Pfade 404). Prüft: QR-Code dekodiert (jsQR) = App-Adresse,
   am Computer QR statt Knöpfen, am Handy (400 px, Android) Knopf statt QR und der Android-Reiter vorgewählt (die
   anderen Geräte in `tests/website.test.ts`); in einem Durchgang alle vier Seiten ohne fremde Anfragen, CSP- oder
   Skriptfehler, CSP ohne `unsafe-inline`, E-Mail nie im Klartext im HTML, alle Links (Seiten und Dateien 200, Anker
   vorhanden, fremde nur https, Mail nur die Impressum-Adresse), Impressum mit den Angaben; Demo, Reiter (Pfeile, Pos1, Ende)
   und Fragen per Tastatur; kein Querscrollen bei 400 px, auch mit offener Karte.
7. [x] **Doku:** `docs/veroeffentlichen.md` (Adresse `app.<domain>`, drittes Cloudflare-Projekt, Mail-Einträge und
   DNSSEC beim Umzug, Platzhalter-Einträge vor den eigenen Domains löschen, 12.12.2026).
8. [x] **Eigene Fehlerseite** `404.html` (aus `websitePages` in `server/pages.ts`, 12.12.2026): Pages liefert sie
   für jede unbekannte Adresse mit Status 404, statt der Startseite. Geprüft: Unit und E2E (Status, Text,
   noindex, Weg zurück, keine CSP-Fehler).
9. [x] **Online stellen** (12.12.2026): Cloudflare-Projekte `<öffentlich>` und `<website>` angelegt, eigene Domains
   `app.<domain>`, `<domain>` und `www.<domain>` verbunden (Platzhalter des Anbieters ersetzt), `npm run deploy`
   von `main` (`docs/veroeffentlichen.md` 3.2, 3.4).

## 8. Was der Besitzer erledigt hat

- **Zum Ansehen und Pflegen nichts:** `npm run dev:website` läuft lokal ohne Domain.
- **Erledigt:** Domain gemietet (11.12.2026) und zu Cloudflare umgezogen (Nameserver und DNSSEC, 11.12.2026);
  Impressum-Angaben und `PUBLIC_SITE_URL` in `.env.public`; Weiterleitung der Kontaktadresse beim Anbieter.
- **Ebenfalls erledigt** (12.12.2026, `docs/veroeffentlichen.md` Abschnitt 3): Google-Projekt und das dritte
  Cloudflare-Projekt mit der Custom Domain `<domain>`.
- **Noch offen:** die Tests auf echten Geräten vor dem Verteilen des QR-Codes (`docs/veroeffentlichen.md` Abschnitt 7).

## 9. Pflegen (für den Besitzer)

Alle Texte stehen in `website/index.qmd`. Ansehen beim Bearbeiten:

```bash
npm run dev:website      # öffnet http://localhost:5181, lädt nach jedem Speichern neu
```

- **Blöcke:** `::: {.klasse}` … `:::` umschließt einen Abschnitt, die Klasse bestimmt das Aussehen. Ein einzelnes
  Wort reicht auch: `::: hint`. Die Blöcke dürfen ineinander stehen, jeder braucht sein schließendes `:::`.
- **Abschnitt:** `::: {#anker .part}`, darin `## Überschrift {eyebrow="Kleine Zeile darüber"}` und darunter
  optional ein Einleitungsabsatz. Der `#anker` ist das Ziel der Links in der Kopfzeile (`[Fragen](#fragen)`).
- **Knopf:** `[Text](ziel){.btn .btn-cream}` (hell) oder `{.btn .btn-ghost}` (umrandet).
- **App-Adresse:** immer `{{< var app_url >}}` (Link) bzw. `{{< var app_host >}}` (lesbar), nie die echte
  Adresse hineinschreiben. Weitere: `{{< var dict_entries >}}`, `{{< var source_url >}}`.
- **Titel und Beschreibung** im Kopf von `index.qmd` (`pagetitle`, `description-meta`, in Anführungszeichen)
  gelten auch für die Vorschau beim Teilen und für Suchmaschinen.
- **Vorschaubild:** Nach einer neuen Hauptüberschrift (`# …`) `npm run og:website` laufen lassen und
  `website/assets/og.jpg` mitcommitten.
- **Impressum, Datenschutz:** Die Texte stehen in `server/pages.ts` (gemeinsam mit der App), deine Angaben in
  `.env.public` (`IMPRESSUM_*`).
- **Funktions-Kachel:** `::: {.tile icon="book"}` mit `### Titel` und einem Absatz. Symbole: `book`, `translate`,
  `lines`, `pen`, `spark`, `offline`, `moon`, dazu die Modus-Symbole `read`, `translate-mode`, `mark`. Ein neues
  Symbol braucht eine Zeile in `assets/style.css` (`[data-icon="name"]`, ein SVG-Pfad mit 24×24, Strich 1.6).
- **Schritt, Datenschutz-Versprechen:** `::: step` bzw. `::: promise` mit `### Titel` und Text. Die Nummern der
  Schritte zählt das CSS.
- **Frage:** im Block `::: faq` eine Überschrift `### Frage?` und darunter die Antwort. Das Aufklappen macht
  `assets/site.js`.
- **Installations-Reiter:** `::: {.tab label="Android" device="android"}` mit einer nummerierten Liste. `device`
  (`android`, `desktop`, `ios`) wählt den Reiter für das Gerät des Besuchers vor.
- **Demo-Wort:** `[fortune]{.w pos="Nomen" de="Vermögen" senses="Glück; Vermögen, Reichtum; Schicksal"}`. Den
  Satz findet die Seite selbst. Bedeutungen von Hand schreiben, nie aus dem Ding-Wörterbuch kopieren (GPL).
- **Modus-Leiste der Demo:** im Block `::: modes` eine Zeile pro Modus,
  `[Markieren]{.mode mode="mark" icon="mark" hint="…"}`. `mode` ist `read`, `translate` oder `mark` (Reihenfolge
  wie in der App, der Zwei-Finger-Tipp schaltet reihum), `hint` erscheint nach dem Wechsel und in der leeren Karte.
  Die drei Symbole sind dieselben wie in der App (`src/reader/ModeIcon.tsx`): Pfade nur gemeinsam ändern.
- **Nicht als Klassen verwenden:** `section` (Pandoc verschluckt sie), `aside` und `column-margin` (Quarto macht
  daraus Randnotizen). Neue Klassen brauchen Regeln in `assets/style.css`.
- **Ehrlichkeit:** Jede Aussage muss die App heute schon erfüllen.
- Vor dem Commit: `npm test` (prüft u. a. die Variablen und die Demo-Wörter), `E2E_EDITION=website npm run e2e` und ein Blick auf `npm run dev:website`
  am Handy-Format (Chrome-Entwicklertools, 390 px).
