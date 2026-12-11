import { readFileSync } from 'node:fs'
import QRCode from 'qrcode'
import { describe, expect, it } from 'vitest'
import { repoWebUrl as appRepoWebUrl } from '../server/pages.ts'
import { parseSenses, sentenceAround, splitAt } from '../website/assets/demo-lib.js'
import { qrSvg } from '../website/qr.ts'
import { appUrlFrom, displayHost, repoWebUrl, siteVariables, variablesYaml } from '../website/site.ts'

const qmd = readFileSync(new URL('../website/index.qmd', import.meta.url), 'utf8')

describe('website: app address', () => {
  it('normalizes PUBLIC_APP_URL to an absolute URL with a trailing slash', () => {
    expect(appUrlFrom('https://app.example.org')).toBe('https://app.example.org/')
    expect(appUrlFrom(' https://app.example.org/?x=1#y ')).toBe('https://app.example.org/')
    expect(appUrlFrom('https://example.org/app')).toBe('https://example.org/app/')
  })
  it('rejects what is not an http(s) address', () => {
    for (const v of [undefined, '', '  ', 'app.example.org', 'javascript:alert(1)', 'ftp://example.org/']) expect(appUrlFrom(v)).toBeUndefined()
  })
  it('shows the address without protocol and trailing slash', () => {
    expect(displayHost('https://app.example.org/')).toBe('app.example.org')
    expect(displayHost('http://localhost:5180/')).toBe('localhost:5180')
  })
  it('reads the repository address like the app does', () => {
    for (const remote of ['git@github.com:someone/repo.git', 'https://github.com/someone/repo.git', 'https://user@host.org/a/b', '', 'nonsense'])
      expect(repoWebUrl(remote)).toBe(appRepoWebUrl(remote))
  })
})

describe('website: variables for index.qmd', () => {
  it('fills every variable index.qmd uses', () => {
    const vars = siteVariables({ appUrl: 'https://app.example.org/', dictEntries: 392065, sourceUrl: 'https://example.org/src' })
    expect(vars).toEqual({
      app_url: 'https://app.example.org/',
      app_host: 'app.example.org',
      dict_entries: '392.065',
      source_url: 'https://example.org/src',
    })
    const used = new Set([...qmd.matchAll(/\{\{< var (\w+) >\}\}/g)].map(m => m[1]))
    for (const name of used) expect(vars, name).toHaveProperty(name!)
  })
  it('falls back to words and the license page', () => {
    const vars = siteVariables({ appUrl: 'https://app.example.org/' })
    expect(vars.dict_entries).toBe('Hunderttausende')
    expect(vars.source_url).toBe('https://app.example.org/lizenzen')
  })
  it('writes YAML strings that survive quotes and colons', () => {
    expect(variablesYaml({ a: 'x: "y"' })).toContain('a: "x: \\"y\\""\n')
  })
  it('never contains a real address in index.qmd', () => {
    expect(qmd).not.toMatch(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/i)
  })
})

describe('website: QR code', () => {
  const url = 'https://app.example.org/'
  const emblem = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><title>Logo</title><circle r="1"/></svg>'
  const dots = (svg: string) => svg.match(/M[\d.]+ [\d.]+h\.5v\.5h-\.5z/g)?.length ?? 0

  it('labels the code with its address', () => {
    expect(qrSvg(url)).toContain(`aria-label="QR-Code: ${url}"`)
  })
  it('draws one module per dark data cell, minus the finder patterns and the emblem hole', () => {
    const qr = QRCode.create(url, { errorCorrectionLevel: 'H' })
    const n = qr.modules.size
    let dark = 0
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        const finder = (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7)
        if (qr.modules.data[r * n + c] && !finder) dark++
      }
    expect(dots(qrSvg(url))).toBe(dark)
    const withEmblem = dots(qrSvg(url, emblem))
    expect(withEmblem).toBeLessThan(dark)
    // level H corrects 30 %; the hole stays far below that
    expect(dark - withEmblem).toBeLessThan(n * n * 0.1)
  })
  it('nests the emblem without its title', () => {
    const svg = qrSvg(url, emblem)
    expect(svg).toContain('<circle r="1"/>')
    expect(svg).not.toContain('<title>Logo</title>')
  })
})

describe('website: demo', () => {
  // [word]{.w pos="…" de="…" senses="…"} in index.qmd
  const words = [...qmd.matchAll(/\[([A-Za-z]+)\]\{\.w ([^}]*)\}/g)].map(m => ({
    word: m[1]!,
    attrs: Object.fromEntries([...m[2]!.matchAll(/(\w+)="([^"]*)"/g)].map(a => [a[1], a[2]])),
  }))

  it('gives every tappable word a part of speech, a meaning and dictionary senses', () => {
    expect(words.length).toBeGreaterThan(5)
    for (const { word, attrs } of words) {
      expect(attrs.pos, word).toBeTruthy()
      expect(attrs.de, word).toBeTruthy()
      expect(parseSenses(attrs.senses).length, word).toBeGreaterThan(0)
    }
  })
  it('finds the sentence around a word, also across line breaks', () => {
    const text = 'It is a truth.\nHowever little known the feelings or views\nof such a man may be, this truth is fixed. The end.'
    const at = text.indexOf('fixed')
    expect(sentenceAround(text, at, at + 5)).toBe('However little known the feelings or views of such a man may be, this truth is fixed.')
    expect(sentenceAround(text, 0, 2)).toBe('It is a truth.')
  })
  it('splits only at whole words', () => {
    expect(splitAt('a want of wants', 'want')).toEqual(['a ', 'want', ' of wants'])
    expect(splitAt('no match', 'want')).toEqual(['no match', '', ''])
  })
  it('reads senses separated by semicolons', () => {
    expect(parseSenses('Glück; Vermögen, Reichtum ;; Schicksal')).toEqual(['Glück', 'Vermögen, Reichtum', 'Schicksal'])
    expect(parseSenses(undefined)).toEqual([])
  })
})
