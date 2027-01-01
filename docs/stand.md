# Stand, Tests und Planung

Was fertig ist, was echt (nicht nur simuliert) geprüft wurde, was offen ist. Gefundene Fehler hier ergänzen,
erledigte Punkte nach oben in den Stand übernehmen.

## Stand (01.01.2027)

**Behoben (beide Apps deployt 01.01.2027):** zwei Fehler beim Verlassen eines EPUBs, beide schon länger da.
- **Weiße Seite:** Wer ein EPUB verließ, während es noch aufging (vor der ersten Seite), bekam eine leere App, bis er neu lud. foliate
  wirft in diesem Moment beim Schließen einen Fehler, und der riss die ganze Oberfläche mit. Nachgestellt: vorher 68 von 69
  Versuchen weiß, jetzt 0 von 120.
- **Leerlauf:** Nach dem ersten Schließen eines EPUBs war Chrome in jedem Bild beschäftigt („ResizeObserver loop“, 60-mal pro
  Sekunde), auch in Bibliothek und Quiz, bis zum Neuladen: rund 20 bis 25 statt 1 bis 3 ms Rechenzeit pro Sekunde. Das Layout wurde dabei
  nicht neu berechnet, und Speicher ging keiner verloren. PDFs und WebKit 18.5 (iPad) waren nicht betroffen.
- Ursache und Lösung: `docs/architektur.md`, „Buch schließen“.
- Geprüft: Typen, Unit, E2E beider Ausgaben (Dev und fertiger Build), `npm run e2e:ipad` gegen den Build in WebKit 18.5 und 26.0. Der
  neue Test für den Leerlauf ist ohne die Korrektur rot. Beide Fälle auch in der öffentlichen Live-App nachgestellt: behoben.
  **Nicht geprüft:** an echten Geräten.

**Neu (Apps und Website deployt 01.01.2027):** Gemini ist neben DeepL wählbar. Sind beide eingerichtet, zeigen Wort- und
Satz-Popup „+ DeepL“ und „+ Gemini“; hat man beide abgerufen, wechselt ein Tippen zwischen ihnen, ohne neue Anfrage. Ein
gespeichertes Wort zieht mit. Neue Einstellung „Bevorzugter Übersetzer“ (Standard DeepL) für alles, was die App von selbst
übersetzt; ist dessen Kontingent leer, springt der andere ein, jetzt in beide Richtungen. Datenschutztexte ergänzt.
- Behoben: „DeepL testen“ meldete bei leerem DeepL-Kontingent „OK“, wenn Gemini eingesprungen war.
- Geprüft: Typen, Unit, E2E Dev beider Ausgaben, Website-E2E, `npm run e2e:ipad -- 18.5`; Screenshots 400 px hell und dunkel (beide Popups
  vor, während und nach dem Umschalten und mit leerem Kontingent, Einstellungen). Gegen den fertigen Build: beide
  Ausgaben, dazu der neue Gemini-Test, `npm run e2e:ipad` in WebKit 18.5 und 26.0. DeepL und Gemini waren überall nachgestellt.
  Öffentliche App, Website und Datenschutzseiten live gleich dem Build.
- **Noch offen:** mit echtem Gemini-Key: „bank“ am Fluss → „Ufer“, „grabbed“ → Vergangenheit, Antwortzeit am Handy.

**Tests verschlankt (01.01.2027, nur Tests und Doku, kein Deploy nötig):** Ein voller Durchgang sind 79 statt 152 E2E-Läufe
(rund 3½ statt gut 6 Minuten ohne Bauen), Unit 390 statt 417. Gegen den fertigen Build laufen nur noch die Tests für das,
was dort anders ist (10 statt 51); am iPad reicht vor einem Commit WebKit 18.5. Was wann läuft, steht in `CLAUDE.md`.
- Gegenprobe: 89 Fehler eingebaut, vor denen die gestrichenen und zusammengelegten Tests schützten oder schützen sollten. 88 machen
  einen verbliebenen Test rot, zum letzten siehe „Offen“. Dabei und beim Durchlesen fielen Prüfungen auf, die verloren gegangen
  wären; sie stehen jetzt wieder in den Tests: Überschrift ohne Punkt am Satzanfang, Finger der Zwei-Finger-Geste auf der
  Website, Ergänzungen im PDF-Worker, Installationsknopf in Bibliothek und Einstellungen, CSP der privaten Ausgabe, iPad-Reiter.
- Neu geprüft: jede Ansicht auf 400 px, DeepL „Automatisch, wenn das Wörterbuch nichts findet“, Gemini-Fehler im Satz-Popup,
  Links im EPUB außerhalb des Lesemodus, die Adresse in der Login-Bremse (Cloudflare).
- Der wackelige Laufzeit-Test (`tests/vocab-marks.test.ts`) hat jetzt 1000 statt 150 ms Grenze; eine Suche durch alle gespeicherten
  Wörter (über 2 s) meldet er weiter.
- **Offen, auch vorher schon ungeprüft:** dass bei einer Geste mit mehreren Fingern keiner davon ein Wort nachschlägt (`gesture.multi` in
  `src/reader/selection.ts`). Die Erkennung prüft `tests/reader-modes.test.ts`, im Browser ließ sich der Fehler nicht nachstellen.

Geprüft: Unit fünfmal; E2E beider Ausgaben, Dev und fertiger Build (auch einmal alle Tests gegen den Build); Website;
`npm run e2e:ipad` in WebKit 18.5 und 26.0, Dev und Build.

**Behoben (beide Apps deployt 01.01.2027, am Gerät noch zu bestätigen):** Titelbilder in der Bibliothek am iPad.
- Nach dem nächsten Start der App stand dort statt des Bilds ein Fragezeichen, seit der Prüfung auf verlorene Bücher wohl auch
  bei jedem Buch „Datei fehlt“, obwohl es sich öffnete. WebKit gibt Dateien unlesbar heraus, wenn man sie über einen Index
  der Datenbank liest (`docs/architektur.md`, „iPad und iPhone“). Es ging nichts verloren, die Bilder kommen ohne neuen Import
  wieder.
- Neu auf allen Geräten: Bücher ohne Titelbild und PDFs, die mit einer reinen Textseite beginnen, bekommen einen Einband mit
  Titel und Autor. Titel ohne Dateiendung („Skript.pdf.pdf“ → „Skript“).

Geprüft: Fehler in WebKit 18.5 und 26.0 nachgestellt, danach `npm run e2e:ipad` dort grün (Dev und fertiger Build); Unit; E2E
beider Ausgaben, Dev und fertiger Build; die Erkennung an 126 PDFs und 170 Buchcovern, 54 der PDFs in der App selbst;
Screenshots 400, 810 und 1080 px, hell und dunkel; öffentliche Live-App gleich dem Build, auch dort in WebKit 18.5 mit
Neustart. **Nicht geprüft:** am iPad selbst.

**Behoben (beide Apps deployt 01.01.2027, am Gerät noch zu bestätigen):** zweiter Test am iPad (Chrome, PDF, mit zwei
Fingern hineingezoomt).
- Die Griffe saßen weit neben dem gewählten Wort. WebKit zählt Positionen nach dem Zoomen anders als Chrome
  (`docs/architektur.md`, „iPad und iPhone“). Aus demselben Grund konnte das Fenster auf der falschen Seite aufgehen und das
  Wort verdecken.
- Das Übersetzungsfenster (und jedes andere dieser Art) nimmt unter 1100 px die ganze Breite ein statt höchstens 640 px.
- Beim Prüfen gefunden, auf allen Touch-Geräten: In „Seitenbreite“ (⇔) blieben die Griffe beim Scrollen stehen.
- Auf allen Geräten: „Mrs.“, „Dr.“, „Fig.“, „e.g.“ und ähnliche Abkürzungen beenden keinen Satz mehr. DeepL und die
  Vokabelkarte bekamen bisher nur den Rest des Satzes. Schon gespeicherte Sätze bleiben, wie sie sind.

Am iPad bestätigt (01.01.2027): Auswählen per Finger klappt, nur mit der orangen Auswahl; Verschieben nach dem Zoomen auch,
aber nur senkrecht oder waagrecht (offener Punkt „PDFs frei verschieben“).
Geprüft: Unit; E2E beider Ausgaben, Dev und fertiger Build; `npm run e2e:ipad` in WebKit 18.5 und 26.0; Satzgrenzen an
drei gemeinfreien Romanen und drei Papern; Screenshots 400, 810 und 1080 px; öffentliche Live-App gleich dem Build, der Fall
vom iPad auch dort nachgestellt. **Nicht geprüft:** Zoomen mit zwei Fingern in echtem WebKit, das ist nur in Chromium
nachgestellt (Checkliste „Praxistest auf dem iPad“).

**Website und Doku auf den aktuellen Stand gebracht (Website deployt 01.01.2027):** Die Website nennt jetzt Google
Drive (Bücher holen, Abgleich, was dabei im eigenen Drive liegt), Gemini als Übersetzer ohne DeepL, das Unterstreichen
gespeicherter Wörter sowie iPad und iPhone mit dem Weg über den Home-Bildschirm. Behoben: Ein iPad, das sich als Mac
ausgibt (Standard in Safari), bekam beim Installieren den Reiter „Computer“. README, `docs/website.md`,
`docs/veroeffentlichen.md` und `docs/architektur.md` nachgezogen. Geprüft: Unit, E2E Dev beider Ausgaben, Website-E2E,
Live-Seite gleich dem Build. Am echten iPad noch nicht geprüft.

**Gefunden (01.01.2027, offen):** `wrangler pages deploy` lädt aus dem Repo-Ordner auch bei der Website `functions/` mit hoch.
Dort läuft darum bei jeder Anfrage die Middleware (zählt gegen die 100.000 Function-Aufrufe am Tag, die sich alle Projekte
teilen), und `/api/translate` antwortet (ohne Key, 503). Keine Secrets betroffen. Abhilfe: Website ohne `functions/`
hochladen (z. B. `wrangler` aus einem anderen Ordner starten) oder ein `_routes.json` mitgeben.

**Gefunden (01.01.2027, offen):** Bilder im Format JPEG 2000 zeichnet die App in PDFs nicht, die Stelle bleibt weiß, auf allen
Geräten (mit einem Test-PDF nachgestellt; Konsole: „OpenJPEG failed to initialize“). Das trifft vor allem gescannte Bücher.
PDF.js braucht dafür `openjpeg.wasm` oder dessen JavaScript-Ersatz und die Option `wasmUrl`. foliate-js liefert die Dateien
nicht mit und setzt die Option nicht.

**Behoben (31.12.2026, am Gerät noch zu bestätigen):** „Aus Google Drive“ endete in Googles Auswahlfenster mit einer Meldung über einen ungültigen
API-Schlüssel. Ursache laut Googles Anleitung: Bei einem auf Websites eingeschränkten Schlüssel muss neben der App-Adresse auch
`https://docs.google.com/*` erlaubt sein, weil das Fenster dort läuft. Der Eintrag fehlte und ist jetzt gesetzt (Google
Cloud Console, kein Fehler im Code).

**Neu (beide Apps deployt 01.01.2027):** Verliert der Browser die Datei eines Buchs, holt die App
sie aus Google Drive zurück: beim Abgleich von selbst oder im Reader mit „Aus Google Drive neu laden“. Die Bibliothek zeigt
„Datei fehlt“. Anlass: Am Android-Tablet war ein Buch nach einem Absturz nicht mehr lesbar (`docs/architektur.md`, „Verlorene
Buchdatei“). Geprüft: Unit; E2E Dev beider Ausgaben, privater Build (auch ohne Netz nach Neustart); `npm run e2e:ipad` in WebKit 18.5 und 26.0.
Am Tablet bestätigt (01.01.2027): Das Buch geht wieder auf. Noch offen: dort im Flugmodus öffnen.

**Behoben (deployt 31.12.2026):** Markieren in PDFs am iPad. Erster Test am Gerät (31.12.2026, Chrome):
PDFs öffnen sich, aber Anfang und Ende der Auswahl saßen teils weit neben dem Wort. Vermutliche Ursache: Chrome passt die
Schriftgröße an die des Geräts an, auch im unsichtbaren Text über der PDF-Seite. Dazu verschwanden die Griffe beim
Hineinzoomen. Beides nachgestellt und mit Tests abgesichert (`docs/architektur.md`, „iPad und iPhone“), am Gerät noch zu bestätigen.

**Neu (deployt 31.12.2026):** iPad und iPhone. Anlass: Am iPad (Chrome) ließ sich kein PDF öffnen
(`getOrInsertComputed is not a function`), und die Google-Anmeldung hing.
- PDFs öffnen auch vor iPadOS 26.2 (fehlendes JavaScript ergänzt).
- Beim Testen gefunden: Bücher ließen sich nach zwei Neuladen nicht mehr öffnen, weil WebKit die Datei verlor.
  Lesestand liegt jetzt getrennt von der Datei; ein schon kaputtes Buch repariert erneutes Öffnen der Datei.
- Google-Anmeldung wechselt dort die ganze Seite statt eines Popups. Die Weiterleitungs-URIs sind in
  beiden Google-Clients eingetragen (31.12.2026; `docs/veroeffentlichen.md` 3.6, `docs/google-drive-einrichten.md` 4.4).
- Hinweis auf den Home-Bildschirm in der Bibliothek, Anleitung in Assistent und Einstellungen.

Geprüft: Unit; E2E Dev und Preview beider Ausgaben; `npm run e2e:ipad` Dev und Preview in WebKit 18.5 und 26.0 (PDF,
EPUB, Nachschlagen, Markieren, Blättern, viermal neu laden, Auswahl per Finger, Anmeldung mit Attrappe, alle Ansichten
hoch und quer), nach dem Deploy dieselben Tests gegen die öffentliche Live-Adresse. **Nicht geprüft:** echtes iPadOS,
echte Google-Anmeldung, Sperren durch die Schule (Checkliste unten).

**Neu (deployt 15.12.2026):** Google erst bei Bedarf. Bisher lud die öffentliche Bibliothek beim
Öffnen Googles Skripte (Google sah die IP jedes Besuchers), die Einstellungen beider Ausgaben ebenso; das widersprach
dem Datenschutztext. Jetzt geht keine Anfrage an Google, bis jemand eine Drive-Funktion wählt; danach lädt das Gerät
wie bisher vor, nach Abmelden/Trennen nicht mehr. Beim allerersten Tippen lädt das Skript und das Popup öffnet sich
gleich danach; ist die Geste dann verbraucht, „Bitte noch einmal tippen“. Datenschutztexte beider Ausgaben ergänzt.
Geprüft: Unit (`tests/google-load.test.ts`), E2E Dev und Preview beider Ausgaben (öffentlich: Bibliothek und
Einstellungen ohne Google-Anfrage, erstes Tippen öffnet trotzdem Anmeldung und Auswahlfenster, nach dem Abmelden
wieder nichts). **Noch offen am Gerät:** Öffnet sich beim ersten Tippen am Handy (langsames Netz) das Google-Fenster,
oder kommt „noch einmal tippen“?

**Neu (deployt 14.12.2026):** Gespeicherte Wörter im Buchtext unterstrichen, Farbe nach Lernstand (Stufe 1–2
kräftig, 3–5 blass, „Bekannt“/„Ignoriert“ ohne Linie), auch gebeugte Formen („grabbed“ für „grab“) und Phrasen
(„gave up“). Einstellung „Gespeicherte Wörter im Text unterstreichen“ (Standard aus), im Buch Tipp mit drei Fingern
oder Taste w, Meldung im Reader-Toast. EPUB und PDF, hell und dunkel (PDF-Seiten bleiben weiß, dort dunkle Linie).
Geprüft: Unit (`tests/vocab-marks.test.ts`: Stufen, Formen, Beugungen, kein „corner“ für „corn“, Phrasen, Bindestrich am
Zeilenende, Laufzeit; Dreifingertipp und Taste w in `reader-modes.test.ts`), E2E Dev und Preview beider Ausgaben (neu:
EPUB mit Taste w, sofort nach dem Speichern, „Bekannt“ ohne Linie, Einstellung; PDF über den Zeilenumbruch;
Dreifingertipp per CDP schaltet, Zwei-Finger-Tipp wechselt weiter den Modus), Screenshots 400 px hell/dunkel.
**Noch offen am Gerät:** Linie gut lesbar? Dreifingertipp zuverlässig, ohne Screenshot (manche Hersteller) und ohne
Nachschlagen? Blättern in langen Kapiteln weiter flüssig?

**Neu (deployt 13.12.2026):** Gemini übersetzt im Satzkontext, wenn kein
DeepL-Key nutzbar ist (öffentliche Ausgabe ohne eigenen Key) oder DeepLs Monatskontingent aufgebraucht ist, und ein
Gemini-Key eingetragen ist. Wort- und Satz-Popup zeigen dann „+ Gemini“ und „(Gemini)“ am Ergebnis; Nachholen
gespeicherter Wörter und „Gemini testen“ laufen über denselben Weg. Datenschutztexte beider Ausgaben ergänzt. Google
Cloud Translation stattdessen geprüft und verworfen (Begründung in `docs/architektur.md`). Geprüft: Unit, E2E Dev und
Preview beider Ausgaben, Website-E2E; eigene E2E-Tests für Satz-Popup mit Gemini, Gemini-Fehler (429) und den
Umstieg bei leerem DeepL-Kontingent (privat); Screenshots 400 px hell/dunkel (Wort- und Satz-Popup, Einstellungen).
**Noch offen:** echter Gemini-Free-Key („bank“ am Fluss → „Ufer“, „grabbed“ → Vergangenheit), Antwortzeit am Handy.

**Behoben (deployt 13.12.2026):** Eingabefelder der Einstellungen verloren beim schnellen Tippen Zeichen
(„abcdefghijklmnopqrstuvwxyz:fx“ → „x“), der Cursor sprang beim Tippen in der Mitte ans Ende, die Zahlenfelder
(„Neue Karten pro Tag“, „Höchstens Wörter pro Durchgang“) ließen sich nicht leeren und neu eintippen. Betroffen:
DeepL- und Gemini-Key, Gemini-Modell, App-Token, beide Zahlen; Ursache und Lösung in `docs/architektur.md`
(`src/settings/fields.tsx`). Die DeepL-Anleitung klappte beim ersten Zeichen zu und zog das Feld nach oben, jetzt
bleibt sie, wie sie beim Öffnen war. „Überspringen“ im Assistenten navigierte erst nach dem Speichern und holte
eine schnell geöffnete Seite zurück in die Bibliothek (daran brach `npm run screenshots` zufällig ab).
`#/settings/deepl` scrollt die Überschrift unter die Navigationsleiste statt dahinter. foliate liefert bei kurzen
Büchern `NaN` als Position, das landete im Regler und als `progress` in der Datenbank. Geprüft: Unit, E2E Dev und
Preview beider Ausgaben (neuer Test tippt ohne Pause, in der Mitte, Zahlen leeren/begrenzen, Neuladen; scheitert
am alten Code), `npm run screenshots` dreimal hintereinander, Screenshot bei 400 px. `wide-1.jpg` neu (Linien-Symbole).
Einmal von drei Preview-Läufen schlug „PDF: links count only in read mode“ fehl, einzeln und danach nicht mehr
(Wackelkandidat, unabhängig von dieser Änderung).

**Neu (deployt 12.12.2026):** Karten-Quiz: Die Antwortknöpfe stehen direkt unter der Antwort, Erklärung,
Lesesatz und Beispiele darunter (vorher oft weit unten). Englisch→Deutsch zeigt klein einen englischen Beispielsatz
unter dem Wort (reihum, ohne Beispiele der Lesesatz), die Rückseite wiederholt ihn nicht. E2E prüft beides,
Screenshot in 400 px Breite angesehen, am Gerät noch nicht.

**Behoben (deployt 12.12.2026):** Im Quiz passten die Seiten nicht zusammen, wenn die angetippte Form nicht
die Grundform war: „grab“ ↔ „schnappte“ (DeepL übersetzt „grabbed“ im Satz, gespeichert wird „grab“). Jetzt fragt
das Quiz in dem Fall die Form aus dem Text („grabbed“, klein „Grundform: grab“), und die Claude-Anreicherung
liefert die Übersetzung der Grundform („schnappen“) und ersetzt solche Übersetzungen ohne Haken. Unit-Tests
(`tests/forms.test.ts`, `repo.test.ts`, `enrich-apply.test.ts`); Anzeige im Quiz noch nicht am Gerät angesehen.

**Behoben (12.12.2026):** Wörterbuch zeigte nach einem Deploy für jedes Wort „Kein Eintrag“, bis die App neu
gestartet wurde. Ursache: Der compromise-Chunk der alten Version war weg (neuer Name nach jedem Deploy), und das
fehlgeschlagene Nachladen blieb gespeichert. Jetzt geht es ohne Grundform weiter, beim nächsten Wort wird neu
geladen (Unit-Test in `tests/lemmatize.test.ts`, im Produktions-Build mit abgebrochenem Chunk nachgestellt).

**Fertig (Phase 0 + MVP):** Bibliothek (Import, Cover, Fortschritt), Reader für EPUB und PDF (TOC,
Schriftgröße, Zoom, Positionsregler), Nachschlage-Popup (Wörterbuch + DeepL, Vorlesen, Speichern,
Ignorieren, Auto-Speichern), Vokabelliste mit Detailansicht und „im Buch zeigen“, Claude-Anreicherung,
FSRS-Quiz (EN→DE, DE→EN, Lückentext), Einstellungen, Backup/Restore, CSV-Export (Vokabeln und
Review-Log für R), PWA mit Offline-Cache.

**Gemini (deployt 25.11.2026):** „Mit Gemini anreichern“ mit eigenem Free-Tier-Key, direkt aus dem Browser.
Echt geprüft: Free-Tier-Key (AI Studio, eigenes Projekt ohne Abrechnung), „Gemini testen“ im Dev-Server liefert
„bank“ → „Ufer“, das Modell-Alias `gemini-flash-lite-latest` existiert. **Noch offen:** echter Durchgang mit 30
Wörtern (gültiges JSON? Qualität im Vergleich zu Claude?), tatsächliches Tageslimit, Aufruf aus der Live-Version
(CSP nur im E2E-Test mit gestubbter API geprüft).

**Echt getestet (21.11.2026):** DeepL-Free-Key in `.env` über `/api/translate`: „bank“ wird je nach
Satz zu „Ufer“ bzw. „Bank“, abgerechnet werden nur 4 Zeichen (der Kontext zählt nicht).

**Neu (21.11.2026):** Passwortschutz, Wörterbuch komplett offline speichern, Offline-Hinweis im Popup,
DeepL für offline gespeicherte Wörter nachholen, Anzeige „dauerhafter Speicher“ in den Einstellungen.

**Neu (21.11.2026):** Google-Drive-Abgleich: Bücherordner automatisch laden, Vokabeln/Lernstand/Lesefortschritt
zwischen Geräten zusammenführen (Grabsteine für gelöschte Wörter), Merge auch beim manuellen Einspielen.

**Neu (25.11.2026):** Mehrere Drive-Bücherordner. Ordner-Browser in den Einstellungen („Meine Ablage“, „Für
mich freigegeben“, geteilte Ablagen, Suche nach Name oder Link), die Liste gilt für alle Geräte. Ein
nicht erreichbarer Ordner hält den Rest nicht auf, und beim Entfernen bleiben die Bücher. In der Bibliothek
gibt es einen Filter nach Ordner. Geprüft ist das nur mit dem Fake-Drive (Unit + E2E, auch 400 px breit), mit
echtem Google noch nicht.

**Neu (21.11.2026):** Reader-Modi Lesen/Übersetzen/Markieren (Knopf, Tasten l/u/m, Zwei-Finger-Tipp) und
Markierungen mit Farben, Notizen und Liste pro Buch, mit Sicherung und Drive-Abgleich.

**Neu (21.11.2026):** Quiz pro Buch (Auswahl im Quiz, Link in der Bibliothek), Buchfilter in der Vokabelliste.

**Neu (22.11.2026):** Umbenennung in „Blatt-Reader“, Logo (App-Icons, Kopfleiste, Reader, Anmeldeseite,
Einstellungen), Farbschema Navy/Creme aus dem Logo, Blatt-Muster als Wasserzeichen im Hintergrund.
Reader-Leiste läuft am Handy nicht mehr über den Bildschirmrand hinaus.

**Live (seit 22.11.2026):** auf Cloudflare Pages, Branch `main`, Secrets `DEEPL_API_KEY` und `APP_PASSWORD`,
KV-Binding `LOGIN_ATTEMPTS`. Adresse, Projektname, Deploy-Befehl und Google-Client stehen in `CLAUDE.local.md`.
Echt geprüft: Passwortschutz in der Cloudflare-Laufzeit (lokal mit `wrangler pages dev` und live), DeepL über
die Pages Function, App am Desktop, Google-Login am Desktop. Die Google-Client-ID hat als JavaScript-Quellen die
drei localhost-Ports und die Live-Adresse. Eine neue Domain dort eintragen, sonst `origin_mismatch`.

**Neu (22.11.2026):** Wörterbuch zuerst, DeepL auf Knopfdruck (Einstellung „DeepL abfragen“), ganze Sätze im
Übersetzen-Modus mit DeepL übersetzen und als Markierungsnotiz behalten. Claude-Anreicherung ersetzt
Übersetzungen, die nur aus dem Wörterbuch stammen, automatisch.

**Neu (23.11.2026):** Repo für die Veröffentlichung vorbereitet: MIT-Lizenz, Historie bereinigt (Live-Adresse,
Projektnamen, persönliche Angaben und Logo-PNGs entfernt; Backup-Bundle liegt lokal neben dem Projektordner),
Login-Bremse (5 Fehlversuche pro Stunde und IP).

**Neu (23.11.2026):** Eigener DeepL-Key pro Gerät (Einstellungen → Übersetzung), damit Mitnutzer auf ihr
eigenes Kontingent übersetzen; optional erzwingbar mit `DEEPL_REQUIRE_OWN_KEY`.

**Neu (23.11.2026):** Google-OAuth-App „In Produktion“ (vorher „Test“: nur eingetragene Testnutzer, andere Konten
bekamen `403 access_denied`). Jedes Google-Konto kann Drive verbinden, sieht aber den Hinweis „Google hat diese App
nicht überprüft“ (→ „Erweitert“ → „Weiter zu …“), weil `drive.readonly` eingeschränkt ist und nie geprüft wurde.
Höchstens 100 Nutzer insgesamt. Dafür öffentliche Seite `/datenschutz`.

**Neu (23.11.2026):** Aus dem ersten Handytest: Am Touch-Gerät eigene Auswahl per Gedrückthalten + Ziehen statt der
nativen (die Chromes Google-Leiste „Touch to Search“ auslöste), deutliche Rückmeldung beim Speichern (grünes
„✓ Gespeichert“ + Toast), Popups bleiben beim Hineinzoomen ganz sichtbar.

**Neu (24.11.2026):** Die App übernimmt neue Versionen selbst (Update-Prüfung beim Zurückkehren und stündlich,
dann kurz neu laden). Anlass: Am Handy lief nach dem Deploy noch die alte Version, das Popup war beim Zoomen
abgeschnitten; nach Schließen und Neustart der App passte es. Geprüft mit dem Produktions-Build: offene Seite, neu
gebaut, `visibilitychange` → Seite lädt neu und zeigt die neue Version.

**Echt getestet (24.11.2026):** Popup im hineingezoomten Zustand am Android-Handy erscheint ganz und in normaler
Größe (mit aktueller Version). In der Emulation zusätzlich mit echter Pinch-Geste
(`Input.synthesizePinchGesture`, nur mit `gestureSourceType: 'mouse'` wirksam) nachgestellt.

**Echt getestet (24.11.2026):** zweispaltiges arXiv-Paper (BERT, 16 Seiten) im Dev-Server, je Seite gut 20 Wörter
angetippt und den Satz gegen die Lesereihenfolge von `pdftotext` geprüft: vorher 5 von 43 Sätzen richtig
(gestapelte Textlayer, Titel/Fußnoten im Satz), danach 235 von 255; der Rest sind Tabellen, Formeln und
Beschriftungen in Abbildungen. Spalten werden in der richtigen Reihenfolge gelesen, `pdfjs-dist` ist nicht nötig.
Anreicherung mit einer echten Claude-Antwort auf den Prompt der App: 7 von 7 gültig, Wörterbuch-Übersetzungen
automatisch ersetzt („downstream“: „Abwärtsstrom“ → „nachgelagert“).

**Neu (28.11.2026):** Touch-Auswahl überarbeitet, Anlass: am Handy gelang die Auswahl mehrerer Wörter „wie
Zufall“, und ein Wort weit unten lag schon unter dem Popup. Jetzt: Bewegungen des ruhenden Fingers erreichen
foliate und den Browser nicht mehr (vorher konnten sie die Seite verschieben oder Scrollen auslösen). Chromes eigenes
Gedrückthalten (`contextmenu`, ab Android 12 nach 400 ms) startet die Auswahl auch, je nachdem, was zuerst kommt.
Nach dem Loslassen hat die Auswahl zwei Griffe, mit denen man das Intervall sofort ohne Halten nachzieht; das
Popup aktualisiert sich danach. Während des Ziehens ist das Popup ausgeblendet; steht der Text in der unteren
Hälfte, kommt es oben, und es reicht nie über den Text (mindestens 30 % hoch). Geprüft nur in Unit-Tests und mit
CDP-Touch in Headless-Chromium. Headless-Chromium schickt Bewegungen unter etwa 15 px gar nicht. **Ob das den
„Zufall“ am Handy behebt, ist offen**: Die Ursachen sind aus dem Code abgeleitet, nicht am Gerät beobachtet.

**Neu (28.11.2026):** Quiz nach dem ersten echten Durchgang überarbeitet. Drei Antwortknöpfe „Falsch“ /
„Richtig, langsam“ / „Richtig, schnell“ (FSRS Again/Hard/Good, Tasten 1–3) statt vier. Sind mehr als 20 Karten
fällig, lädt das Quiz ohne Pause nach. Danach kommt „Weiter üben“: bereits gelernte, noch nicht fällige Wörter, die
zuerst wieder fälligen vorn, beliebig lange, bis man „Beenden“ tippt (Bilanz der Runde). Neue Wörter bleiben beim
Tageslimit, freie Antworten zählen für FSRS. Statistik pro Wort (gefragt, richtig, falsch, an wie vielen Tagen,
zuletzt) im Wortdetail und kurz auf der Rückseite der Karte, berechnet aus `reviewLogs`, also ohne Schema-Update
und automatisch mit Sicherung und Drive-Abgleich. Geprüft: Unit, E2E (Dev und Preview), Screenshot bei 400 px.

**Neu (deployt 08.12.2026):** Quiz als **Kacheln**, Umschalter „Karten | Kacheln“ oben im Quiz (pro Gerät gemerkt). Die
fälligen Wörter einer Runde liegen als Kacheln da (8 am Handy, 12 am Desktop, ohne Scrollen). Antippen dreht eine
Kachel um (Übersetzung, IPA, ✗ ⓘ ✓), Ziehen sortiert sie in „Kenn ich nicht“ (= Falsch) oder „Kenn ich“
(= Richtig, schnell). Das zählt sofort für FSRS und die Statistik pro Wort. „↶“ nimmt schrittweise bis zum
Rundenanfang zurück. Die nächste Runde startet von selbst, mit den nicht gekannten Wörtern und neuen. Nur Karten
„Englisch → Deutsch“; fällige Lückentext-Karten nennt der Endbildschirm („Im Karten-Modus weiter“). Tastatur:
Leertaste, ←/→ (oder 1/3), Strg+Z. Geprüft: Unit (Ziehlogik, Zonen, Runden, Typfilter, Zurücknehmen), E2E Dev
und Preview (Maus, Knöpfe, Tasten, Zurücknehmen, Rundenwechsel, Endbildschirm; Finger-Ziehen per CDP-Touch bei
400 × 560), Screenshots bei 400 px hell und dunkel und am Desktop. **Mit echtem Daumen am Handy noch nicht
probiert.**

**Neu (deployt 08.12.2026):** Kartentypen (EN → DE, DE → EN, Lückentext) wählt man oben im Karten-Quiz statt
in den Einstellungen; ein neu gewählter Typ bekommt sofort Karten für alle Wörter im Quiz. Anreichern: bis zu 200
Wörter pro Durchgang (Standard: alle offenen), Claude liefert 3 Beispielsätze statt einem (Rückseite der Karte,
Wortdetail einer pro Zeile). Wörter mit der alten Anreicherung (`enrichVersion` fehlt) gehen nach den neuen noch
einmal mit und werden überschrieben, Übersetzung per vorbelegtem Haken. Multiple-Choice-Ablenker entfernt.
Geprüft: Unit, E2E Dev, Screenshot bei 400 px. **Noch offen:** echter Durchgang mit ~200 Wörtern in claude.ai
(passt die Antwort in eine Nachricht, sonst Korrektur-Prompt für den Rest; bei Gemini Ausgabelimit).

**Öffentliche Ausgabe (ab 08.12.2026 auf Branch `oeffentliche-version`, gemergt und online seit 12.12.2026):** Aus
demselben Code entstehen zwei Ausgaben, die private (wie bisher) und eine öffentliche für alle (eigene Domain, ohne
Passwort, eigene Keys pro Gerät, Drive später nur über Googles Picker). Anleitung und Begründungen in
`docs/veroeffentlichen.md`. Schritte:
- [x] Grundgerüst: `src/edition.ts`, `npm run build:public` → `dist-public/`, `_routes.json` (öffentlich: Functions nur
      für `/api/*`) und `_headers` je Ausgabe, `npm run deploy` mit Schutzprüfungen, E2E mit `E2E_EDITION=public`.
      Geprüft: Unit, E2E privat (Dev + Preview) und öffentlich (Dev + Preview: ohne Passwort, Proxy verlangt eigenen
      Key, Drive ausgeblendet), Probelauf des Deploy-Skripts (Abbruch auf Branch, Überspringen ohne Projektnamen,
      Build ohne Test-ID). Private Client-ID landet nicht in `dist-public/` (per `grep` geprüft).
- [x] DeepL öffentlich nur mit eigenem Key: Ohne Key „DeepL-Key eintragen“ statt „+ DeepL“ (Wort- und
      Satz-Popup), keine Anfrage an den Server, kein Nachholversuch; Einstellungen ohne Entwicklertexte, öffentlich
      ohne App-Token; Route `#/settings/<abschnitt>`; Proxy lehnt fremde `Origin` ab (beide Ausgaben). Geprüft: Unit
      (u. a. öffentliche Ausgabe per `vi.mock`), E2E öffentlich (Popup → Einstellungen → Key → DeepL), privat
      unverändert (Dev + Preview).
- [x] Key-Hilfen (DeepL, Gemini): wofür, nummerierte Anleitung mit Links, Eingabe, Test, Kosten, Datenschutz;
      ersetzen die alten Texte in den Einstellungen (beide Ausgaben). Gemini-Datenschutzhinweis nach den aktuellen
      Bedingungen korrigiert (EWR: keine Nutzung zur Produktverbesserung). Geprüft: Unit, E2E (Einstellungen,
      DeepL- und Gemini-Tests mit gestubbten Diensten). **Noch offen:** echte Anmeldung bei DeepL und Google AI Studio
      nach der Anleitung am Handy (stimmen Menünamen und Links?)
- [x] Einrichtungs-Assistent beim ersten Start (öffentlich): Start → DeepL → Gemini → App → Fertig, „Später“ und
      „Überspringen“ überall, erneut startbar in den Einstellungen; Install-Schritt mit Knopf oder Menüanleitung je
      Browser (auch in den Einstellungen, ohne „erst nach dem Anmelden“ in der öffentlichen Ausgabe); `meta
      description` und `noscript`. Geprüft: Unit (`clampStep`, Fortschritt nie in der Sicherung), E2E öffentlich bei
      400 px (kein Querscrollen, Keys testen, Zurück/Weiter, Install-Knopf, Neuladen bleibt im Schritt, Fertig,
      erneut starten), Screenshots hell/dunkel. **Noch offen am Gerät:** Menünamen in `InstallHelp` je Browser,
      erscheint der Install-Knopf nach den Key-Schritten wirklich?
- [x] Manifest: `id: '/'` (= bisherige Identität), `scope`, `categories`, Beschreibung, drei `screenshots`
      (`npm run screenshots`, nicht im Service-Worker-Cache, ohne Login erreichbar). Geprüft: Unit (Größen, Gate),
      Preview-E2E mit Chromes eigener Prüfung (Manifest ohne Fehler, installierbar). **Noch offen am Gerät:**
      erscheint auf Android das große Installationsfenster mit Bildern?
- [x] Rechtliche Seiten als statische Dateien des Builds: `/datenschutz` (je Ausgabe; öffentlich mit
      Verantwortlichem, Cloudflare, DeepL, Gemini, Rechten), `/impressum` (öffentlich, Angaben aus `.env.public`,
      Deploy sperrt ohne), `/lizenzen` (App, Ding mit GPL-Volltext und Quelle, foliate-js/PDF.js/zip.js/fflate,
      alle npm-Pakete im Bundle) und `/third-party-licenses.txt`; öffentlich keine Function mehr dafür
      (`_routes.json` nur `/api/*`), eigene CSP, Links in Einstellungen und Willkommensschritt. Geprüft: Unit
      (Texte, Escaping, Markierung fehlender Angaben, Lizenzsammlung, Gate), E2E öffentlich Dev + Preview (alle
      lokalen Links liefern Dateien, nicht die App, auch mit Service Worker), privat Preview (ohne Sitzung
      erreichbar, `/impressum` nicht), Deploy-Probelauf mit und ohne Angaben. Impressum-Angaben in `.env.public`
      eingetragen (12.12.2026). **Noch offen:** Texte vom Besitzer gegenlesen lassen (keine Rechtsberatung).
- [x] Sicherungs-Erinnerung in der Bibliothek (ohne Drive, ab 30 Tagen ohne Sicherung, „Später“ = 7 Tage),
      „Letzte Sicherung von diesem Gerät“ in den Einstellungen (beide Ausgaben). Geprüft: Unit (Regeln, Zählung ohne
      ignorierte Wörter, Download setzt den Zeitpunkt, nichts davon in der Sicherung), E2E öffentlich (Wort von vor
      40 Tagen → Hinweis, Später, Download).
- [x] Drive mit Google Picker (12.12.2026): „Aus Google Drive“ in der Bibliothek, nur Scope `drive.file`,
      Mehrfachauswahl, Bücher werden heruntergeladen und importiert; Einstellungen mit Erklärung und Abmelden;
      Datenschutztext ergänzt; CSP der öffentlichen Ausgabe um `apis.google.com`/`docs.google.com` erweitert.
      Google-Projekt seit 12.12.2026 (`docs/veroeffentlichen.md` 3.6). Geprüft: Unit (`tests/drive-picker.test.ts`),
      E2E öffentlich Dev + Preview mit Attrappen für Google. **Noch offen:** echter Durchgang mit Google am
      Computer und am Handy (Auswahlfenster am Handy brauchbar?).
- [x] Drive-Abgleich in der öffentlichen Ausgabe (14.12.2026, deployt): Einstellungen → Google Drive →
      „Mit Google verbinden“. Vokabeln, Lernstand, Markierungen und Lesefortschritt wie privat über
      `vokabel-reader-sync.json` im App-Ordner „Blatt-Reader“, weiter nur `drive.file`. Bücher aus dem
      Auswahlfenster kommen auch auf die anderen Geräte (Liste `driveBooks` in der Sync-Datei). Entfernen nimmt ein
      Buch von der Liste: Die anderen Geräte behalten es, neue laden es nicht. `DriveBar`, Hinweis in der
      Sicherungs-Erinnerung, Datenschutztext und Website-FAQ ergänzt. Geprüft: Unit (`tests/drive-picked-books.test.ts`,
      Picker-Block in `tests/drive-sync.test.ts` mit zwei bis vier simulierten Geräten), E2E öffentlich Dev +
      Preview mit Fake-Drive (Wort und Buch kommen an, neue Wahl und Entfernen gehen hoch, Trennen, 400 px ohne
      Querscrollen). **Noch offen:** echter Durchgang mit Google auf zwei Geräten.
- [x] Einrichtung durch den Besitzer (`docs/veroeffentlichen.md` Abschnitt 3): Domain, Cloudflare-Projekte,
      `IMPRESSUM_*` in `.env.public`, Google-Projekt, QR-Code auf der Website (erledigt 11.–12.12.2026).
- [ ] Test auf echten Geräten vor dem Verteilen des QR-Codes (`docs/veroeffentlichen.md` Abschnitt 7)
- [x] Website (Quarto, `website/`, Stil „Dunkel & modern“, App unter `app.<domain>`): alle Abschnitte, Demo zum
      Antippen, QR-Code mit Emblem beim Build, Texte in `website/index.qmd` zum Selberpflegen (`docs/website.md`).
      Geprüft: Unit, Screenshots 390/1440 px, Demo per Klick, kein Querscrollen, QR-Code der Seite dekodiert.
- [x] Website: die drei Reader-Modi in der Demo (Leiste Lesen/Übersetzen/Markieren, Zwei-Finger-Tipp auf das Buch,
      Tasten l/u/m nur mit Fokus in der Demo, Markieren mit vier Farben). Modus-Symbole in App und Website als
      Linien-SVGs statt Emojis, in der Leiste des Readers auch die Vokabelkarte statt 📒 (12.12.2026). Geprüft: Unit (Geste), E2E Website (Knöpfe, Tasten, Zwei-Finger-Tipp per
      CDP, 400 px), App-E2E privat und öffentlich, Screenshots hell/dunkel. Noch offen: Zwei-Finger-Tipp am echten
      Handy (Website und App). (`wide-1.jpg` mit den neuen Symbolen und das DeepL-Feld: erledigt 13.12.2026, siehe oben.)
- [x] Moduswechsel mit Welle quer über den Schirm und „Lesemodus“/„Übersetzungsmodus“/„Markiermodus“ darauf
      (`ModeWave.tsx`, ersetzt den Modus-Toast, 12.12.2026). Geprüft: Unit, App-E2E privat und öffentlich,
      Screenshots 412 px hell/dunkel in allen drei Modi. Noch offen: am echten Handy ansehen (flüssig?).
- [x] Website: Impressum, Datenschutz, Lizenzen (aus `server/pages.ts`, E-Mail nur als Entities, auch in der App),
      `_headers` mit CSP ohne `'unsafe-inline'`, `robots.txt`, `sitemap.xml`, Open Graph, JSON-LD, Vorschaubild
      (`npm run og:website`). Geprüft: Unit, gebaute Seite mit ihren Headern in Chromium (390/1440 px, keine
      CSP-Fehler, Demo). Domain liegt bei Cloudflare (11.12.2026).
- [x] Website: Deploy-Ziel `npm run deploy:website` mit Prüfungen (Adressen https, kein `localhost`), E2E-Tests
      (`E2E_EDITION=website npm run e2e`: QR-Code dekodiert, Links, Computer/Handy, keine fremden Anfragen, CSP,
      Tastatur, 400 px), Anleitung `docs/veroeffentlichen.md` für `app.<domain>` und drei Projekte (12.12.2026).
      Eigene Fehlerseite `404.html`. **Online seit 12.12.2026:** Website unter `<domain>`, öffentliche App unter
      `app.<domain>` (Adressen in `CLAUDE.local.md`). Noch offen: Praxistest auf dem Handy (QR scannen, installieren).

**Als Nächstes (geplant ab 23.11.2026): Praxistest auf Android**, in Chrome die Live-Adresse (`CLAUDE.local.md`)
öffnen, anmelden, Menü → „App installieren“, dann in der installierten App:
- [ ] Nach dem Anmelden erscheint „App installieren“ (leere Bibliothek bzw. Einstellungen → App) und öffnet
      Chromes Dialog; danach steht in den Einstellungen „Läuft als installierte App“
- [ ] Icon und Start ohne Browserleiste; Anmeldung bleibt nach Neustart erhalten
- [ ] Buch importieren (vom Gerät und über Drive)
- [ ] Wort antippen: Popup passt auf den Bildschirm, Wörterbuch sofort, „+ DeepL“, speichern, Quizrunde
- [ ] Übersetzen-Modus: Wort gedrückt halten → keine Google-Leiste, kein Menü „Kopieren/Websuche“; weiterziehen
      wählt mehrere Wörter, ein ganzer Satz öffnet das Satz-Popup, „+ Mit DeepL übersetzen“, „Markieren“
- [ ] Mehrere Wörter auswählen klappt zuverlässig (zehnmal hintereinander, EPUB und PDF, auch hineingezoomt);
      die Seite wackelt beim Halten nicht. Griffe an Anfang und Ende ziehen die Auswahl nach; das Popup ist beim
      Ziehen weg und kommt bei einem Wort in der unteren Hälfte oben, ohne den Text zu verdecken. Bleibt es
      zufällig: per USB-Remote-Debugging (`chrome://inspect`) die Touch-Ereignisse ansehen
- [ ] „Speichern“ zeigt den grünen Haken „✓ Gespeichert“ und oben den Toast
- [ ] Hineingezoomt (zwei Finger): Popup erscheint ganz und in normaler Größe; Tastatur im Übersetzungsfeld
      verdeckt das Popup nicht
- [ ] Quiz: drei Antwortknöpfe passen nebeneinander, nach „Geschafft!“ geht „Weiter üben“ beliebig lange,
      „Beenden“ zeigt die Bilanz; Statistik im Wortdetail stimmt und kommt per Abgleich auf das andere Gerät
- [ ] Kacheln: 8 Kacheln und beide Zonen ohne Scrollen; Antippen dreht um, Ziehen mit dem Daumen in eine Zone
      (auch auf einer umgedrehten Kachel, auch auf ✗ ⓘ ✓ angefasst), die Seite scrollt dabei nicht; „↶“; die
      nächste Runde kommt von selbst; kein Kontextmenü und keine Textauswahl beim Gedrückthalten
- [ ] Reader-Leiste läuft nicht über den Rand
- [ ] Nach einem Deploy: App aus dem Hintergrund zurückholen → lädt kurz neu und zeigt die neue Version
- [ ] Lesemodus: Blättern per Tippen links/rechts
- [ ] Zwei-Finger-Tipp wechselt den Modus, die Welle läuft flüssig über den Schirm
- [ ] Gespeicherte Wörter unterstreichen: Tipp mit drei Fingern schaltet an/aus (Meldung oben), löst weder Screenshot
      noch Nachschlagen aus; Linien kräftig/blass gut zu unterscheiden, auch im PDF und dunkel; Blättern bleibt flüssig
- [ ] Markieren-Modus: gedrückt halten und ziehen, Farbe, Notiz (ebenfalls ohne Google-Leiste)
- [ ] Einstellungen → Wörterbuch offline speichern, „dauerhafter Speicher“ ansehen
- [ ] Flugmodus: App startet, Buch lesbar, Nachschlagen nur Wörterbuch mit Hinweis, Wort speichern;
      wieder online → DeepL wird nachgeholt
- [ ] „Mit Google verbinden“ in der installierten PWA: Popup geht auf, zurück in die App
- [ ] Abgleich Desktop ↔ Handy: Wort am Desktop speichern, auf beiden „Jetzt abgleichen“
- [ ] Öffentliche Ausgabe, Abgleich: auf beiden Geräten in den Einstellungen verbinden; Buch am Desktop „Aus Google
      Drive“ holen und ein Wort speichern → am Handy „Jetzt abgleichen“ → Buch und Wort sind da; in Drive liegt nur
      ein Ordner „Blatt-Reader“ mit der Sync-Datei
- [ ] Drive lädt ein Buch aus dem Ordner wirklich herunter (auch am Desktop noch offen); scheitert es an
      der CSP, Ziel-Domain von `alt=media` in `connect-src` aufnehmen
- [ ] „+ Ordner hinzufügen“ am Handy: durch „Meine Ablage“ und „Für mich freigegeben“ tippen, einen
      freigegebenen Ordner hinzufügen, seine Bücher kommen, der Filter in der Bibliothek erscheint;
      „Geteilte Ablagen“ nur mit einem Workspace-Konto prüfbar
Gefundene Fehler hier ergänzen, erledigte Punkte nach oben in den Stand übernehmen.

**Praxistest auf dem iPad** (öffentliche Adresse, nach dem Deploy; iPadOS-Version notieren: Einstellungen → Allgemein → Info):
- [ ] Teilen-Symbol → „Zum Home-Bildschirm“ → „Hinzufügen“: erlaubt die Schule das? Start vom Symbol ohne Browserleiste
- [ ] Das PDF aus „Dateien“, das vorher scheiterte, öffnet sich; nach Schließen und Neustart der App noch einmal
- [ ] Bibliothek, nachdem die App ganz geschlossen und neu geöffnet wurde: Das PDF hat einen Einband mit Titel, ein Buch mit
      Titelbild zeigt es; kein Fragezeichen, kein „Datei fehlt“
- [ ] PDF, hineingezoomt und verschoben, auch quer: Wort antippen, die Griffe sitzen genau daran (Übersetzen und Markieren);
      einen Griff ziehen, die Auswahl geht mit
- [ ] Das Fenster reicht über die volle Breite; bei einem Wort weit unten geht es oben auf und verdeckt es nicht
- [ ] PDF in „⇔“: Wort wählen, dann scrollen, die Griffe wandern mit
- [ ] Wort antippen: speichern, im Quiz erscheint es (Popup und Wörterbuch klappen, 01.01.2027)
- [x] Wort gedrückt halten und ziehen: nur die orange Auswahl, kein blaues Feld, keine Lupe, kein Menü „Kopieren“ (01.01.2027)
- [ ] Markieren: Farbe bleibt nach Neustart sichtbar; Zwei-Finger-Tipp wechselt den Modus (Zoomen klappt, 01.01.2027)
- [ ] „Aus Google Drive“: Seite wechselt zu Google und zurück, das Auswahlfenster öffnet sich, das Buch kommt.
      Hängt es, `accounts.google.com` direkt öffnen: Geht auch das nicht, sperrt die Schule Google
- [ ] Flugmodus: App startet vom Home-Bildschirm, Buch lesbar

Danach „noch nicht (gründlich) getestet“ streichen: `src/pwa/InstallButton.tsx`, `website/index.qmd`, `README.md`.

**Offen aus dem Paper-Test (24.11.2026):**
- ~~Grundform: Adverb auf -ly wird zum Adjektiv, „jointly“ → „joint“ (Wörterbuch dann „ausfugen“);
  „fine-grained“ → „fine grained“ ohne Bindestrich~~ → erledigt (25.11.2026): Adverben auf -ly und Wörter mit
  Bindestrich bleiben, wie sie im Text stehen; die umgeformte Variante ist nur noch Ersatzkandidat fürs Wörterbuch.
  Schon gespeicherte „joint“/„fine grained“ bleiben, wie sie sind (von Hand löschen).
- ~~Zitat-Links im PDF springen auch im Übersetzen-Modus~~ → erledigt: Links gelten nur noch im Lesemodus.

**Noch nie echt getestet** (nur simuliert bzw. mit generierten Fixtures):
- Google Drive mit echtem Google: Login-Popup in der installierten Android-PWA, Verhalten nach mehr als
  1 h, ob `alt=media`-Downloads auf eine andere Domain umleiten (dann in die CSP `connect-src`)
- Zwei-Finger-Tipp und die eigene Touch-Auswahl (Gedrückthalten + Ziehen, abgelehntes `selectstart`) auf einem
  echten Android-Gerät (nur Unit-Tests der Automaten, CDP-Touch in Headless-Chromium). Taucht die Google-Leiste
  trotzdem auf: beim Ziehen zusätzlich `user-select: none` am Buchdokument; kommt sie schon beim bloßen Tippen,
  `touchend` von Taps im Übersetzen-Modus abfangen.
- Automatisches Update auf dem Handy (nur im Produktions-Build am Desktop nachgestellt)
- Copy-Paste über die Oberfläche von claude.ai (Kopieren/Einfügen am Handy); Prompt und Import sind mit einer
  echten Claude-Antwort geprüft
- Installation als PWA auf Android

**Offen: PDFs frei verschieben am iPad** (Wunsch vom 01.01.2027, bewusst ein eigener Schritt). Nach dem Zoomen mit zwei
Fingern lässt sich die Seite dort nur senkrecht oder waagrecht verschieben; die Sperre kommt vom Browser und gilt auf jeder
Webseite (`docs/architektur.md`, „iPad und iPhone“). In alle Richtungen ginge es, wenn die App PDFs selbst vergrößert: foliates
`fixed-layout.js` nimmt als `zoom` auch eine Zahl, scrollt dann selbst (ohne diese Sperre) und zeichnet die Seite scharf nach.
Zu lösen:
- Zwei-Finger-Geste auf der Seite abfangen (nur iPad und iPhone), Vorschau beim Ziehen, danach neu zeichnen und die Stelle
  unter den Fingern halten
- Ist die Seite breiter als der Schirm, schneidet `justify-content: center` im Renderer den linken Rand ab
- Auswahl, Griffe und Fenster nach dem Neuzeichnen behalten: Der Textlayer wird dabei geleert, also über Offsets neu verankern
- Zeichenfläche höchstens 8192 × 8192 Pixel (Safari 17: 4096 × 4096), also den Zoom begrenzen
- Die Geste lässt sich nur am Gerät wirklich prüfen

**Phase 2 (offen):**
- Quiz-Typ Eintippen mit Levenshtein-Toleranz (kein Multiple Choice: falsche Antworten sind nicht gewollt,
  man prägt sie sich ein)
- weitere Claude-Vorlagen (Quizrunde, Fachglossar pro Paper, Mini-Geschichte, „Satz erklären“)
- Dubletten zusammenführen, Anki-Export
- Drive: geänderte Dateien neu laden, Einstellungen mit Zeitstempel abgleichen, Abgleich ohne Tippen
  (Refresh-Token über eine Server-Funktion)

**Phase 3:** Statistik (Vergessenskurven, Serien), Kapitel-Vorschau (unbekannte Wörter vorab lernen),
Schwierigkeitswert pro Buch, Sync (JSON/WebDAV), Live-KI auch für „Satz erklären“ im Popup (Gemini ist für
die Anreicherung angebunden, `askGemini` lässt sich wiederverwenden; pro Antippen eine Anfrage, Tageslimit beachten).

Der ausführliche ursprüngliche Plan mit Recherche, Quellen und Feature-Ideen: `docs/plan.md`
(Stand bei Projektstart; die Abschnitte oben sind aktueller).
