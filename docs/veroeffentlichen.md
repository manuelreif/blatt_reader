# Blatt-Reader veröffentlichen

Diese Anleitung erklärt, wie der Blatt-Reader für alle zugänglich wird: Jemand scannt auf einer Website einen
QR-Code, landet in der App und kann sie installieren. Sie richtet sich an dich als Betreiber und setzt kein
Vorwissen zu Cloudflare oder Google voraus. Die technischen Details pro Modul stehen in `docs/architektur.md`,
Setup und Alltag in der `README.md`.

Platzhalter: `<privat>`, `<öffentlich>` und `<website>` sind die Namen deiner drei Cloudflare-Projekte, `<domain>`
ist die eigene Domain. Die Website liegt unter `https://<domain>/`, die öffentliche App unter
`https://app.<domain>/`. Die echten Werte stehen nur lokal in `CLAUDE.local.md`, `.env` und `.env.public`, nie
im Repo, denn das Repo ist öffentlich.

## 1. Das Prinzip: ein Code, zwei Ausgaben

Es gibt **einen** Code, **ein** Repo und **einen** Befehl zum Hochladen. Daraus entstehen zwei Ausgaben, die
als zwei getrennte Cloudflare-Projekte laufen:

| | private Ausgabe | öffentliche Ausgabe |
|---|---|---|
| Für wen | dich (und wem du das Passwort gibst) | alle |
| Adresse | `https://<privat>.pages.dev` | `https://app.<domain>` |
| Zugang | Passwort (`APP_PASSWORD`) | offen |
| DeepL | Key des Servers, auf Wunsch eigener Key | nur mit eigenem Key pro Gerät |
| Google Drive | ganze Ordner automatisch abgleichen, Vokabeln zwischen Geräten | Bücher einzeln über Googles Auswahlfenster holen; auf Wunsch Vokabeln und diese Bücher zwischen Geräten abgleichen |
| Einrichtungs-Assistent | nein | beim ersten Start |
| Suchmaschinen | ausgesperrt (`noindex`) | erlaubt |
| Build | `npm run build` → `dist/` | `npm run build:public` → `dist-public/` |

`npm run deploy` baut beide und lädt sie hoch, dazu die Website (unten). Jede Änderung landet also immer bei
beiden. Von außen sieht man nur die öffentliche Adresse, die private ist durch das Passwort geschützt und
nirgends verlinkt. So wirkt
sie wie eine Testumgebung, die fast jedes Projekt hat: Wer vorsichtig sein will, lädt erst die private
Ausgabe hoch, probiert sie aus und schickt danach die öffentliche hinterher (siehe Abschnitt 5).

**Dazu kommt die Website** unter `https://<domain>/` (`website/`, Quarto, Aufbau und Pflege in `docs/website.md`):
eine einzelne Seite, die die App vorstellt, am Computer einen QR-Code zur öffentlichen App zeigt und am Handy den
Knopf „App öffnen“. Sie ist kein Teil der App, sondern ein drittes Cloudflare-Projekt aus reinen Dateien, ohne
Funktionen und ohne Daten der Nutzer. Die App liegt absichtlich unter `app.<domain>` und nicht unter `<domain>`:
So kann sich die Website ändern, ohne dass der Service Worker der App sie für einen Teil der App hält, und die
Daten der App hängen an einer Adresse, die sich nie mehr ändert.

| | Website | öffentliche App | private App |
|---|---|---|---|
| Adresse | `https://<domain>/` | `https://app.<domain>/` | `https://<privat>.pages.dev` |
| Cloudflare-Projekt | `<website>` | `<öffentlich>` | `<privat>` |
| Build | `npm run build:website` → `dist-website/` | `npm run build:public` → `dist-public/` | `npm run build` → `dist/` |
| Hochladen allein | `npm run deploy:website` | `npm run deploy:public` | `npm run deploy:private` |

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

Darum bekommt die **öffentliche Ausgabe den kleinen Schlüssel** (gebaut am 12.12.2026, mit dem eigenen
Google-Projekt aus Abschnitt 3.6). Man tippt in der Bibliothek auf **„Aus Google Drive“**, meldet sich beim ersten
Mal bei Google an, Googles Auswahlfenster zeigt das eigene Drive, man tippt ein oder mehrere Bücher an, und die App
lädt sie herunter und speichert sie auf dem Gerät, wie ein Buch vom Gerät. Neue Bücher in einem Ordner tauchen
nicht von selbst auf, man holt sie mit ein paar Tipps. Mit dem kleinen Schlüssel gibt es **keine Warnseite und
keine 100er-Grenze**. Vokabeln und Lernstand gleicht die öffentliche Ausgabe auf Wunsch auch mit dem kleinen
Schlüssel zwischen Geräten ab (Einstellungen → Google Drive → „Mit Google verbinden“, seit 14.12.2026). Die App
legt dafür selbst einen Ordner „Blatt-Reader“ mit einer Datei an, und die darf sie sehen. Bücher, die man auf
einem Gerät im Auswahlfenster gewählt hat, kommen dabei auch auf die anderen: Die Freigabe einer gewählten Datei
gilt für die App, nicht nur für das eine Gerät. Am Google-Projekt ändert sich dafür nichts. Wer beide Ausgaben mit
demselben Google-Konto nutzt, hat danach zwei Ordner „Blatt-Reader“ in „Meine Ablage“, je einen pro Ausgabe. Sie
stören sich nicht.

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
  Grauzone. Bei Beschwerden von Google: Gemini in der öffentlichen Ausgabe ausblenden. Gemini übersetzt
  auch im Satz: auf Knopfdruck neben DeepL, als bevorzugter Übersetzer, ohne DeepL-Key oder bei leerem DeepL-Kontingent.
- **Google Cloud Translation** kommt nicht dazu (geprüft 13.12.2026): Es braucht ein Abrechnungskonto, über 500.000
  Zeichen im Monat kostet es Geld, und es kennt keinen Satzkontext (Begründung in `docs/architektur.md`).

### Die Keys: was in der App steht und worauf es beruht

Die Anleitungen zum eigenen Key stehen in der App (`src/onboarding/KeyHelp.tsx`): in den Einstellungen unter
„Übersetzung“ und „Live-KI“ und im Einrichtungs-Assistenten der öffentlichen Ausgabe. Geprüft am 08.12.2026:

| Angabe in der App | Quelle |
|---|---|
| Key steht unter `deepl.com/your-account/keys` | DeepL-Quickstart (developers.deepl.com, „Find your API key here“) |
| Kostenlose DeepL-Keys enden auf „:fx“ und gehen an `api-free.deepl.com` | DeepL-Quickstart (Endpunkt), eigener Test mit einem Free-Key (21.11.2026) |
| DeepL darf Texte beim kostenlosen Plan speichern | DeepL-Bedingungen 3.3.2 („API Developer reserves the right to perpetually store any Content“) |
| Zahlungsdaten „falls DeepL fragt“, „im kostenlosen Plan wird nichts abgebucht“ | Recherche vom 11/2026; auf den Produktseiten vom 08.12.2026 nicht eindeutig bestätigt, darum vorsichtig formuliert. Beim ersten echten Anmelden nachsehen und den Text in `KeyHelp.tsx` anpassen |
| Kontingent „neue Konten zuletzt einmalig 1 Million Zeichen, ältere 500.000 im Monat“ | DeepL-Hilfeartikel „DeepL API plans“ laut Websuche (14.12.2026): neuer kostenloser Developer-Plan mit einmalig 1.000.000 Zeichen, die sich nicht erneuern; API Free (500.000 im Monat) nicht mehr buchbar. Hilfeartikel selbst nicht abrufbar (403), ob alte Free-Keys ihr Monatskontingent behalten, ist unbestätigt, darum „zuletzt“ und „die aktuelle Zahl steht bei DeepL“ |
| Gemini-Key unter `aistudio.google.com/apikey`, Knopf „Create API key“, Google legt beim ersten Mal selbst ein Projekt an | Google AI Studio, Seite „API keys“ |
| EWR/Schweiz/UK: auch im kostenlosen Kontingent keine Nutzung der Eingaben zur Produktverbesserung | Gemini API Additional Terms, gültig ab 23.03.2026 |

Ändert ein Anbieter etwas, nur `KeyHelp.tsx` und diese Tabelle anpassen.

## 3. Einmal einrichten

### 3.1 Domain

1. Einen Namen wählen und vorher prüfen, ob es eine gleichnamige Marke gibt (TMview, EUIPO).
2. Die Domain bei einem beliebigen Anbieter registrieren (ca. 10–15 € im Jahr) oder direkt bei Cloudflare
   (Dashboard → **Domain-Registrierung**). Das sind die einzigen laufenden Kosten.
3. Liegt sie bei einem anderen Anbieter: Im Cloudflare-Dashboard **Domain hinzufügen** (Free-Plan) und die zwei
   Nameserver, die Cloudflare nennt, beim Anbieter eintragen. Nach einigen Minuten bis Stunden ist die Domain
   „aktiv“. Dabei beachten (so ist es bei der echten Domain gelaufen):
   - Cloudflare übernimmt beim Hinzufügen die bisherigen DNS-Einträge. **Die Mail-Einträge** (MX, SPF, die
     CNAMEs für imap/smtp …) des Anbieters **bleiben stehen**, sonst kommt keine Mail an die Impressum-Adresse
     mehr an. Die Platzhalter-Einträge des Anbieters für die Domain selbst (A/AAAA auf `<domain>` und `www`)
     ersetzen später die eigenen Domains der Pages-Projekte (Abschnitt 3.4).
   - **DNSSEC:** Ist es beim Anbieter eingeschaltet, dort zuerst ausschalten, dann die Nameserver wechseln. Wenn
     Cloudflare die Domain als aktiv zeigt, in Cloudflare unter **DNS → Einstellungen** DNSSEC einschalten und den
     angezeigten DS-Eintrag beim Anbieter eintragen. Andersherum wäre die Domain zwischendurch nicht erreichbar.

Die Domain sollte feststehen, **bevor** du den QR-Code verteilst: Bücher und Vokabeln liegen im Browser und
hängen an der Adresse. Ein späterer Wechsel zwingt alle Nutzer, eine Sicherung zu exportieren und unter der neuen
Adresse wieder einzuspielen.

### 3.2 Cloudflare-Projekte für die öffentliche App und die Website

Einmal im Terminal (im Projektordner):

```bash
npx wrangler login                                                     # falls noch nicht angemeldet
npx wrangler pages project create <öffentlich> --production-branch main
npx wrangler pages secret put DEEPL_REQUIRE_OWN_KEY --project-name <öffentlich>   # Wert: 1
npx wrangler pages project create <website> --production-branch main
```

**Kein** `APP_PASSWORD`, **kein** `DEEPL_API_KEY`, **kein** KV-Namespace für diese beiden Projekte. Die Website
braucht gar keine Secrets: Sie besteht nur aus Dateien.

Dann in `.env` (lokal, nicht im Repo) die Namen der drei Projekte eintragen, damit `npm run deploy` weiß, wohin:

```
CF_PAGES_PROJECT_PRIVATE=<privat>
CF_PAGES_PROJECT_PUBLIC=<öffentlich>
CF_PAGES_PROJECT_WEBSITE=<website>
```

Und in `.env.public` die beiden Adressen, aus denen die Website QR-Code, Links, Vorschaubild und Sitemap baut:

```
PUBLIC_APP_URL=https://app.<domain>/
PUBLIC_SITE_URL=https://<domain>/
```

### 3.3 Impressum und Datenschutz: deine Angaben

Eine öffentliche Website braucht ein Impressum (Österreich: Offenlegung nach § 25 Mediengesetz, Deutschland je
nach Angebot § 5 DDG bzw. § 18 MStV), und die Datenschutzerklärung muss den Verantwortlichen nennen. Name und
Anschrift stehen dann öffentlich auf der Website. Darum kommen sie **nie ins Repo**, sondern in die lokale,
gitignorierte Datei `.env.public`:

```
IMPRESSUM_NAME=Vorname Nachname
IMPRESSUM_ADDRESS=Ort
IMPRESSUM_EMAIL=kontakt@<domain>
# optional, weitere Zeilen im Impressum (getrennt mit |), z. B. die grundlegende Richtung
IMPRESSUM_EXTRA=
# optional: Link zum Quellcode; ohne diese Zeile nimmt der Build `git remote get-url origin`
SOURCE_URL=
```

Wie viel der Anschrift auf die Seite muss, hängt von Land und Art des Angebots ab; mehrere Zeilen trennt `|`
(`Straße 1 | 1234 Ort`). Das ist keine Rechtsberatung, im Zweifel nachfragen.

Für die E-Mail lohnt sich eine eigene Adresse bei der Domain, die an die private weiterleitet (bei vielen
Anbietern ist ein kleines Mail-Paket mit Weiterleitungen in der Domain enthalten). So steht die private Adresse
nicht auf der Seite. Gegen einfache Adress-Sammler schreiben die Seiten die Adresse als HTML-Entities
(`emailLink` in `server/pages.ts`); Menschen sehen und klicken sie ganz normal.

Beim Build schreibt das Vite-Plugin `legal-pages` daraus drei statische Seiten: `/impressum`, `/datenschutz` und
`/lizenzen` (Texte in `server/pages.ts`). Die Website bekommt dieselben Texte im eigenen Aussehen
(`website/postrender.ts`). Ansehen vor dem Hochladen:

```bash
npm run build:public && npm run preview:public    # dann http://localhost:4173/impressum
npm run dev:website                               # dann http://localhost:5181/impressum/
```

Fehlen Name, Anschrift oder E-Mail, steht auf den Seiten ein roter Hinweis, und **`npm run deploy` lädt weder die
öffentliche App noch die Website hoch**.

Die Texte beschreiben sorgfältig, was die App tut, sind aber keine Rechtsberatung. Einmal selbst lesen und prüfen:

- Passt der Text zu deinem Land und deiner Rolle? Kommt eine Funktion mit neuem Datenfluss dazu (siehe
  `CLAUDE.md`, „Neue externe Quellen“), muss `publicPrivacy()` in `server/pages.ts` mitwachsen, und
  `PRIVACY_UPDATED` bekommt das neue Datum.
- Die Seite `/lizenzen` entsteht von selbst: die App (MIT), das Wörterbuch Ding (GPL, mit Volltext unter
  `/licenses/GPL-2.0.txt`, Hinweis auf die Umwandlung und Link zum Umwandlungsskript im Quellcode), foliate-js samt
  PDF.js, zip.js und fflate, und alle npm-Pakete, die wirklich im Bundle stecken (Volltexte in
  `/third-party-licenses.txt`). Die GPL verlangt, dass der Quellcode erreichbar ist: Das Repo muss unter dem Link
  öffentlich bleiben.

### 3.4 Erster Upload und eigene Domains

1. `npm run deploy:public` und `npm run deploy:website` bauen die öffentliche App und die Website und laden sie
   hoch (nur von `main`, siehe Abschnitt 5). Danach laufen sie unter `https://<öffentlich>.pages.dev` und
   `https://<website>.pages.dev`.
2. **Platzhalter des Anbieters löschen:** Cloudflare → `<domain>` → **DNS → Einträge**: die A- und AAAA-Einträge
   für `<domain>` und `www` (die Parkseite des Anbieters) löschen. **MX, TXT (SPF) und die Mail-CNAMEs bleiben.**
   Sonst weigert sich Cloudflare im nächsten Schritt, weil es den Namen schon gibt.
3. **App:** **Workers & Pages → `<öffentlich>` → Benutzerdefinierte Domains → Domain einrichten**, `app.<domain>`
   eintragen. Liegt die Domain im selben Cloudflare-Konto, legt Cloudflare den DNS-Eintrag selbst an.
4. **Website:** ebenso bei `<website>` die Domain `<domain>` eintragen, und `www.<domain>` dazu (oder per
   Weiterleitungsregel auf `<domain>` umleiten).
5. Nach ein paar Minuten sind beide Adressen erreichbar, inklusive Zertifikat. Den QR-Code der Website einmal mit
   dem Handy scannen: Er muss die App unter `app.<domain>` öffnen.

### 3.5 Schutz vor Missbrauch und Limits

- **Tageslimit:** Wenn das Projekt unter **Einstellungen** eine Wahl für das Verhalten bei überschrittenem
  Tageslimit der Functions anbietet („Fail open“ / „Fail closed“), **Fail open** wählen. Dann liefert Cloudflare
  die App weiter aus, und nur DeepL ist bis Mitternacht (UTC) aus.
- **Anfragen begrenzen** (geht nur mit eigener Domain, nicht auf `pages.dev`): Domain → **Sicherheit → WAF →
  Regeln zur Ratenbegrenzung → Regel erstellen**. Wenn URI-Pfad gleich `/api/translate`, pro IP, z. B. mehr als
  20 Anfragen in 10 Sekunden → blockieren. Der Free-Plan erlaubt eine solche Regel.

### 3.6 Google-Projekt für die öffentliche Ausgabe (vor Drive)

Nur nötig, damit die öffentliche Ausgabe Google Drive anbieten kann (Auswahlfenster seit 12.12.2026, Abgleich seit
14.12.2026). Das private Projekt bleibt unverändert. Menünamen der Google Cloud Console Stand 12/2026, sie
ändern sich gelegentlich.

1. **Projekt anlegen:** [console.cloud.google.com](https://console.cloud.google.com) → oben die Projektauswahl →
   **Neues Projekt**, Name z. B. „Blatt-Reader öffentlich“. Kein Abrechnungskonto nötig.
2. **APIs einschalten:** **APIs und Dienste → Bibliothek**: „Google Drive API“ und „Google Picker API“ jeweils
   öffnen und **Aktivieren**.
3. **Zustimmungsfenster** (**Google Auth Platform**, früher „OAuth-Zustimmungsbildschirm“):
   - **Branding:** App-Name „Blatt-Reader“, Support-E-Mail (Google erlaubt nur das eigene Google-Konto
     oder eine selbst verwaltete Google-Gruppe; eine Gruppe `…@googlegroups.com`, an die alle schreiben dürfen, hält die
     private Adresse aus dem Zustimmungsfenster heraus), Startseite
     `https://<domain>/` (die Website), Datenschutzerklärung `https://app.<domain>/datenschutz`, autorisierte
     Domain `<domain>` (gilt auch für `app.<domain>`).
     Ein Logo ist optional; mit Logo prüft Google die Marke, das dauert ein paar Tage.
   - **Zielgruppe:** Extern.
   - **Datenzugriff:** nur den Scope `…/auth/drive.file` hinzufügen. **Nicht** `drive.readonly`: Das wäre der
     Generalschlüssel mit Warnseite und 100er-Grenze (Abschnitt 2).
4. **Client:** **Clients → Client erstellen**, Typ **Webanwendung**. Autorisierte JavaScript-Quellen:
   `https://app.<domain>` und `http://localhost:5173` (`npm run dev -- --mode public` zum Ausprobieren; die E2E-Tests
   brauchen keine, sie ersetzen Google durch eine Attrappe). **Autorisierte Weiterleitungs-URIs** (für iPad und
   iPhone, dort ohne Popup): `https://app.<domain>/` und `http://localhost:5173/`, hier **mit** `/` am Ende. Die
   Client-ID kommt in `.env.public`:
   `VITE_PUBLIC_GOOGLE_CLIENT_ID=…apps.googleusercontent.com`.
5. **Schlüssel für das Auswahlfenster:** **APIs und Dienste → Anmeldedaten → Anmeldedaten erstellen →
   API-Schlüssel**. Danach einschränken: Websites `https://app.<domain>/*`, `http://localhost:5173/*` und
   `https://docs.google.com/*` (dort läuft das Auswahlfenster; fehlt die Zeile, meldet es „API developer key is
   invalid“), APIs nur „Google Picker API“. Dazu braucht das Auswahlfenster die **Projektnummer** (Startseite des Projekts bzw.
   **IAM und Verwaltung → Einstellungen**). Beides kommt ebenfalls in `.env.public`:
   `VITE_PUBLIC_GOOGLE_API_KEY=…` und `VITE_PUBLIC_GOOGLE_APP_ID=<Projektnummer>`. Der API-Schlüssel ist kein
   Geheimnis (er steht im JavaScript), die Einschränkungen schützen ihn. Fehlt einer der drei Werte, zeigt die
   öffentliche Ausgabe kein Drive.
6. **Domain bestätigen:** [Google Search Console](https://search.google.com/search-console) → Property vom Typ
   **Domain** → `<domain>` → bei „Anleitung für“ **Alle DNS-Anbieter** wählen (die Cloudflare-Variante will Zugriff
   aufs Cloudflare-Konto) → den angezeigten TXT-Eintrag bei Cloudflare unter **DNS** anlegen → **Bestätigen**.
   Google verlangt das, sobald es Name und Startseite im Zustimmungsfenster prüft.
7. **Veröffentlichen:** **Zielgruppe → App veröffentlichen** („In Produktion“). Mit `drive.file` als einzigem Scope
   braucht es keine Sicherheitsprüfung; ohne Veröffentlichung dürften nur eingetragene Testnutzer Drive verbinden.

### 3.7 QR-Code

Die Website erzeugt den QR-Code bei jedem Build selbst aus `PUBLIC_APP_URL` (`website/qr.ts`, ohne fremde
Website) und zeigt daneben die Adresse als Text, für alle, die nicht scannen können. Einen Dialog direkt nach dem
Scannen gibt es nicht (Abschnitt 4): Die App führt durch die Einrichtung und bietet zum Schluss „App
installieren“ an. Vor dem Verteilen einmal mit der Kamera-App und mit Google Lens testen: Manche Scanner öffnen
Links in einer eigenen Ansicht ohne Installation, dort hilft „Im Browser öffnen“.

Für Papier (Aushang, Visitenkarte) reicht derselbe Code, lokal erzeugt:

```bash
sudo apt install qrencode
qrencode -t SVG -o blatt-reader-qr.svg 'https://app.<domain>/'
```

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
private Client-ID nie im öffentlichen Build. Ebenso werden `VITE_PUBLIC_GOOGLE_API_KEY` und
`VITE_PUBLIC_GOOGLE_APP_ID` zu den Werten, die das Auswahlfenster liest.

## 5. Hochladen im Alltag

```bash
npm run deploy             # alle drei: erst die private App, dann die öffentliche, dann die Website
npm run deploy:private     # nur deine
npm run deploy:public      # nur die öffentliche App
npm run deploy:website     # nur die Website (z. B. nach einer Textänderung in website/index.qmd)
npm run deploy -- --dry-run   # nur bauen und prüfen, nichts hochladen
```

Die Website braucht [Quarto](https://quarto.org) auf dem Rechner, die Apps nicht.

Das Skript (`scripts/deploy.mjs`) baut jedes Mal frisch und prüft vorher und nachher:

- **nur von `main`**: Von einem anderen Branch bricht es ab (`-- --allow-branch` erzwingt es).
- **nichts Uncommittetes**: Sonst bricht es ab (`-- --allow-dirty` erzwingt es).
- **Wörterbuch vorhanden** (`public/dict/en-de/index.json`, sonst erst `npm run build:dict`), nur für die Apps.
- **nur die `.env`-Dateien zählen**: Umgebungsvariablen `VITE_*`, `IMPRESSUM_*`, `PUBLIC_APP_URL`,
  `PUBLIC_SITE_URL` und `SOURCE_URL` aus dem Terminal wirft es weg. So kann kein Testwert hochgeladen werden.
  Steht danach trotzdem die Test-Client-ID `e2e-client.apps.googleusercontent.com` in einer Datei, lädt es
  nichts hoch.
- **rechtliche Seiten vollständig**: `datenschutz.html` und `lizenzen.html` (Apps) bzw. `impressum/`,
  `datenschutz/`, `lizenzen/`, `_headers`, `robots.txt` und `sitemap.xml` (Website) müssen im Build liegen, und
  keine Seite darf die Markierung für fehlende Impressum-Angaben tragen (Abschnitt 3.3).
- **Website zeigt auf die echten Adressen**: `PUBLIC_APP_URL` und `PUBLIC_SITE_URL` müssen https-Adressen sein
  und verschieden (App unter `app.<domain>`), und keine Datei der Website darf `localhost` enthalten. Ohne die
  beiden Variablen baut die Website zwar (für die lokale Vorschau), zeigt aber auf `localhost`.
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
| „Website: PUBLIC_APP_URL fehlt oder ist keine https-Adresse“ (ebenso `PUBLIC_SITE_URL`) | Adresse fehlt in `.env.public` oder beginnt mit `http://` | Abschnitt 3.2 |
| „Website: PUBLIC_APP_URL und PUBLIC_SITE_URL zeigen auf dieselbe Adresse“ | App und Website unter einer Adresse | App-Adresse `https://app.<domain>/` eintragen |
| „… enthält eine lokale Adresse“ | Ein Text in `website/index.qmd` nennt `localhost` | Den Text ändern; App-Adressen nur über `{{< var app_url >}}` |
| `npm run build:website` ist fehlgeschlagen, „quarto: not found“ | Quarto fehlt | Quarto installieren (quarto.org), dann neu |
| QR-Code öffnet die falsche Adresse | `PUBLIC_APP_URL` falsch | In `.env.public` korrigieren, `npm run deploy:website` |
| `/impressum` zeigt die App statt der Seite | Alter Service Worker ohne die neuen Ausnahmen | Seite einmal neu laden; der neue Worker kennt `/impressum` |
| Wrangler: „Project not found“ | Projekt fehlt oder Tippfehler | `npx wrangler pages project list`, Namen in `.env` prüfen |
| Google am iPad/iPhone: „Fehler 400: redirect_uri_mismatch“ | Die App-Adresse fehlt unter den Weiterleitungs-URIs | Abschnitt 3.6, Punkt 4 (mit `/` am Ende), ein paar Minuten warten |
| Öffentliche Seite verlangt ein Passwort | Im öffentlichen Projekt ist `APP_PASSWORD` gesetzt | Secret im Dashboard löschen, neu deployen |
| Popup zeigt „DeepL-Key eintragen“ statt „+ DeepL“ | So gewollt: öffentlich kein Server-Key | In der App einen eigenen Key eintragen (Einstellungen → Übersetzung) |
| `/api/translate` antwortet 403 „Nur aus der App selbst erlaubt“ | Anfrage von einer fremden Seite (Kopfzeile `Origin`) | So gewollt; aus der App selbst kommt das nicht vor |

## 7. Vor dem Start und im Betrieb

**Vor dem Verteilen des QR-Codes:**

- Die Android-Checkliste in `docs/stand.md` auf der öffentlichen Adresse durchgehen, dazu: QR mit Kamera-App und
  Google Lens scannen → Assistent → installieren; Samsung Internet und Firefox (Android), falls vorhanden; Chrome
  oder Edge am Computer installieren.
- Die iPad-Checkliste in `docs/stand.md` ebenso.
- Mit einem frischen Browserprofil den Assistenten einmal ganz durchgehen und dabei **echte** Keys holen, genau so,
  wie die Anleitung in der App es beschreibt. Stimmen Links und Menünamen? Sonst `KeyHelp.tsx` anpassen.
- Ohne Keys (nur Wörterbuch) und mit eigenem DeepL-Key übersetzen.
- Chrome-DevTools → **Application → Manifest**: keine Fehler bei der Installierbarkeit.
- `/datenschutz`, `/impressum` und `/lizenzen` lesen, in der App und auf der Website.
- Die Website am Computer und am Handy öffnen: am Computer der QR-Code (scannen!), am Handy „App öffnen“.
  `E2E_EDITION=website npm run e2e` prüft das vorher automatisch mit Testadressen (Abschnitt 7 in `docs/website.md`).
- Eine Mail an die Impressum-Adresse schicken und schauen, ob sie ankommt.
- Nach einem Tag im Cloudflare-Dashboard die Function-Aufrufe ansehen: Es sollten nur noch `/api/translate` sein.

**Im Betrieb:**

- Änderungen wie gewohnt committen, dann `npm run deploy` (oder erst `deploy:private`, ausprobieren, dann
  `deploy:public`). Nur Texte der Website geändert: `npm run deploy:website`. Schemaänderungen nur mit neuer `version(n)` (siehe `CLAUDE.md`).
- Fehlerberichte über GitHub-Issues oder die Impressum-Adresse.
- Einmal im Jahr: Domain verlängern, Hinweise in der Google Cloud Console lesen, die Bedingungen von DeepL und
  Gemini auf Änderungen prüfen (Tabelle in Abschnitt 2), Datenschutztext und `PRIVACY_UPDATED` anpassen, falls
  nötig.
- Nicht empfohlen: die App zusätzlich in den Play Store bringen (25 $ Gebühr, Identitätsprüfung, für neue private
  Konten ein geschlossener Test mit 12 Testern über 14 Tage).
- Kommt je Geld ins Spiel (Spenden mit Gegenleistung, Werbung, Bezahlfunktionen), Impressumspflichten und
  Barrierefreiheitsgesetz neu prüfen.
