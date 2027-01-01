// The legal pages: privacy notice, imprint (public edition only) and licenses. Rendered once at build
// time into static files (vite.config.ts, plugin `legal-pages`), so the public edition serves them
// without a Function call; the dev and preview server serve the same output. The private edition's
// password gate lets them through (LEGAL_PATHS in server/auth.ts).
//
// Personal details (imprint, controller in the privacy notice) come from .env.public (IMPRESSUM_*),
// never from the repo. Without them the pages carry MISSING_IMPRINT and `npm run deploy` refuses to
// upload the public edition. The texts are a careful description of what the app does, not legal advice:
// docs/veroeffentlichen.md says what the owner has to check.
//
// The website (website/, Quarto) gets the same imprint and privacy notice through websitePages(), in
// the website's dark look, written by website/postrender.ts.

import { featuresFor, type Edition } from '../src/edition.ts'
import type { PackageLicense } from './licenses.ts'
import { escapeHtml, LOGO_HTML, pageHead } from './pageShell.ts'

/** Full license texts served next to the pages (public/licenses/, foliate-js) */
export const LICENSE_FILES = {
  gpl2: '/licenses/GPL-2.0.txt',
  apache2: '/licenses/Apache-2.0.txt',
  zipjs: '/licenses/zip.js.txt',
  fflate: '/licenses/fflate.txt',
  foliate: '/foliate-js/LICENSE',
  cmaps: '/foliate-js/vendor/pdfjs/cmaps/LICENSE',
  foxit: '/foliate-js/vendor/pdfjs/standard_fonts/LICENSE_FOXIT',
  liberation: '/foliate-js/vendor/pdfjs/standard_fonts/LICENSE_LIBERATION',
  thirdParty: '/third-party-licenses.txt',
} as const

/** Reachable without a login in the private edition (server/auth.ts) */
export const LEGAL_PATHS: readonly string[] = ['/datenschutz', '/impressum', '/lizenzen', ...Object.values(LICENSE_FILES)]

/** Marks a page whose personal details are missing; scripts/deploy.mjs looks for it. */
export const MISSING_IMPRINT = 'data-missing="impressum"'

/** Change it with the content of the privacy notice. */
export const PRIVACY_UPDATED = 'Januar 2027'

export interface Imprint {
  name: string
  address: string[]
  email: string
  /** further lines (e.g. "Grundlegende Richtung: …") */
  extra: string[]
}

export interface SiteInfo {
  edition: Edition
  imprint: Imprint
  /** public repository, for the source of the app and of the dictionary conversion */
  sourceUrl?: string
  /** copyright line of the app's MIT license (LICENSE) */
  copyright: string
  /** from public/dict/en-de/index.json */
  dictionary?: { source: string; license: string }
  /** npm packages in the app bundle (server/licenses.ts) */
  packages: PackageLicense[]
}

/** IMPRESSUM_* from .env.public; ADDRESS and EXTRA take several lines separated by "|". */
export function imprintFromEnv(env: Record<string, string | undefined>): Imprint {
  const lines = (v?: string) =>
    (v ?? '')
      .split(/\s*\|\s*|\n/)
      .map(s => s.trim())
      .filter(Boolean)
  return {
    name: env.IMPRESSUM_NAME?.trim() ?? '',
    address: lines(env.IMPRESSUM_ADDRESS),
    email: env.IMPRESSUM_EMAIL?.trim() ?? '',
    extra: lines(env.IMPRESSUM_EXTRA),
  }
}

export const imprintComplete = (i: Imprint) => !!(i.name && i.address.length && i.email)

/** "git@github.com:user/repo.git" or "https://github.com/user/repo.git" → "https://github.com/user/repo" */
export function repoWebUrl(remote: string | undefined): string | undefined {
  const r = remote?.trim()
  if (!r) return undefined
  const ssh = r.match(/^[\w.-]+@([\w.-]+):(.+?)(\.git)?$/)
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`
  const https = r.match(/^https?:\/\/(?:[^@/]+@)?(.+?)(\.git)?$/)
  return https ? `https://${https[1]}` : undefined
}

const STYLE = `
  body { place-items: start center; }
  main { max-width: 680px; padding: 24px 0; }
  article { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 24px; overflow-wrap: anywhere; }
  h1 { font-size: 1.25rem; margin: 0 0 12px; }
  h2 { font-size: 1rem; margin: 20px 0 4px; }
  p, li { color: var(--muted); }
  p { margin: 0 0 8px; }
  ul { margin: 0 0 8px; padding-left: 1.2em; }
  li { margin: 2px 0; }
  a { color: var(--accent); }
  strong { color: var(--text); }
  .missing { color: var(--danger); font-weight: 600; }
  .legal { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 18px; margin: 16px 0 0; font-size: .9rem; }`

const a = (href: string, text: string) => `<a href="${escapeHtml(href)}">${escapeHtml(text)}</a>`

/**
 * Every character as an HTML entity: browsers show and open the address as usual, simple address
 * harvesters that search the HTML for "name@domain" find nothing. It also keeps Cloudflare's e-mail
 * obfuscation away, which would replace the address with a script the legal pages' CSP forbids.
 */
const entities = (s: string) => [...s].map(c => `&#${c.codePointAt(0)};`).join('')
export const emailLink = (email: string) => `<a href="${entities(`mailto:${email}`)}">${entities(email)}</a>`

function page(info: SiteInfo, title: string, body: string): string {
  const links = [
    a('/', 'Zur App'),
    a('/datenschutz', 'Datenschutz'),
    ...(featuresFor(info.edition).imprint ? [a('/impressum', 'Impressum')] : []),
    a('/lizenzen', 'Lizenzen'),
  ]
  return shell(title, body, links, STYLE, info.edition === 'public')
}

function shell(title: string, body: string, links: string[], style: string, index: boolean): string {
  return `${pageHead(title, style, { index })}
<body>
<main>
${LOGO_HTML}
<article>
  <h1>${escapeHtml(title)}</h1>
${body}
</article>
<nav class="legal" aria-label="Rechtliches">${links.join('\n')}</nav>
</main>
</body>
</html>
`
}

function missing(): string {
  return `  <p class="missing" ${MISSING_IMPRINT}>Angaben fehlen: IMPRESSUM_NAME, IMPRESSUM_ADDRESS und IMPRESSUM_EMAIL in .env.public eintragen (docs/veroeffentlichen.md).</p>`
}

/** Name, address and e-mail as a paragraph, or the missing marker */
function contact(i: Imprint): string {
  if (!imprintComplete(i)) return missing()
  return `  <p><strong>${escapeHtml(i.name)}</strong><br>${i.address.map(escapeHtml).join('<br>')}<br>E-Mail: ${emailLink(i.email)}</p>`
}

const GEMINI_DATA = `Bist du im EWR, in der Schweiz oder in Großbritannien, verwendet Google diese Daten laut seinen Gemini-Bedingungen auch im kostenlosen Kontingent nicht zur Verbesserung seiner Dienste; anderswo darf es das. Es gelten die Bedingungen der Gemini API.`

/** src/drive/redirectLogin.ts */
const APPLE_LOGIN =
  'Auf iPad und iPhone wechselt die App zum Anmelden auf die Seite von Google und danach zurück. Dafür merkt sie sich bis zur Rückkehr einen Zufallswert auf deinem Gerät.'

/** The owner's instance: the text it always had (password, server key, folder sync). */
function privatePrivacy(): string {
  return `  <p>Blatt-Reader ist eine private, nicht kommerzielle App zum Lesen und Vokabellernen. Sie zeigt keine Werbung und nutzt kein Tracking und keine Analyse-Dienste.</p>

  <h2>Auf deinem Gerät</h2>
  <p>Bücher, Vokabeln, Markierungen, Lernstand und Einstellungen liegen nur im Speicher deines Browsers. Sie werden nicht auf einen Server dieser App hochgeladen.</p>

  <h2>Übersetzung (DeepL)</h2>
  <p>Wenn du eine Übersetzung abrufst, gehen das Wort bzw. die markierte Passage und der Satz drumherum über eine Funktion dieser App an DeepL. Gespeichert wird dabei nichts.</p>

  <h2>Live-KI (Google Gemini, optional)</h2>
  <p>Nur wenn du in den Einstellungen einen eigenen Gemini-Key einträgst und „Mit Gemini anreichern“ wählst: Die ausgewählten Wörter samt Satz und Buchtitel gehen direkt von deinem Browser an Google. Mit Gemini-Key kann außerdem Gemini übersetzen: wenn du es beim Nachschlagen wählst, in den Einstellungen bevorzugst oder das Kontingent von DeepL aufgebraucht ist. Dann gehen das Wort bzw. die markierte Passage und der Satz drumherum direkt an Google. Der Key bleibt auf deinem Gerät. ${GEMINI_DATA}</p>

  <h2>Google Drive (optional)</h2>
  <p>Nur wenn du „Mit Google verbinden“ wählst:</p>
  <ul>
    <li>Die App liest Bücher aus den Drive-Ordnern, die du auswählst, und lädt sie auf dein Gerät. Zum Auswählen zeigt sie dir die Namen deiner Ordner (und der für dich freigegebenen) an; diese Liste entsteht nur in deinem Browser.</li>
    <li>Sie legt in deinem Drive einen eigenen Ordner an und speichert dort eine Datei mit deinen Vokabeln und deinem Lernstand, damit deine Geräte denselben Stand haben.</li>
    <li>Der Zugriff läuft direkt zwischen deinem Browser und Google. Kein Server dieser App sieht deine Drive-Daten oder dein Google-Token.</li>
    <li>Googles Anmeldeskript lädt die App erst dann. Danach lädt sie es auf diesem Gerät schon vorher, damit sich das Anmeldefenster sofort öffnet; nach „Trennen“ nicht mehr. ${APPLE_LOGIN}</li>
    <li>Daten aus Google werden nur für diese Funktionen verwendet, nicht weitergegeben und nicht für Werbung genutzt.</li>
    <li>Den Zugriff kannst du jederzeit unter myaccount.google.com → Sicherheit → Drittanbieter-Apps entziehen.</li>
  </ul>

  <h2>Anmeldung und Betrieb</h2>
  <p>Ein Cookie hält dich angemeldet. Gegen das Erraten des Passworts wird die IP-Adresse nach einem Fehlversuch höchstens eine Stunde lang gespeichert. Die App läuft auf Cloudflare Pages; Cloudflare verarbeitet dabei technisch nötige Verbindungsdaten.</p>

  <h2>Fragen</h2>
  <p>An die Person, die dir den Zugang zur App gegeben hat.</p>`
}

/** For everyone: own keys, no login, no server-side data. */
function publicPrivacy(info: SiteInfo): string {
  return `  <p>Kurz gesagt: Deine Bücher und Vokabeln bleiben auf deinem Gerät. Es gibt kein Konto, keine Werbung, kein Tracking und keine Analyse-Dienste. Daten verlassen dein Gerät nur, wenn du eine Funktion nutzt, die dafür einen fremden Dienst braucht, und nur an diesen Dienst.</p>

  <h2>Verantwortlich</h2>
${contact(info.imprint)}

  <h2>Auf deinem Gerät</h2>
  <p>Bücher, Vokabeln, Markierungen, Lernstand, Einstellungen und deine Keys liegen im Speicher deines Browsers. Sie werden nicht auf einen Server dieser App hochgeladen. Cookies setzt die App keine. Löschen kannst du alles, indem du die App deinstallierst oder die Websitedaten im Browser löschst; vorher lässt sich eine Sicherung herunterladen (Einstellungen → Daten).</p>

  <h2>Hosting (Cloudflare)</h2>
  <p>Die App und ihre Website werden über Cloudflare Pages ausgeliefert (Cloudflare, Inc., USA). Dabei verarbeitet Cloudflare technisch nötige Verbindungsdaten wie IP-Adresse, Zeitpunkt und abgerufene Adresse, um die Seiten auszuliefern und vor Missbrauch zu schützen. Wir werten keine Zugriffsprotokolle aus. Auch das Offline-Wörterbuch lädt die App in Teilen von dort; nachgeschlagen wird auf deinem Gerät. Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren, funktionierenden Betrieb (Art. 6 Abs. 1 lit. f DSGVO).</p>

  <h2>Website</h2>
  <p>Die Startseite mit der Beschreibung und dem QR-Code setzt keine Cookies und lädt nichts von fremden Servern, auch die Schrift kommt vom selben Server. Tracking oder eine Besucherstatistik binden wir nicht ein. Die Demo zum Ausprobieren läuft nur in deinem Browser und speichert nichts, der QR-Code enthält nur die Adresse der App.</p>

  <h2>Übersetzung (DeepL, optional)</h2>
  <p>Nur wenn du einen eigenen DeepL-Key einträgst und eine Übersetzung abrufst: Das Wort bzw. die markierte Passage, der Satz drumherum und dein Key gehen über eine Funktion dieser App bei Cloudflare an DeepL SE (Köln). Die Funktion reicht die Anfrage nur weiter und speichert nichts. Bei DeepL gelten die Bedingungen deines DeepL-Kontos; beim kostenlosen Plan darf DeepL die Texte laut seinen Bedingungen speichern. Rechtsgrundlage ist deine Anfrage (Art. 6 Abs. 1 lit. b DSGVO).</p>

  <h2>Live-KI (Google Gemini, optional)</h2>
  <p>Nur wenn du einen eigenen Gemini-Key einträgst und Wörter mit Gemini anreicherst: Die ausgewählten Wörter samt Satz und Buchtitel gehen direkt von deinem Browser an Google, ohne Server dieser App dazwischen. Mit Gemini-Key kann außerdem Gemini übersetzen: wenn du es beim Nachschlagen wählst, in den Einstellungen bevorzugst, keinen DeepL-Key eingetragen hast oder dessen Kontingent aufgebraucht ist. Dann gehen das Wort bzw. die markierte Passage und der Satz drumherum ebenso direkt an Google. ${GEMINI_DATA} Rechtsgrundlage ist deine Anfrage (Art. 6 Abs. 1 lit. b DSGVO).</p>

  <h2>Google Drive (optional)</h2>
  <p>Nur wenn du in der Bibliothek „Aus Google Drive“ wählst oder in den Einstellungen unter „Google Drive“ den Abgleich einschaltest:</p>
  <ul>
    <li>Du meldest dich in einem Fenster von Google an und wählst in Googles Auswahlfenster die Bücher aus. Die App bekommt nur Zugriff auf genau diese Dateien (Berechtigung „drive.file“); den Rest deines Drive sieht sie nicht.</li>
    <li>Sie lädt die gewählten Dateien direkt von Google auf dein Gerät und speichert sie dort wie ein Buch, das du vom Gerät öffnest.</li>
    <li>Schaltest du den Abgleich ein, legt sie in deinem Drive einen Ordner „Blatt-Reader“ an und speichert dort eine Datei mit deinen Vokabeln, deinem Lernstand, deinen Markierungen, deinem Lesefortschritt und der Liste der Bücher, die du aus Drive geholt hast (Drive-Kennung und Dateiname). Deine anderen Geräte lesen diese Datei und laden die Bücher aus der Liste ebenfalls herunter. Ordner und Datei kannst du in Drive jederzeit löschen.</li>
    <li>Der Zugriff läuft direkt zwischen deinem Browser und Google. Kein Server dieser App sieht deine Drive-Daten oder dein Google-Token. Das Token gilt etwa eine Stunde und liegt nur auf deinem Gerät; in den Einstellungen unter „Google Drive“ kannst du es vorher widerrufen.</li>
    <li>Googles Skripte für Anmeldung und Auswahlfenster (von accounts.google.com und apis.google.com) lädt die App erst dann, vorher geht keine Anfrage an Google. Danach lädt sie sie auf diesem Gerät schon beim Öffnen der Bibliothek, damit sich Googles Fenster sofort öffnen; nach „Google-Zugriff auf diesem Gerät beenden“ oder „Trennen“ nicht mehr. ${APPLE_LOGIN}</li>
    <li>Daten aus Google werden nur dafür verwendet, nicht weitergegeben und nicht für Werbung genutzt. Die Nutzung hält sich an die Google API Services User Data Policy, einschließlich der Regeln zur eingeschränkten Nutzung (Limited Use).</li>
  </ul>
  <p>Bei Google gelten dessen Datenschutzbestimmungen (Google Ireland Limited). Rechtsgrundlage ist deine Anfrage (Art. 6 Abs. 1 lit. b DSGVO).</p>

  <h2>Anreichern per Copy-Paste</h2>
  <p>Kopierst du die Anfrage der App in einen Chat-Dienst wie claude.ai oder ChatGPT, tust du das selbst; dort gelten die Bedingungen dieses Dienstes. Die App überträgt dabei nichts.</p>

  <h2>Deine Rechte</h2>
  <p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15 bis 21 DSGVO). Weil die App keine Daten über dich auf einem Server speichert, liegt fast alles nur bei dir. Für Fragen genügt eine E-Mail an die oben genannte Adresse. Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, etwa in dem EU-Staat, in dem du wohnst.</p>

  <p>Stand: ${PRIVACY_UPDATED}</p>`
}

export function privacyPage(info: SiteInfo): string {
  return page(info, 'Datenschutz', info.edition === 'public' ? publicPrivacy(info) : privatePrivacy())
}

function imprintBody(info: SiteInfo): string {
  const i = info.imprint
  return [
    '  <h2>Medieninhaber und Betreiber</h2>',
    contact(i),
    ...i.extra.map(line => `  <p>${escapeHtml(line)}</p>`),
    '  <h2>Über die App</h2>',
    '  <p>Kostenlose, nicht kommerzielle Web-App zum Englischlernen beim Lesen. Ohne Werbung und ohne Tracking.</p>',
    ...(info.sourceUrl ? [`  <p>Quellcode (MIT-Lizenz): ${a(info.sourceUrl, info.sourceUrl)}</p>`] : []),
  ].join('\n')
}

export function imprintPage(info: SiteInfo): string {
  return page(info, 'Impressum', imprintBody(info))
}

/** link to a file of the repository, where the host's URL scheme is known (GitHub, GitLab, Codeberg) */
function sourceFile(info: SiteInfo, path: string): string {
  const url = info.sourceUrl
  if (url && /^https:\/\/(github\.com|gitlab\.com|codeberg\.org)\//.test(url)) return a(`${url}/blob/main/${path}`, path)
  return `<code>${escapeHtml(path)}</code>`
}

export function licensesPage(info: SiteInfo): string {
  const dict = info.dictionary
  const packages = info.packages
    .map(p => {
      const name = p.homepage ? a(p.homepage, p.name) : escapeHtml(p.name)
      return `    <li>${name} ${escapeHtml(p.version)}: ${escapeHtml(p.license)}</li>`
    })
    .join('\n')
  const body = `  <h2>Blatt-Reader</h2>
  <p>Der Code der App steht unter der MIT-Lizenz, ${escapeHtml(info.copyright)}.${info.sourceUrl ? ` Quellcode: ${a(info.sourceUrl, info.sourceUrl)}` : ''}</p>

  <h2>Offline-Wörterbuch: Ding</h2>
  <p>${dict ? escapeHtml(dict.source) : 'Ding, Frank Richter, TU Chemnitz'}. Lizenz: GNU General Public License, Version 2 oder (nach deiner Wahl) jede spätere Version (${a(LICENSE_FILES.gpl2, 'Lizenztext')}).</p>
  <p>Die App enthält eine umgewandelte Fassung: nach englischen Stichwörtern geordnet, gekürzt (Wendungen bis fünf Wörter, je Stichwort höchstens acht Übersetzungen) und in JSON-Dateien aufgeteilt. Auch sie steht unter der GPL. Das Original gibt es bei der TU Chemnitz (${a('https://dict.tu-chemnitz.de/', 'dict.tu-chemnitz.de')}), die Umwandlung macht ${sourceFile(info, 'scripts/build-dictionary.mjs')} im Quellcode der App.</p>

  <h2>EPUB und PDF anzeigen</h2>
  <ul>
    <li>${a('https://github.com/johnfactotum/foliate-js', 'foliate-js')}, John Factotum: MIT (${a(LICENSE_FILES.foliate, 'Lizenztext')})</li>
    <li>${a('https://mozilla.github.io/pdf.js/', 'PDF.js')}, Mozilla Foundation: Apache License 2.0 (${a(LICENSE_FILES.apache2, 'Lizenztext')}); dazu Zeichensatztabellen von Adobe (${a(LICENSE_FILES.cmaps, 'Lizenz')}) und Schriften von Foxit (${a(LICENSE_FILES.foxit, 'Lizenz')}) und Liberation (SIL Open Font License, ${a(LICENSE_FILES.liberation, 'Lizenz')})</li>
    <li>${a('https://github.com/gildas-lormeau/zip.js', 'zip.js')}, Gildas Lormeau: BSD-3-Clause (${a(LICENSE_FILES.zipjs, 'Lizenztext')})</li>
    <li>${a('https://github.com/101arrowz/fflate', 'fflate')}, Arjun Barrett: MIT (${a(LICENSE_FILES.fflate, 'Lizenztext')})</li>
  </ul>

  <h2>Bibliotheken im App-Code</h2>
  <p>Alle Lizenztexte im Wortlaut: ${a(LICENSE_FILES.thirdParty, 'third-party-licenses.txt')}</p>
  <ul>
${packages}
  </ul>`
  return page(info, 'Lizenzen', body)
}

/** file name in the build → content */
export function legalPages(info: SiteInfo): Record<string, string> {
  return {
    'datenschutz.html': privacyPage(info),
    'lizenzen.html': licensesPage(info),
    ...(featuresFor(info.edition).imprint ? { 'impressum.html': imprintPage(info) } : {}),
  }
}

/** The website's dark look (website/assets/style.css): the dark palette of BASE_STYLE, always. */
const WEBSITE_STYLE = `${STYLE}
  :root { --bg: #070b11; --surface: #0f1722; --text: #f6f1e2; --muted: #95a1b0; --line: #1e2b3c; --accent: #f3d97a; --accent-text: #070b11; --danger: #f0958b; --watermark: rgb(230 223 202 / 0.03); color-scheme: dark; }`

/** what the website ships besides its own code (website/prerender.ts copies the font) */
export const WEBSITE_LICENSE_FILES = { inter: '/licenses/Inter-OFL.txt' } as const

/** Website paths (directories, so Quarto's preview serves them as Pages does) → content */
export function websitePages(info: SiteInfo, appUrl: string): Record<string, string> {
  const links = [
    a('/', 'Zur Startseite'),
    a(appUrl, 'Zur App'),
    a('/datenschutz/', 'Datenschutz'),
    a('/impressum/', 'Impressum'),
    a('/lizenzen/', 'Lizenzen'),
  ]
  const page = (title: string, body: string) => shell(title, body, links, WEBSITE_STYLE, true)
  // Pages answers every unknown path with /404.html and status 404 (without it: the start page, status 200)
  const notFound = `  <p>Diese Seite gibt es hier nicht, vielleicht ein Tippfehler in der Adresse.</p>
  <p>${a('/', 'Zur Startseite')} oder gleich ${a(appUrl, 'zur App')}.</p>`
  const licenses = `  <h2>Blatt-Reader</h2>
  <p>Der Code der App und dieser Website steht unter der MIT-Lizenz, ${escapeHtml(info.copyright)}.${info.sourceUrl ? ` Quellcode: ${a(info.sourceUrl, info.sourceUrl)}` : ''}</p>

  <h2>Schrift</h2>
  <p>${a('https://rsms.me/inter/', 'Inter')}, The Inter Project Authors: SIL Open Font License 1.1 (${a(WEBSITE_LICENSE_FILES.inter, 'Lizenztext')}). Die Schrift liegt auf dem Server dieser Website.</p>

  <h2>QR-Code</h2>
  <p>Beim Bauen der Seite erzeugt mit ${a('https://github.com/soldair/node-qrcode', 'node-qrcode')}, Ryan Day: MIT.</p>

  <h2>Die App</h2>
  <p>Wörterbuch, Bibliotheken und ihre Lizenzen: ${a(`${appUrl}lizenzen`, 'Lizenzen der App')}</p>`
  return {
    'datenschutz/index.html': page('Datenschutz', publicPrivacy({ ...info, edition: 'public' })),
    'impressum/index.html': page('Impressum', imprintBody(info)),
    'lizenzen/index.html': page('Lizenzen', licenses),
    '404.html': shell('Seite nicht gefunden', notFound, links, WEBSITE_STYLE, false),
  }
}
