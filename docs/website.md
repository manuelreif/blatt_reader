# Website für den Blatt-Reader (Plan, noch nicht begonnen)

Stand: 09.12.2026. Diese Datei hält fest, wie die Website gebaut werden soll, damit die Arbeit jederzeit direkt
beginnen kann. Gebaut ist davon noch nichts. Zuerst sind zwei Fragen zu klären (Abschnitt 2), danach geht es mit
Schritt 1 der Reihenfolge weiter (Abschnitt 7).

## 1. Ziel

Eine eigene Website, schlank und hochwertig:

- **Am Computer** zeigt sie einen QR-Code. Wer ihn mit dem Handy scannt, landet in der öffentlichen App: zuerst im
  Einrichtungs-Assistenten, danach bei „App installieren“.
- **Am Handy** steht statt des QR-Codes ein großer Knopf „App öffnen“.

Die Seite ist auf Deutsch, denn sie richtet sich an Deutschsprachige, die Englisch lernen. Eine englische Fassung
kann später dazukommen.

## 2. Zuerst entscheiden

### 2.1 Adresse

**Empfehlung:** die Website unter `<domain>`, die App unter `app.<domain>`.

- So bleiben beide getrennt und schlank. Wer nur schaut, lädt nicht die rund 6,5 MB der App mit Service Worker,
  und an der App ändert sich nichts.
- Folgen:
  - In `docs/veroeffentlichen.md` wird die App-Adresse zu `app.<domain>`: Custom Domain in Cloudflare,
    JavaScript-Quellen im Google-Projekt `https://app.<domain>`.
  - Der QR-Code zeigt auf `https://app.<domain>/`.
  - Noch ist nichts online, die Umstellung betrifft also nur die Doku.

**Alternativen:**

- **Website unter `<domain>/`, App unter `<domain>/app/`.** Dafür müsste die App umgebaut werden: Pfade, Service
  Worker, Manifest, `_routes.json`, rechtliche Seiten und Tests gehen heute alle von `/` aus.
- **Keine eigene Website, nur eine Startseite in der App.** Besucher laden dann sofort die ganze App, und
  Suchmaschinen finden wenig.

### 2.2 Stil

**Empfehlung: Editorial,** also wie ein schön gesetztes Buch:

- Creme-Papier und Navy-Tinte
- eine Serifenschrift für die Überschriften
- viel Weißraum

Das passt zum Namen „Blatt“ und zum Lesen, und es wirkt hochwertig und ruhig.

**Alternativen:**

- **Dunkel & modern:** eine Tech-Produktseite mit Lichtschein und viel Bewegung. Wirkt dynamisch, aber
  austauschbarer.
- **Mischung:** ein Navy-Startbereich wie „Lesen am Abend“, darunter helle Buchseiten.

## 3. Aufbau im Repo

- Ein Ordner `website/` im selben Repo mit eigener `website/vite.config.ts`. Ausgabe nach `dist-website/`, das kommt
  in die `.gitignore`.
- Reines HTML und CSS mit wenig TypeScript, ohne React.
  - Ziel: Lighthouse 100 in allen Kategorien.
  - Ziel: ohne Bilder unter 150 KB.
- Neue Befehle:
  - `npm run dev:website` mit eigenem Port, z. B. 5181; die Ports 5173, 5179, 5180, 4179 und 4180 sind schon belegt
  - `npm run build:website`
- `npm run deploy` bekommt in `scripts/deploy.mjs` ein drittes Ziel `website`:
  - Der Projektname kommt aus `CF_PAGES_PROJECT_WEBSITE` in `.env`.
  - Die App-Adresse kommt aus `PUBLIC_APP_URL` in `.env.public`. Fehlt sie, lädt der Deploy die Website nicht hoch.
  - Echte Adressen nie ins Repo, im Repo stehen Platzhalter wie `<domain>` (siehe `CLAUDE.md`).
- Die Arbeit läuft auf dem Branch `oeffentliche-version`, weil die Website `server/pages.ts` und
  `scripts/deploy.mjs` von dort braucht. Es gelten dieselben Regeln: ein Commit pro Schritt mit Doku, kein Push und
  kein Deploy ohne ausdrückliches Wort des Besitzers.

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
   - Drive erst erwähnen, wenn es in der öffentlichen Ausgabe gebaut ist
6. **Datenschutz-Versprechen** auf Navy-Grund:
   - kein Konto
   - kein Tracking
   - die Daten liegen im eigenen Browser
   - der Quellcode ist offen
7. **Installieren** mit drei Reitern:
   - Android (Chrome)
   - Computer (Chrome, Edge)
   - iPhone, mit dem Hinweis „nicht getestet“
8. **Fragen und Antworten:**
   - Was kostet das?
   - Brauche ich DeepL?
   - Wo liegen meine Bücher?
   - Welche Sprachen gehen? (nur Englisch → Deutsch)
   - Geht das am iPhone?
   - Wie sichere ich meine Daten?
9. **Fußzeile:** Impressum, Datenschutz, Lizenzen, Quellcode.

**Ehrlichkeit:**

- keine erfundenen Bewertungen, Nutzerzahlen oder Funktionen
- jede Aussage muss die App heute schon erfüllen

## 5. Gestaltung (für Editorial)

- **Farben** wie in `src/styles.css`:

  | Farbe | Wert |
  |---|---|
  | Navy | `#141f2d` |
  | Creme | `#e6dfca` |
  | Papier | `#f4efe3` |
  | Markierungsgelb | `#f3d97a` |

  Hell und dunkel über `prefers-color-scheme`.
- **Schrift:**
  - Überschriften in einer Serifenschrift mit Charakter, Vorschlag Fraunces oder Newsreader (beide SIL OFL)
  - Fließtext in der Systemschrift oder Inter
  - alles selbst gehostet über `@fontsource-variable/*`, ohne Verbindung zu Google Fonts (DSGVO)
- **Gestaltungselemente:**
  - eine Initiale
  - eine feine Papierkörnung
  - das Muster aus `/brand/pattern.svg`
  - Wörter mit gelber Markierung wie in der App
  - ein Handy-Rahmen aus CSS, ohne Abbildungen echter Herstellergeräte
- **Bewegung:** Animationen beim Scrollen (CSS scroll-driven animations) nur als Zugabe. Ohne Unterstützung bleibt
  alles sichtbar, `prefers-reduced-motion` schaltet sie ab.
- **Barrierefreiheit:**
  - Kontrast nach WCAG AA
  - alles per Tastatur bedienbar, auch die Demo
  - sichtbarer Fokus
  - Alt-Texte

## 6. Technik

- **QR-Code:**
  - Er entsteht beim Build als SVG, mit npm `uqr` oder `qrcode` (beide MIT).
  - Fehlerkorrektur H, das Emblem in der Mitte, Navy auf Creme.
  - Ein E2E-Test macht einen Screenshot des Codes und dekodiert ihn mit jsQR (Apache-2.0). Das Ergebnis muss genau
    `PUBLIC_APP_URL` sein.
- **Bilder:**
  - `scripts/screenshots` bekommt mehr Szenen: Bibliothek, Nachschlagen, Quiz, Dunkelmodus. Ausgabe nach
    `website/public/shots/`.
  - Das Vorschaubild zum Teilen (Open Graph, 1200×630) entsteht ebenfalls per Playwright.
- **Rechtliche Seiten:**
  - Impressum und Datenschutz baut die Website aus `server/pages.ts` mit, damit es nur einen Text gibt.
  - Der öffentliche Datenschutztext bekommt einen Absatz „Diese Website“, danach `PRIVACY_UPDATED` anpassen.
  - `/lizenzen` der Website nennt die Schriften (SIL OFL) und die QR-Bibliothek.
- **Suchmaschinen und Teilen:**
  - `meta description`, `canonical`, `sitemap.xml`, `robots.txt`
  - JSON-LD `SoftwareApplication`
  - Die Website ist indexierbar, anders als die private Ausgabe.
- **Sicherheit und Datenschutz:**
  - `_headers` mit strenger CSP ohne fremde Quellen, dazu `nosniff`, `Referrer-Policy` und
    `frame-ancestors 'none'`
  - keine Cookies und kein Tracking, darum auch kein Cookie-Banner

## 7. Reihenfolge (je ein Commit mit Doku)

1. **Entwurf:**
   - Gerüst, Startbereich und Demo in zwei Varianten
   - Screenshots mit 390 und 1440 px Breite, je hell und dunkel
   - Der Besitzer wählt eine Variante, bevor der Rest gebaut wird. Ansehen geht lokal mit `npm run dev:website`.
2. Die restlichen Abschnitte und die Texte.
3. QR-Code, Screenshots und das Vorschaubild zum Teilen.
4. Rechtliche Seiten, `_headers` und die Dateien für Suchmaschinen.
5. Das Deploy-Ziel `website` in `scripts/deploy.mjs`, mit Prüfungen.
6. **Tests:**
   - E2E: QR-Code dekodierbar, alle Links erreichbar, Handy- und Computer-Ansicht, keine Anfragen an fremde Server,
     bei 400 px kein Querscrollen
   - Unit-Tests für die Build-Teile
7. **Doku:** README, `docs/veroeffentlichen.md` (Adresse, drittes Cloudflare-Projekt), `docs/architektur.md`,
   `CLAUDE.md`, `docs/stand.md`, `.env.example`.

## 8. Was der Besitzer vorher erledigen muss

- **Für den Entwurf (Schritt 1) nichts:** Er läuft lokal ohne Domain.
- **Vor dem Hochladen:**
  - die Punkte aus `docs/veroeffentlichen.md`, Abschnitte 3 und 7: Domain, Cloudflare, Impressum, Google-Projekt
  - zusätzlich ein drittes Cloudflare-Projekt für die Website mit der Custom Domain `<domain>`
