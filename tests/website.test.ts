import { readFileSync } from 'node:fs'
import QRCode from 'qrcode'
import { describe, expect, it } from 'vitest'
import { createHash } from 'node:crypto'
import { imprintFromEnv, repoWebUrl as appRepoWebUrl, websitePages, type SiteInfo } from '../server/pages.ts'
import { createTwoFingerTap, nextMode, parseSenses, sentenceAround, splitAt, visitorDevice } from '../website/assets/demo-lib.js'
import { qrSvg } from '../website/qr.ts'
import {
  appUrlFrom,
  displayHost,
  headersFile,
  headMeta,
  OG_IMAGE,
  pageTextFrom,
  repoWebUrl,
  robotsTxt,
  siteVariables,
  sitemapXml,
  styleHashes,
  variablesYaml,
} from '../website/site.ts'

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
  it('reads the repository address with the function of the app', () => {
    expect(repoWebUrl).toBe(appRepoWebUrl)
  })
})

describe('website: install tab for the device', () => {
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15'
  it('knows an iPad that calls itself a Mac by its touch screen', () => {
    expect(visitorDevice({ userAgent: MAC, maxTouchPoints: 5 })).toBe('ios')
    expect(visitorDevice({ userAgent: MAC, maxTouchPoints: 0 })).toBe('desktop')
    expect(visitorDevice({ userAgent: MAC })).toBe('desktop')
  })
  it('knows iPhone, Android and computers', () => {
    expect(visitorDevice({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X)', maxTouchPoints: 5 })).toBe('ios')
    expect(visitorDevice({ userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8)', maxTouchPoints: 5 })).toBe('android')
    expect(visitorDevice({ userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', maxTouchPoints: 10 })).toBe('desktop')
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

describe('website: reader modes in the demo', () => {
  // [Lesen]{.mode mode="read" icon="read" hint="…"} in index.qmd
  const modes = [...qmd.matchAll(/\[([^\]]+)\]\{\.mode ([^}]*)\}/g)].map(m => ({
    label: m[1]!,
    attrs: Object.fromEntries([...m[2]!.matchAll(/(\w+)="([^"]*)"/g)].map(a => [a[1], a[2]])),
  }))
  const css = readFileSync(new URL('../website/assets/style.css', import.meta.url), 'utf8')

  it('names the three modes of the app, in its order, each with a symbol and a hint', () => {
    expect(modes.map(m => m.attrs.mode)).toEqual(['read', 'translate', 'mark'])
    expect(modes.map(m => m.label)).toEqual(['Lesen', 'Übersetzen', 'Markieren'])
    for (const { label, attrs } of modes) {
      expect(attrs.hint, label).toBeTruthy()
      expect(css, label).toContain(`[data-icon="${attrs.icon}"] { --icon:`)
    }
  })
  it('switches round and round', () => {
    const order = ['read', 'translate', 'mark']
    expect(nextMode(order, 'read')).toBe('translate')
    expect(nextMode(order, 'translate')).toBe('mark')
    expect(nextMode(order, 'mark')).toBe('read')
  })

  const finger = (id: number, x = 100, y = 100) => ({ id, x, y })
  /** two fingers down at t, both up at `up`; `dx` moves the second finger before it lifts */
  const twoFingers = (up: number, dx = 0) => {
    const g = createTwoFingerTap()
    g.start({ touches: 1, points: [finger(1)], t: 0 })
    g.start({ touches: 2, points: [finger(2, 200)], t: 20 })
    if (dx) g.move({ touches: 2, points: [finger(2, 200 + dx)], t: up / 2 })
    expect(g.end({ touches: 1, points: [finger(1)], t: up - 10 })).toBe(false)
    return { g, tap: g.end({ touches: 0, points: [finger(2, 200 + dx)], t: up }) }
  }

  it('detects a short two-finger tap, and ignores the clicks of its fingers just after it', () => {
    const { g, tap } = twoFingers(200)
    expect(tap).toBe(true)
    expect(g.multi(300)).toBe(true)
    expect(g.multi(1000)).toBe(false)
  })
  it('a long press, a moving finger, one or three fingers are no two-finger tap', () => {
    expect(twoFingers(600).tap).toBe(false)
    expect(twoFingers(200, 40).tap).toBe(false)

    const one = createTwoFingerTap()
    one.start({ touches: 1, points: [finger(1)], t: 0 })
    expect(one.end({ touches: 0, points: [finger(1)], t: 100 })).toBe(false)
    expect(one.multi(150)).toBe(false)

    const three = createTwoFingerTap()
    three.start({ touches: 3, points: [finger(1), finger(2, 150), finger(3, 200)], t: 0 })
    expect(three.end({ touches: 0, points: [finger(1), finger(2, 150), finger(3, 200)], t: 100 })).toBe(false)
  })
})

describe('website: head, search engines, headers', () => {
  const build = { appUrl: 'https://app.example.org/', siteUrl: 'https://example.org/' }

  it('takes title and description from the front matter of index.qmd', () => {
    const text = pageTextFrom(qmd)
    expect(text.title).toMatch(/^Blatt-Reader/)
    expect(text.description.length).toBeGreaterThan(50)
    expect(() => pageTextFrom('---\ntitle: x\n---')).toThrow(/pagetitle/)
  })

  it('writes canonical address, preview for shared links and JSON-LD, escaped', () => {
    const html = headMeta(build, { title: 'A "B" <C>', description: 'D </script> E' })
    expect(html).toContain('<link rel="canonical" href="https://example.org/">')
    expect(html).toContain('<meta property="og:title" content="A &quot;B&quot; &lt;C&gt;">')
    expect(html).toContain(`<meta property="og:image" content="https://example.org/${OG_IMAGE.path}">`)
    const ld = html.match(/<script type="application\/ld\+json">(.*)<\/script>/)![1]!
    expect(ld).not.toContain('</script')
    expect(JSON.parse(ld)).toMatchObject({ '@type': 'WebApplication', url: build.appUrl, description: 'D </script> E', offers: { price: '0' } })
  })

  it('has the preview picture it announces', () => {
    const jpeg = readFileSync(new URL(`../website/${OG_IMAGE.path}`, import.meta.url))
    expect(jpeg.subarray(0, 2).toString('hex')).toBe('ffd8')
    // SOF0 frame: height and width
    const sof = jpeg.indexOf(Buffer.from([0xff, 0xc0]))
    expect([jpeg.readUInt16BE(sof + 7), jpeg.readUInt16BE(sof + 5)]).toEqual([OG_IMAGE.width, OG_IMAGE.height])
  })

  it('points search engines to the sitemap', () => {
    expect(robotsTxt(build.siteUrl)).toBe('User-agent: *\nAllow: /\n\nSitemap: https://example.org/sitemap.xml\n')
    expect(sitemapXml(build.siteUrl)).toContain('<loc>https://example.org/</loc>')
  })

  it('allows inline styles only by their hash', () => {
    const css = 'body { color: red; }'
    const hash = `'sha256-${createHash('sha256').update(css).digest('base64')}'`
    expect(styleHashes(`<style>${css}</style><p>x</p><style media="x">${css}</style>`)).toEqual([hash, hash])
    const headers = headersFile([hash, hash])
    const csp = headers.match(/Content-Security-Policy: (.*)/)![1]!
    expect(csp).toContain(`style-src 'self' ${hash};`)
    for (const part of ["default-src 'none'", "script-src 'self'", "frame-ancestors 'none'", "img-src 'self' data:"]) expect(csp).toContain(part)
    expect(csp).not.toContain('unsafe-inline')
    expect(headers).toContain('X-Content-Type-Options: nosniff')
  })
})

describe('website: legal pages', () => {
  const info: SiteInfo = {
    edition: 'public',
    imprint: imprintFromEnv({ IMPRESSUM_NAME: 'Erika Muster', IMPRESSUM_ADDRESS: 'Wien | Österreich', IMPRESSUM_EMAIL: 'kontakt@example.org' }),
    sourceUrl: 'https://github.com/example/blatt-reader',
    copyright: 'Copyright (c) 2026 Example',
    packages: [],
  }
  const pages = websitePages(info, 'https://app.example.org/')

  it('has imprint, privacy notice and licenses as directories, and the error page', () => {
    expect(Object.keys(pages).sort()).toEqual(['404.html', 'datenschutz/index.html', 'impressum/index.html', 'lizenzen/index.html'])
    for (const [path, html] of Object.entries(pages)) {
      expect(html).toContain('href="/impressum/"')
      expect(html).toContain('href="https://app.example.org/"')
      if (path !== '404.html') expect(html).not.toContain('noindex')
    }
  })

  it('error page: not for search engines, links to the start and the app, absolute paths only', () => {
    const html = pages['404.html']!
    expect(html).toContain('<meta name="robots" content="noindex">')
    expect(html).toContain('Seite nicht gefunden')
    expect(html).toContain('href="/"')
    // served for any path, e.g. /a/b/c: nothing may be relative
    expect(html).not.toMatch(/(?:href|src)="(?!\/|https:|mailto:|#)/)
  })

  it('names the operator, the e-mail address only as entities', () => {
    for (const path of ['impressum/index.html', 'datenschutz/index.html']) {
      const html = pages[path]!
      expect(html).toContain('Erika Muster')
      expect(html).toContain('Wien<br>Österreich')
      expect(html).not.toContain('kontakt@example.org')
      expect(html).not.toContain('mailto:')
      const decoded = html.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
      expect(decoded).toContain('<a href="mailto:kontakt@example.org">kontakt@example.org</a>')
    }
  })

  it('privacy notice covers the website: no cookies, nothing from other servers', () => {
    const html = pages['datenschutz/index.html']!
    expect(html).toContain('<h2>Website</h2>')
    expect(html).toContain('keine Cookies')
    expect(html).toContain('lädt nichts von fremden Servern')
  })

  it('licenses name the font and the QR code library', () => {
    const html = pages['lizenzen/index.html']!
    expect(html).toContain('SIL Open Font License 1.1')
    expect(html).toContain('/licenses/Inter-OFL.txt')
    expect(html).toContain('node-qrcode')
    expect(html).toContain('href="https://app.example.org/lizenzen"')
  })
})
