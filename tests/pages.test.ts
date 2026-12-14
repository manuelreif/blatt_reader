import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import {
  imprintComplete,
  imprintFromEnv,
  imprintPage,
  LEGAL_PATHS,
  legalPages,
  licensesPage,
  MISSING_IMPRINT,
  privacyPage,
  repoWebUrl,
  type SiteInfo,
} from '../server/pages'

const imprint = imprintFromEnv({
  IMPRESSUM_NAME: 'Erika <Muster>',
  IMPRESSUM_ADDRESS: 'Beispielgasse 1 | 1010 Wien',
  IMPRESSUM_EMAIL: 'hallo@example.org',
  IMPRESSUM_EXTRA: 'Grundlegende Richtung: Lernhilfe',
})

const info = (edition: SiteInfo['edition'], overrides: Partial<SiteInfo> = {}): SiteInfo => ({
  edition,
  imprint,
  sourceUrl: 'https://github.com/example/blatt-reader',
  copyright: 'Copyright (c) 2026 Example',
  dictionary: { source: 'Ding de-en 1.9, Frank Richter, TU Chemnitz', license: 'GPL-2.0-or-later' },
  packages: [{ name: 'react', version: '19.0.0', license: 'MIT', text: 'MIT …', homepage: 'https://react.dev/' }],
  ...overrides,
})

describe('legal pages', () => {
  it('reads the imprint from .env.public, several lines separated by |', () => {
    expect(imprint).toEqual({
      name: 'Erika <Muster>',
      address: ['Beispielgasse 1', '1010 Wien'],
      email: 'hallo@example.org',
      extra: ['Grundlegende Richtung: Lernhilfe'],
    })
    expect(imprintComplete(imprint)).toBe(true)
    expect(imprintComplete(imprintFromEnv({ IMPRESSUM_NAME: 'X' }))).toBe(false)
  })

  it('finds the web address of the repository', () => {
    expect(repoWebUrl('git@github.com:someone/blatt_reader.git\n')).toBe('https://github.com/someone/blatt_reader')
    expect(repoWebUrl('https://github.com/someone/blatt_reader.git')).toBe('https://github.com/someone/blatt_reader')
    expect(repoWebUrl('https://token@codeberg.org/x/y')).toBe('https://codeberg.org/x/y')
    expect(repoWebUrl('')).toBeUndefined()
  })

  it('public: imprint and privacy name the operator, escaped', () => {
    const pages = legalPages(info('public'))
    expect(Object.keys(pages).sort()).toEqual(['datenschutz.html', 'impressum.html', 'lizenzen.html'])
    for (const html of [pages['impressum.html'], pages['datenschutz.html']]) {
      expect(html).toContain('Erika &lt;Muster&gt;')
      expect(html).toContain('Beispielgasse 1<br>1010 Wien')
      // e-mail as entities only (server/pages.ts emailLink)
      expect(html).not.toContain('hallo@example.org')
      expect(html.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))).toContain('href="mailto:hallo@example.org"')
      expect(html).not.toContain(MISSING_IMPRINT)
      expect(html).not.toContain('noindex')
      expect(html).toContain('href="/impressum"')
    }
    expect(pages['impressum.html']).toContain('Grundlegende Richtung: Lernhilfe')
  })

  it('public privacy notice: what leaves the device, and to whom', () => {
    const html = privacyPage(info('public'))
    for (const part of ['Cloudflare', 'DeepL SE', 'Gemini', 'claude.ai', 'Art. 6 Abs. 1 lit. f', 'Art. 15 bis 21', 'Cookies setzt die App keine'])
      expect(html).toContain(part)
    // Google Drive through the picker: only the picked files; Google requires the Limited Use statement
    for (const part of ['Aus Google Drive', 'drive.file', 'Limited Use', 'widerrufen']) expect(html).toContain(part)
    // the optional sync between devices: the app's own folder and what the file holds
    for (const part of ['den Abgleich einschaltest', 'Ordner „Blatt-Reader“', 'Liste der Bücher']) expect(html).toContain(part)
    // no login, no password, no folder sync in the public edition
    expect(html).not.toContain('Passwort')
    expect(html).not.toContain('Drive-Ordnern')
  })

  it('marks missing personal details, so the deploy refuses', () => {
    const deploy = readFileSync(new URL('../scripts/deploy.mjs', import.meta.url), 'utf8')
    expect(deploy).toContain(`const MISSING_IMPRINT = '${MISSING_IMPRINT}'`)
    const empty = info('public', { imprint: imprintFromEnv({}) })
    expect(imprintPage(empty)).toContain(MISSING_IMPRINT)
    expect(privacyPage(empty)).toContain(MISSING_IMPRINT)
  })

  it('private: the old privacy notice, no imprint, not indexed', () => {
    const pages = legalPages(info('private', { imprint: imprintFromEnv({}) }))
    expect(Object.keys(pages).sort()).toEqual(['datenschutz.html', 'lizenzen.html'])
    expect(pages['datenschutz.html']).toContain('Ein Cookie hält dich angemeldet')
    expect(pages['datenschutz.html']).toContain('Drive-Ordnern')
    expect(pages['datenschutz.html']).toContain('noindex')
    expect(pages['datenschutz.html']).not.toContain(MISSING_IMPRINT)
    expect(pages['datenschutz.html']).not.toContain('href="/impressum"')
  })

  it('licenses: app, GPL dictionary with its source, foliate-js and the bundled packages', () => {
    const html = licensesPage(info('public'))
    expect(html).toContain('MIT-Lizenz, Copyright (c) 2026 Example')
    expect(html).toContain('Ding de-en 1.9')
    expect(html).toContain('href="/licenses/GPL-2.0.txt"')
    expect(html).toContain('href="https://github.com/example/blatt-reader/blob/main/scripts/build-dictionary.mjs"')
    expect(html).toContain('href="https://dict.tu-chemnitz.de/"')
    for (const file of ['/foliate-js/LICENSE', '/licenses/Apache-2.0.txt', '/licenses/zip.js.txt', '/licenses/fflate.txt', '/third-party-licenses.txt'])
      expect(html).toContain(`href="${file}"`)
    expect(html).toContain('<a href="https://react.dev/">react</a> 19.0.0: MIT')
    // without a known host the script is named, not linked
    expect(licensesPage(info('public', { sourceUrl: undefined }))).toContain('<code>scripts/build-dictionary.mjs</code>')
  })

  it('every license text it links is served without a login', () => {
    const html = licensesPage(info('private'))
    const local = [...html.matchAll(/<a href="(\/[^"]*)"/g)].map(m => m[1]).filter(h => h !== '/' && h !== '/datenschutz')
    for (const path of local) expect(LEGAL_PATHS, path).toContain(path)
  })
})
