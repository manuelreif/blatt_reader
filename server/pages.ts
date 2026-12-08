// The legal pages: privacy notice, imprint (public edition only) and licenses. Rendered once at build
// time into static files (vite.config.ts, plugin `legal-pages`), so the public edition serves them
// without a Function call; the dev and preview server serve the same output. The private edition's
// password gate lets them through (LEGAL_PATHS in server/auth.ts).
//
// Personal details (imprint, controller in the privacy notice) come from .env.public (IMPRESSUM_*),
// never from the repo. Without them the pages carry MISSING_IMPRINT and `npm run deploy` refuses to
// upload the public edition. The texts are a careful description of what the app does, not legal advice:
// docs/veroeffentlichen.md says what the owner has to check.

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
export const PRIVACY_UPDATED = 'Dezember 2026'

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

function page(info: SiteInfo, title: string, body: string): string {
  const links = [
    a('/', 'Zur App'),
    a('/datenschutz', 'Datenschutz'),
    ...(featuresFor(info.edition).imprint ? [a('/impressum', 'Impressum')] : []),
    a('/lizenzen', 'Lizenzen'),
  ]
  return `${pageHead(title, STYLE, { index: info.edition === 'public' })}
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
  return `  <p><strong>${escapeHtml(i.name)}</strong><br>${i.address.map(escapeHtml).join('<br>')}<br>E-Mail: ${a(`mailto:${i.email}`, i.email)}</p>`
}

const GEMINI_DATA = `Bist du im EWR, in der Schweiz oder in Großbritannien, verwendet Google diese Daten laut seinen Gemini-Bedingungen auch im kostenlosen Kontingent nicht zur Verbesserung seiner Dienste; anderswo darf es das. Es gelten die Bedingungen der Gemini API.`

/** The owner's instance: the text it always had (password, server key, folder sync). */
function privatePrivacy(): string {
  return `  <p>Blatt-Reader ist eine private, nicht kommerzielle App zum Lesen und Vokabellernen. Sie zeigt keine Werbung und nutzt kein Tracking und keine Analyse-Dienste.</p>

  <h2>Auf deinem Gerät</h2>
  <p>Bücher, Vokabeln, Markierungen, Lernstand und Einstellungen liegen nur im Speicher deines Browsers. Sie werden nicht auf einen Server dieser App hochgeladen.</p>

  <h2>Übersetzung (DeepL)</h2>
  <p>Wenn du eine Übersetzung abrufst, gehen das Wort bzw. die markierte Passage und der Satz drumherum über eine Funktion dieser App an DeepL. Gespeichert wird dabei nichts.</p>

  <h2>Live-KI (Google Gemini, optional)</h2>
  <p>Nur wenn du in den Einstellungen einen eigenen Gemini-Key einträgst und „Mit Gemini anreichern“ wählst: Die ausgewählten Wörter samt Satz und Buchtitel gehen direkt von deinem Browser an Google. Der Key bleibt auf deinem Gerät. ${GEMINI_DATA}</p>

  <h2>Google Drive (optional)</h2>
  <p>Nur wenn du „Mit Google verbinden“ wählst:</p>
  <ul>
    <li>Die App liest Bücher aus den Drive-Ordnern, die du auswählst, und lädt sie auf dein Gerät. Zum Auswählen zeigt sie dir die Namen deiner Ordner (und der für dich freigegebenen) an; diese Liste entsteht nur in deinem Browser.</li>
    <li>Sie legt in deinem Drive einen eigenen Ordner an und speichert dort eine Datei mit deinen Vokabeln und deinem Lernstand, damit deine Geräte denselben Stand haben.</li>
    <li>Der Zugriff läuft direkt zwischen deinem Browser und Google. Kein Server dieser App sieht deine Drive-Daten oder dein Google-Token.</li>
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
  <p>Die App wird über Cloudflare Pages ausgeliefert (Cloudflare, Inc., USA). Dabei verarbeitet Cloudflare technisch nötige Verbindungsdaten wie IP-Adresse, Zeitpunkt und abgerufene Adresse, um die Seiten auszuliefern und vor Missbrauch zu schützen. Wir werten keine Zugriffsprotokolle aus. Auch das Offline-Wörterbuch lädt die App in Teilen von dort; nachgeschlagen wird auf deinem Gerät. Rechtsgrundlage ist unser berechtigtes Interesse an einem sicheren, funktionierenden Betrieb (Art. 6 Abs. 1 lit. f DSGVO).</p>

  <h2>Übersetzung (DeepL, optional)</h2>
  <p>Nur wenn du einen eigenen DeepL-Key einträgst und eine Übersetzung abrufst: Das Wort bzw. die markierte Passage, der Satz drumherum und dein Key gehen über eine Funktion dieser App bei Cloudflare an DeepL SE (Köln). Die Funktion reicht die Anfrage nur weiter und speichert nichts. Bei DeepL gelten die Bedingungen deines DeepL-Kontos; beim kostenlosen Plan darf DeepL die Texte laut seinen Bedingungen speichern. Rechtsgrundlage ist deine Anfrage (Art. 6 Abs. 1 lit. b DSGVO).</p>

  <h2>Live-KI (Google Gemini, optional)</h2>
  <p>Nur wenn du einen eigenen Gemini-Key einträgst und Wörter mit Gemini anreicherst: Die ausgewählten Wörter samt Satz und Buchtitel gehen direkt von deinem Browser an Google, ohne Server dieser App dazwischen. ${GEMINI_DATA} Rechtsgrundlage ist deine Anfrage (Art. 6 Abs. 1 lit. b DSGVO).</p>

  <h2>Anreichern per Copy-Paste</h2>
  <p>Kopierst du die Anfrage der App in einen Chat-Dienst wie claude.ai oder ChatGPT, tust du das selbst; dort gelten die Bedingungen dieses Dienstes. Die App überträgt dabei nichts.</p>

  <h2>Deine Rechte</h2>
  <p>Du hast das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung, Datenübertragbarkeit und Widerspruch (Art. 15 bis 21 DSGVO). Weil die App keine Daten über dich auf einem Server speichert, liegt fast alles nur bei dir. Für Fragen genügt eine E-Mail an die oben genannte Adresse. Du kannst dich außerdem bei einer Datenschutz-Aufsichtsbehörde beschweren, etwa in dem EU-Staat, in dem du wohnst.</p>

  <p>Stand: ${PRIVACY_UPDATED}</p>`
}

export function privacyPage(info: SiteInfo): string {
  return page(info, 'Datenschutz', info.edition === 'public' ? publicPrivacy(info) : privatePrivacy())
}

export function imprintPage(info: SiteInfo): string {
  const i = info.imprint
  const body = [
    '  <h2>Medieninhaber und Betreiber</h2>',
    contact(i),
    ...i.extra.map(line => `  <p>${escapeHtml(line)}</p>`),
    '  <h2>Über die App</h2>',
    '  <p>Kostenlose, nicht kommerzielle Web-App zum Englischlernen beim Lesen. Ohne Werbung und ohne Tracking.</p>',
    ...(info.sourceUrl ? [`  <p>Quellcode (MIT-Lizenz): ${a(info.sourceUrl, info.sourceUrl)}</p>`] : []),
  ]
  return page(info, 'Impressum', body.join('\n'))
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
