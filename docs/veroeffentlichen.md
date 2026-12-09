# Blatt-Reader veröffentlichen

Diese Anleitung erklärt, wie der Blatt-Reader für alle zugänglich wird: Jemand scannt auf einer Website einen
QR-Code, landet in der App und kann sie installieren. Sie richtet sich an dich als Betreiber und setzt kein
Vorwissen zu Cloudflare oder Google voraus. Die technischen Details pro Modul stehen in `docs/architektur.md`,
Setup und Alltag in der `README.md`.

Platzhalter: `<privat>` und `<öffentlich>` sind die Namen deiner beiden Cloudflare-Projekte, `<domain>` ist die
eigene Domain der öffentlichen Ausgabe. Die echten Werte stehen nur lokal in `CLAUDE.local.md` und `.env`,
nie im Repo, denn das Repo ist öffentlich.

## 1. Das Prinzip: ein Code, zwei Ausgaben

Es gibt **einen** Code, **ein** Repo und **einen** Befehl zum Hochladen. Daraus entstehen zwei Ausgaben, die
als zwei getrennte Cloudflare-Projekte laufen:

| | private Ausgabe | öffentliche Ausgabe |
|---|---|---|
| Für wen | dich (und wem du das Passwort gibst) | alle |
| Adresse | `https://<privat>.pages.dev` | `https://<domain>` |
| Zugang | Passwort (`APP_PASSWORD`) | offen |
| DeepL | Key des Servers, auf Wunsch eigener Key | nur mit eigenem Key pro Gerät |
| Google Drive | ganze Ordner automatisch abgleichen | Bücher einzeln über Googles Auswahlfenster holen (noch nicht gebaut, bis dahin ohne Drive) |
| Einrichtungs-Assistent | nein | beim ersten Start |
| Suchmaschinen | ausgesperrt (`noindex`) | erlaubt |
| Build | `npm run build` → `dist/` | `npm run build:public` → `dist-public/` |

`npm run deploy` baut beide und lädt sie hoch. Jede Änderung landet also immer bei beiden. Von außen sieht man
nur die öffentliche Adresse, die private ist durch das Passwort geschützt und nirgends verlinkt. So wirkt
sie wie eine Testumgebung, die fast jedes Projekt hat: Wer vorsichtig sein will, lädt erst die private
Ausgabe hoch, probiert sie aus und schickt danach die öffentliche hinterher (siehe Abschnitt 5).

Im Code fragt alles, was sich zwischen den Ausgaben unterscheidet, die Schalter in `src/edition.ts` ab
(`features.driveMode`, `features.onboarding` …). Welche Ausgabe gebaut wird, bestimmt der Build-Modus:
`vite build --mode public` ergibt die öffentliche, alles andere die private.

## 2. Warum es so gebaut ist

### Warum nicht einfach das Passwort weglassen?

Dann wäre die App zwar für alle offen, aber drei Dinge würden schiefgehen:

1. **Dein DeepL-Key würde für alle übersetzen.** Das Kontingent wäre schnell weg, und die DeepL-Bedingungen
   erlauben den kostenlosen API-Plan nur für eigene Zwecke („solely for its internal purposes“, Abschnitt 8.1.1).
2. **Google Drive mit dem „Generalschlüssel“** (siehe nächster Abschnitt) bliebe auf 100 Nutzer begrenzt, mit
   Warnseite.
3. **Cloudflares Gratis-Kontingent:** Mit Passwort prüft eine kleine Funktion (`functions/_middleware.ts`)
   *jede* Anfrage, auch jedes Teilstück des Wörterbuchs. Der Gratis-Tarif erlaubt 100.000 solcher
   Funktionsaufrufe pro Tag. Für dich allein reicht das locker, für viele Nutzer nicht. Die öffentliche Ausgabe
   hat darum kein Passwort und eine Datei `_routes.json`, die Cloudflare sagt: Nur `/api/*` (DeepL) braucht die
   Funktion. Alles andere sind einfache Dateien, und die liefert Cloudflare kostenlos und unbegrenzt aus.

### Google Drive: kleiner Schlüssel und Generalschlüssel

Auf **dein** Drive greift niemand zu, in keiner Ausgabe. Jede Person verbindet nur **ihr eigenes** Drive, und
das läuft direkt zwischen ihrem Browser und Google. Kein Server der App sieht dabei etwas.

Damit eine App nach Drive fragen darf, meldet man sie bei Google an (Google-Cloud-Projekt mit „Client-ID“). Stell
dir das als **Firmenausweis** der App vor. Beim Verbinden zeigt Google ein Fenster: „Blatt-Reader möchte auf
Folgendes zugreifen: …“. Was dort steht, heißt **Berechtigung** (Fachwort *Scope*). Stell sie dir als
**Schlüssel** vor:

- **Kleiner Schlüssel** (`drive.file`): „Nur Dateien, die du der App selbst gibst, und solche, die sie selbst
  angelegt hat.“ Das ist, als würdest du dem Bibliothekar einzelne Bücher über den Tresen reichen.
- **Generalschlüssel** (`drive.readonly`): „Alle deine Drive-Dateien ansehen.“ Das ist, als gäbst du ihm den
  Wohnungsschlüssel. Er *könnte* in jedes Zimmer schauen.

Der automatische **Ordnerabgleich** der privaten Ausgabe braucht den Generalschlüssel: Die App muss selbst in
deinen Ordner schauen, um neue Bücher zu entdecken, und einen Schlüssel „nur dieser eine Ordner“ bietet Google
nicht an.

Beim Generalschlüssel ist Google streng, weil eine böse App damit die Dateien vieler Menschen ausspähen könnte:

- **Ohne Google-Prüfung** zeigt Google jeder Person eine Warnseite („Google hat diese App nicht überprüft“, weiter
  nur über „Erweitert → Weiter zu … (unsicher)“). Außerdem zählt Google, wie viele *verschiedene Menschen* dieser
  App den Generalschlüssel zu *ihrem eigenen* Drive gegeben haben. **Bei 100 ist Schluss**, für die ganze
  Lebensdauer des Google-Projekts. Die 101. Person bekommt statt des Zustimmungsfensters eine Fehlermeldung.
  Für dich privat ist das egal, öffentlich wäre nach 100 Nutzern Schluss.
- **Die Prüfung selbst** ist ein Antrag: Startseite und Datenschutzerklärung auf einer bestätigten Domain, eine
  Begründung, warum der kleine Schlüssel nicht reicht, und ein Demo-Video. Google-Mitarbeiter prüfen das über
  mehrere Wochen, jedes Jahr erneut. Der wahrscheinliche Ausgang: „Das geht auch mit dem kleinen Schlüssel und
  unserem Auswahlfenster.“

Darum bekommt die **öffentliche Ausgabe den kleinen Schlüssel** (Stand 12/2026 noch nicht gebaut: Dafür braucht
es das eigene Google-Projekt aus Abschnitt 3.6 und einen Test am Handy). Man tippt auf „Bücher aus Drive holen“,
Googles Auswahlfenster zeigt das eigene Drive, man tippt Bücher an, und die App lädt sie herunter und speichert sie auf dem
Gerät, wie bisher. Neue Bücher in einem Ordner tauchen nicht von selbst auf, man holt sie mit drei Tipps. Der
Abgleich von Vokabeln und Lernstand zwischen Geräten funktioniert weiter, weil die App diese Datei selbst anlegt.
Mit dem kleinen Schlüssel gibt es **keine Warnseite und keine 100er-Grenze**.

Die öffentliche Ausgabe hat dafür ein **eigenes Google-Cloud-Projekt**. Das private Projekt bleibt, wie es ist,
und seine 100er-Grenze betrifft nur dich.

### DeepL und Gemini: jede Person mit eigenem Key

- **DeepL** blockiert Aufrufe direkt aus dem Browser, darum läuft jede Übersetzung über die kleine Funktion
  `/api/translate`. In der öffentlichen Ausgabe nimmt sie nie einen Key des Servers (`DEEPL_REQUIRE_OWN_KEY=1`),
  sondern reicht den Key weiter, den die Person in der App eingetragen hat, ohne ihn zu speichern. Ohne Key gibt
  es das Offline-Wörterbuch: Das Popup zeigt dann „DeepL-Key eintragen“ statt „+ DeepL“ und schickt gar nichts an
  den Server. Außerdem nimmt `/api/translate` nur Anfragen von Seiten der App selbst an, damit keine fremde Website
  ihre Besucher darüber übersetzen lässt. Gut zu wissen für die Texte in der App: Laut DeepL-Bedingungen darf DeepL beim
  kostenlosen Plan die übersetzten Texte speichern (3.3.2), und bei der Anmeldung fragt DeepL nach bisherigem
  Stand nach Zahlungsdaten (siehe Tabelle unten).
- **Gemini** (optional, zum Anreichern in einem Schritt) ruft der Browser direkt bei Google auf, mit dem eigenen
  Key der Person. Restrisiko: Googles Gemini-Bedingungen sagen „You may use only Paid Services when making API
  Clients available to users in the European Economic Area“. Mit eigenem Key ist jede Person aber selbst
  API-Kundin von Google und hat dessen Bedingungen selbst akzeptiert. Das ist vertretbar, bleibt aber eine
  Grauzone. Bei Beschwerden von Google: Gemini in der öffentlichen Ausgabe ausblenden.

### Die Keys: was in der App steht und worauf es beruht

Die Anleitungen zum eigenen Key stehen in der App (`src/onboarding/KeyHelp.tsx`): in den Einstellungen unter
„Übersetzung“ und „Live-KI“ und im Einrichtungs-Assistenten der öffentlichen Ausgabe. Geprüft am 08.12.2026:

| Angabe in der App | Quelle |
|---|---|
| Key steht unter `deepl.com/your-account/keys` | DeepL-Quickstart (developers.deepl.com, „Find your API key here“) |
| Kostenlose DeepL-Keys enden auf „:fx“ und gehen an `api-free.deepl.com` | DeepL-Quickstart (Endpunkt), eigener Test mit einem Free-Key (21.11.2026) |
| DeepL darf Texte beim kostenlosen Plan speichern | DeepL-Bedingungen 3.3.2 („API Developer reserves the right to perpetually store any Content“) |
| Zahlungsdaten „falls DeepL fragt“, „im kostenlosen Plan wird nichts abgebucht“ | Recherche vom 11/2026; auf den Produktseiten vom 08.12.2026 nicht eindeutig bestätigt, darum vorsichtig formuliert. Beim ersten echten Anmelden nachsehen und den Text in `KeyHelp.tsx` anpassen |
| Kontingent „bisher 500.000 Zeichen im Monat“ | ältere Leistungsbeschreibung; die aktuelle Produktseite nennt keine klare Zahl, darum „die aktuelle Zahl steht bei DeepL“ |
| Gemini-Key unter `aistudio.google.com/apikey`, Knopf „Create API key“, Google legt beim ersten Mal selbst ein Projekt an | Google AI Studio, Seite „API keys“ |
| EWR/Schweiz/UK: auch im kostenlosen Kontingent keine Nutzung der Eingaben zur Produktverbesserung | Gemini API Additional Terms, gültig ab 23.03.2026 |

Ändert ein Anbieter etwas, nur `KeyHelp.tsx` und diese Tabelle anpassen.

## 3. Einmal einrichten

### 3.1 Domain

1. Einen Namen wählen und vorher prüfen, ob es eine gleichnamige Marke gibt (TMview, EUIPO).
2. Die Domain bei einem beliebigen Anbieter registrieren (ca. 10–15 € im Jahr) oder direkt bei Cloudflare
   (Dashboard → **Domain-Registrierung**). Das sind die einzigen laufenden Kosten.
3. Liegt sie bei einem anderen Anbieter: Im Cloudflare-Dashboard **Website hinzufügen** (Free-Plan) und die zwei
   Nameserver, die Cloudflare nennt, beim Anbieter eintragen. Nach einigen Minuten bis Stunden ist die Domain
   „aktiv“.

Die Domain sollte feststehen, **bevor** du den QR-Code verteilst: Bücher und Vokabeln liegen im Browser und
hängen an der Adresse. Ein späterer Wechsel zwingt alle Nutzer, eine Sicherung zu exportieren und unter der neuen
Adresse wieder einzuspielen.

### 3.2 Cloudflare-Projekt für die öffentliche Ausgabe

Einmal im Terminal (im Projektordner):

```bash
npx wrangler login                                                     # falls noch nicht angemeldet
npx wrangler pages project create <öffentlich> --production-branch main
npx wrangler pages secret put DEEPL_REQUIRE_OWN_KEY --project-name <öffentlich>   # Wert: 1
```

**Kein** `APP_PASSWORD`, **kein** `DEEPL_API_KEY`, **kein** KV-Namespace für dieses Projekt.

Dann in `.env` (lokal, nicht im Repo) die Namen beider Projekte eintragen, damit `npm run deploy` weiß, wohin:

```
CF_PAGES_PROJECT_PRIVATE=<privat>
CF_PAGES_PROJECT_PUBLIC=<öffentlich>
```

### 3.3 Impressum und Datenschutz: deine Angaben

Eine öffentliche Website braucht ein Impressum (Österreich: Offenlegung nach § 25 Mediengesetz, Deutschland je
nach Angebot § 5 DDG bzw. § 18 MStV), und die Datenschutzerklärung muss den Verantwortlichen nennen. Name und
Anschrift stehen dann öffentlich auf der Website. Darum kommen sie **nie ins Repo**, sondern in die lokale,
gitignorierte Datei `.env.public`:

```
IMPRESSUM_NAME=Vorname Nachname
IMPRESSUM_ADDRESS=Straße 1 | 1234 Ort | Österreich
IMPRESSUM_EMAIL=kontakt@<domain>
# optional, weitere Zeilen im Impressum (getrennt mit |), z. B. die grundlegende Richtung
IMPRESSUM_EXTRA=
# optional: Link zum Quellcode; ohne diese Zeile nimmt der Build `git remote get-url origin`
SOURCE_URL=
```

Für die E-Mail lohnt sich eine eigene Adresse oder ein Alias (z. B. bei der Domain), damit die private Adresse
nicht auf der Seite steht.

Beim Build schreibt das Vite-Plugin `legal-pages` daraus drei statische Seiten: `/impressum`, `/datenschutz` und
`/lizenzen` (Texte in `server/pages.ts`). Ansehen vor dem Hochladen:

```bash
npm run build:public && npm run preview:public    # dann http://localhost:4173/impressum
```

Fehlen Name, Anschrift oder E-Mail, steht auf beiden Seiten ein roter Hinweis, und **`npm run deploy` lädt die
öffentliche Ausgabe nicht hoch**.

Die Texte beschreiben sorgfältig, was die App tut, sind aber keine Rechtsberatung. Einmal selbst lesen und prüfen:

- Passt der Text zu deinem Land und deiner Rolle? Kommt eine Funktion mit neuem Datenfluss dazu (siehe
  `CLAUDE.md`, „Neue externe Quellen“), muss `publicPrivacy()` in `server/pages.ts` mitwachsen, und
  `PRIVACY_UPDATED` bekommt das neue Datum.
- Die Seite `/lizenzen` entsteht von selbst: die App (MIT), das Wörterbuch Ding (GPL, mit Volltext unter
  `/licenses/GPL-2.0.txt`, Hinweis auf die Umwandlung und Link zum Umwandlungsskript im Quellcode), foliate-js samt
  PDF.js, zip.js und fflate, und alle npm-Pakete, die wirklich im Bundle stecken (Volltexte in
  `/third-party-licenses.txt`). Die GPL verlangt, dass der Quellcode erreichbar ist: Das Repo muss unter dem Link
  öffentlich bleiben.

### 3.4 Erster Upload und eigene Domain

1. `npm run deploy:public` baut die öffentliche Ausgabe und lädt sie hoch (nur von `main`, siehe Abschnitt 5).
   Danach läuft sie unter `https://<öffentlich>.pages.dev`.
2. Im Cloudflare-Dashboard: **Workers & Pages → `<öffentlich>` → Benutzerdefinierte Domains → Domain
   einrichten**, `<domain>` eintragen. Liegt die Domain im selben Cloudflare-Konto, legt Cloudflare den
   DNS-Eintrag selbst an. Nach ein paar Minuten ist `https://<domain>` erreichbar, inklusive Zertifikat.
3. Optional `www.<domain>` ebenso hinzufügen oder per Weiterleitungsregel auf `<domain>` umleiten.

### 3.5 Schutz vor Missbrauch und Limits

- **Tageslimit:** Wenn das Projekt unter **Einstellungen** eine Wahl für das Verhalten bei überschrittenem
  Tageslimit der Functions anbietet („Fail open“ / „Fail closed“), **Fail open** wählen. Dann liefert Cloudflare
  die App weiter aus, und nur DeepL ist bis Mitternacht (UTC) aus.
- **Anfragen begrenzen** (geht nur mit eigener Domain, nicht auf `pages.dev`): Domain → **Sicherheit → WAF →
  Regeln zur Ratenbegrenzung → Regel erstellen**. Wenn URI-Pfad gleich `/api/translate`, pro IP, z. B. mehr als
  20 Anfragen in 10 Sekunden → blockieren. Der Free-Plan erlaubt eine solche Regel.

### 3.6 Google-Projekt für die öffentliche Ausgabe (vor Drive)

Nur nötig, damit die öffentliche Ausgabe Google Drive anbieten kann (kommt mit Schritt 7 des Plans, siehe
`docs/stand.md`). Das private Projekt bleibt unverändert. Menünamen der Google Cloud Console Stand 12/2026, sie
ändern sich gelegentlich.

1. **Projekt anlegen:** [console.cloud.google.com](https://console.cloud.google.com) → oben die Projektauswahl →
   **Neues Projekt**, Name z. B. „Blatt-Reader öffentlich“. Kein Abrechnungskonto nötig.
2. **APIs einschalten:** **APIs und Dienste → Bibliothek**: „Google Drive API“ und „Google Picker API“ jeweils
   öffnen und **Aktivieren**.
3. **Zustimmungsfenster** (**Google Auth Platform**, früher „OAuth-Zustimmungsbildschirm“):
   - **Branding:** App-Name „Blatt-Reader“, Support-E-Mail (die Adresse aus dem Impressum), Startseite
     `https://<domain>/`, Datenschutzerklärung `https://<domain>/datenschutz`, autorisierte Domain `<domain>`.
     Ein Logo ist optional; mit Logo prüft Google die Marke, das dauert ein paar Tage.
   - **Zielgruppe:** Extern.
   - **Datenzugriff:** nur den Scope `…/auth/drive.file` hinzufügen. **Nicht** `drive.readonly`: Das wäre der
     Generalschlüssel mit Warnseite und 100er-Grenze (Abschnitt 2).
4. **Client:** **Clients → Client erstellen**, Typ **Webanwendung**. Autorisierte JavaScript-Quellen:
   `https://<domain>` und `http://localhost:5173` (`npm run dev -- --mode public` zum Ausprobieren; die E2E-Tests
   brauchen keine, sie ersetzen Google durch eine Attrappe). Die Client-ID kommt in `.env.public`:
   `VITE_PUBLIC_GOOGLE_CLIENT_ID=…apps.googleusercontent.com`.
5. **Schlüssel für das Auswahlfenster:** **APIs und Dienste → Anmeldedaten → Anmeldedaten erstellen →
   API-Schlüssel**. Danach einschränken: Websites `https://<domain>/*` und `http://localhost:5173/*`, APIs nur
   „Google Picker API“. Dazu braucht das Auswahlfenster die **Projektnummer** (Startseite des Projekts bzw.
   **IAM und Verwaltung → Einstellungen**). Beides kommt ebenfalls in `.env.public`; die Variablennamen legt
   Schritt 7 fest und trägt sie in `.env.example` ein. Der API-Schlüssel ist kein Geheimnis (er steht im
   JavaScript), die Einschränkungen schützen ihn.
6. **Domain bestätigen:** [Google Search Console](https://search.google.com/search-console) → Property vom Typ
   **Domain** → `<domain>` → den angezeigten TXT-Eintrag bei Cloudflare unter **DNS** anlegen → **Bestätigen**.
   Google verlangt das, sobald es Name und Startseite im Zustimmungsfenster prüft.
7. **Veröffentlichen:** **Zielgruppe → App veröffentlichen** („In Produktion“). Mit `drive.file` als einzigem Scope
   braucht es keine Sicherheitsprüfung; ohne Veröffentlichung dürften nur eingetragene Testnutzer Drive verbinden.

### 3.7 QR-Code

Der QR-Code enthält nur die Adresse. Lokal erzeugen, ohne fremde Website:

```bash
sudo apt install qrencode
qrencode -t SVG -o blatt-reader-qr.svg 'https://<domain>/'
```

Auf die Website gehören neben den Code die Adresse als Text (für alle, die nicht scannen können) und zwei Sätze,
zum Beispiel: „Mit der Handykamera scannen und die Seite im Browser öffnen. Die App führt durch die Einrichtung
und bietet zum Schluss ‚App installieren‘ an; sonst im Browsermenü ⋮ → ‚App installieren‘.“ Einen Dialog direkt
nach dem Scannen gibt es nicht (Abschnitt 4). Vor dem Verteilen einmal mit der Kamera-App und mit Google Lens
testen: Manche Scanner öffnen Links in einer eigenen Ansicht ohne Installation, dort hilft „Im Browser öffnen“.

Eine eigene Website, die den QR-Code beim Build selbst erzeugt, ist geplant: `docs/website.md`. Dort wird
empfohlen, die App unter `app.<domain>` zu betreiben und die Website unter `<domain>`. Wird das so entschieden,
ändern sich in diesem Dokument die App-Adresse und die Google-Quellen.

## 4. Was die öffentliche Ausgabe ausmacht

| Datei im Build | Inhalt | erzeugt von |
|---|---|---|
| `_routes.json` | Functions nur für `/api/*` | `server/pagesConfig.ts` (`routesJson`) |
| `_headers` | Sicherheits-Kopfzeilen für alle Dateien (`nosniff`, `frame-ancestors 'self'` …), eine strenge CSP für die rechtlichen Seiten | `server/pagesConfig.ts` (`headersFile`) |
| `datenschutz.html`, `impressum.html`, `lizenzen.html` | rechtliche Seiten, erreichbar als `/datenschutz` usw. | `server/pages.ts` |
| `third-party-licenses.txt` | Lizenztexte aller npm-Pakete im Bundle | `server/licenses.ts` |

Die ersten beiden schreibt das Vite-Plugin `pages-files`, die übrigen `legal-pages` (beide in `vite.config.ts`).
Die private Ausgabe bekommt kein `_routes.json` (ihr Passwortschutz muss jede Anfrage sehen), `_headers` mit
zusätzlich `X-Robots-Tag: noindex` und kein Impressum; ihre Datenschutzseite ist der bisherige Text. Die
Volltexte der Lizenzen liegen in `public/licenses/` (GPL-2.0, Apache-2.0, zip.js, fflate) bzw. bei foliate-js.

Beim ersten Start auf einem Gerät zeigt die öffentliche Ausgabe den **Einrichtungs-Assistenten**: Willkommen,
DeepL-Key, Gemini-Key, App installieren, Fertig. Jeder Schritt lässt sich mit „Später“ übergehen, der ganze
Assistent mit „Überspringen“; in den Einstellungen startet ihn „Einrichtung erneut starten“. Die Installation
kommt absichtlich zuletzt: Chrome bietet sie erst an, wenn man auf der Seite getippt und etwas Zeit verbracht hat.
Ein QR-Code kann deshalb nie sofort den Installationsdialog öffnen; nach den Key-Schritten ist der Knopf meist da,
sonst erklärt die App den Weg über das Browsermenü.

Die Google-Client-ID der öffentlichen Ausgabe heißt in `.env`/`.env.public` `VITE_PUBLIC_GOOGLE_CLIENT_ID`.
`vite.config.ts` setzt sie im öffentlichen Build an die Stelle von `VITE_GOOGLE_CLIENT_ID`, so landet die
private Client-ID nie im öffentlichen Build. Bis das Auswahlfenster gebaut ist, bleibt Drive in der
öffentlichen Ausgabe ausgeblendet.

## 5. Hochladen im Alltag

```bash
npm run deploy             # beide, erst die private, dann die öffentliche
npm run deploy:private     # nur deine
npm run deploy:public      # nur die öffentliche
npm run deploy -- --dry-run   # nur bauen und prüfen, nichts hochladen
```

Das Skript (`scripts/deploy.mjs`) baut jedes Mal frisch und prüft vorher und nachher:

- **nur von `main`**: Von einem anderen Branch bricht es ab (`-- --allow-branch` erzwingt es).
- **nichts Uncommittetes**: Sonst bricht es ab (`-- --allow-dirty` erzwingt es).
- **Wörterbuch vorhanden** (`public/dict/en-de/index.json`, sonst erst `npm run build:dict`).
- **keine Test-Client-ID im Build**: Umgebungsvariablen `VITE_*` aus dem Terminal wirft es weg, der Build liest
  nur die `.env`-Dateien. Steht danach trotzdem `e2e-client.apps.googleusercontent.com` in einer Datei, lädt es
  nichts hoch.
- **rechtliche Seiten vollständig**: `datenschutz.html` und `lizenzen.html` müssen im Build liegen, und keine Seite
  darf die Markierung für fehlende Impressum-Angaben tragen (Abschnitt 3.3).
- Fehlt der Projektname eines Ziels in `.env`, überspringt es dieses Ziel mit einem Hinweis.

Hochgeladen wird mit `wrangler pages deploy <ordner> --project-name <name> --branch main`, dazu Commit-Hash und
-Nachricht, damit das Cloudflare-Dashboard zeigt, welcher Stand live ist.

## 6. Wenn etwas nicht klappt

| Meldung | Ursache | Lösung |
|---|---|---|
| „Deploy nur von main (aktuell: …)“ | Du bist auf einem anderen Branch | `git switch main`, oder absichtlich: `npm run deploy -- --allow-branch` |
| „Es gibt nicht committete Änderungen“ | Arbeitsstand weicht vom Commit ab | Committen, oder absichtlich: `-- --allow-dirty` |
| „Das Wörterbuch fehlt“ | `public/dict/` wurde nie erzeugt | `npm run build:dict` |
| „… enthält die E2E-Test-Client-ID“ | Eine `.env`-Datei enthält die Test-ID | Die Zeile in `.env`/`.env.public` korrigieren |
| „übersprungen: CF_PAGES_PROJECT_… fehlt in .env“ | Projektname nicht eingetragen | Abschnitt 3.2 |
| „…: Impressum-Angaben fehlen“ | `IMPRESSUM_*` nicht in `.env.public` | Abschnitt 3.3 |
| `/impressum` zeigt die App statt der Seite | Alter Service Worker ohne die neuen Ausnahmen | Seite einmal neu laden; der neue Worker kennt `/impressum` |
| Wrangler: „Project not found“ | Projekt fehlt oder Tippfehler | `npx wrangler pages project list`, Namen in `.env` prüfen |
| Öffentliche Seite verlangt ein Passwort | Im öffentlichen Projekt ist `APP_PASSWORD` gesetzt | Secret im Dashboard löschen, neu deployen |
| Popup zeigt „DeepL-Key eintragen“ statt „+ DeepL“ | So gewollt: öffentlich kein Server-Key | In der App einen eigenen Key eintragen (Einstellungen → Übersetzung) |
| `/api/translate` antwortet 403 „Nur aus der App selbst erlaubt“ | Anfrage von einer fremden Seite (Kopfzeile `Origin`) | So gewollt; aus der App selbst kommt das nicht vor |

## 7. Vor dem Start und im Betrieb

**Vor dem Verteilen des QR-Codes:**

- Die Android-Checkliste in `docs/stand.md` auf der öffentlichen Adresse durchgehen, dazu: QR mit Kamera-App und
  Google Lens scannen → Assistent → installieren; Samsung Internet und Firefox (Android), falls vorhanden; Chrome
  oder Edge am Computer installieren.
- Mit einem frischen Browserprofil den Assistenten einmal ganz durchgehen und dabei **echte** Keys holen, genau so,
  wie die Anleitung in der App es beschreibt. Stimmen Links und Menünamen? Sonst `KeyHelp.tsx` anpassen.
- Ohne Keys (nur Wörterbuch) und mit eigenem DeepL-Key übersetzen.
- Chrome-DevTools → **Application → Manifest**: keine Fehler bei der Installierbarkeit.
- `/datenschutz`, `/impressum` und `/lizenzen` lesen.
- Nach einem Tag im Cloudflare-Dashboard die Function-Aufrufe ansehen: Es sollten nur noch `/api/translate` sein.

**Im Betrieb:**

- Änderungen wie gewohnt committen, dann `npm run deploy` (oder erst `deploy:private`, ausprobieren, dann
  `deploy:public`). Schemaänderungen nur mit neuer `version(n)` (siehe `CLAUDE.md`).
- Fehlerberichte über GitHub-Issues oder die Impressum-Adresse.
- Einmal im Jahr: Domain verlängern, Hinweise in der Google Cloud Console lesen, die Bedingungen von DeepL und
  Gemini auf Änderungen prüfen (Tabelle in Abschnitt 2), Datenschutztext und `PRIVACY_UPDATED` anpassen, falls
  nötig.
- Nicht empfohlen: die App zusätzlich in den Play Store bringen (25 $ Gebühr, Identitätsprüfung, für neue private
  Konten ein geschlossener Test mit 12 Testern über 14 Tage).
- Kommt je Geld ins Spiel (Spenden mit Gegenleistung, Werbung, Bezahlfunktionen), Impressumspflichten und
  Barrierefreiheitsgesetz neu prüfen.
