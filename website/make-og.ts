// `npm run og:website`: the preview picture for shared links (Open Graph, 1200×630) → assets/og.jpg.
// Run it again after changing the headline in index.qmd or the app screenshot (npm run screenshots).
// The picture is committed: the website build itself needs no browser. It shows no address, so it
// can stay in the public repo.
import { chromium } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { OG_IMAGE } from './site.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const repo = fileURLToPath(new URL('..', import.meta.url))
const dataUrl = (file: string, type: string) => `data:${type};base64,${readFileSync(file).toString('base64')}`

const qmd = readFileSync(here + 'index.qmd', 'utf8')
const headline = qmd.match(/^# (.+)$/m)?.[1]
if (!headline) throw new Error('index.qmd: keine Hauptüberschrift (# …) gefunden')

const font = dataUrl(repo + 'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', 'font/woff2')
const icon = dataUrl(repo + 'public/icon.svg', 'image/svg+xml')
const shot = dataUrl(repo + 'public/screenshots/narrow-1.jpg', 'image/jpeg')
const esc = (s: string) => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!)

// colours and shapes as in assets/style.css (backdrop, h1, .pill, .phone)
const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
  @font-face { font-family: Inter; src: url(${font}) format("woff2"); font-weight: 100 900; }
  * { box-sizing: border-box; margin: 0; }
  body { width: ${OG_IMAGE.width}px; height: ${OG_IMAGE.height}px; overflow: hidden; position: relative; font-family: Inter, sans-serif;
    color: #f6f1e2; background: #070b11; }
  .bg { position: absolute; inset: 0;
    background: radial-gradient(560px 420px at 12% 8%, rgb(54 92 158 / 0.42), transparent 70%),
      radial-gradient(520px 520px at 84% 40%, rgb(230 223 202 / 0.13), transparent 70%),
      radial-gradient(900px 500px at 50% 110%, rgb(31 51 80 / 0.5), transparent 70%); }
  .bg::after { content: ""; position: absolute; inset: 0; opacity: 0.45;
    background-image: linear-gradient(#1e2b3c 1px, transparent 1px), linear-gradient(90deg, #1e2b3c 1px, transparent 1px);
    background-size: 64px 64px; mask-image: radial-gradient(ellipse 75% 70% at 35% 30%, #000 20%, transparent 75%); }
  .text { position: absolute; left: 72px; top: 64px; width: 720px; }
  .brand { display: flex; align-items: center; gap: 14px; font-size: 26px; font-weight: 650; letter-spacing: -0.02em; }
  .brand img { width: 46px; height: 46px; }
  .pill { display: inline-block; margin-top: 46px; padding: 8px 16px; border-radius: 999px; font-size: 19px; color: #c9d1db;
    background: rgb(230 223 202 / 0.06); box-shadow: 0 0 0 1px #1e2b3c inset; }
  .pill b { color: #f3d97a; font-weight: 650; margin-right: 6px; }
  h1 { margin-top: 26px; font-size: 64px; line-height: 1.04; font-weight: 720; letter-spacing: -0.045em;
    background: linear-gradient(180deg, #fbf7ea 30%, #9fb0c8 115%); -webkit-background-clip: text; background-clip: text; color: transparent; }
  p { margin-top: 26px; font-size: 24px; line-height: 1.4; color: #95a1b0; }
  .stage { position: absolute; right: 70px; top: 54px; perspective: 1400px; }
  .phone { width: 290px; height: 541px; padding: 11px; border-radius: 44px; position: relative;
    background: linear-gradient(145deg, #2a3442, #0b1017 55%); transform: rotateY(-14deg) rotateX(5deg) rotateZ(1deg);
    box-shadow: inset 0 0 0 1.5px rgb(255 255 255 / 0.12), 0 50px 100px -30px #000, -30px 40px 80px -40px rgb(54 92 158 / 0.6); }
  .phone::before { content: ""; position: absolute; top: 20px; left: 50%; translate: -50% 0; width: 76px; height: 22px; border-radius: 12px; background: #05080c; z-index: 2; }
  .screen { height: 100%; border-radius: 34px; overflow: hidden; background: #f4efe3; padding-top: 34px; }
  .screen img { width: 100%; height: 100%; object-fit: cover; object-position: top; }
</style></head><body>
  <div class="bg"></div>
  <div class="text">
    <div class="brand"><img src="${icon}" alt="">Blatt-Reader</div>
    <div class="pill"><b>Kostenlos</b> Ohne Konto · funktioniert offline</div>
    <h1>${esc(headline)}</h1>
    <p>Wort antippen, Übersetzung im Satz sehen, im Quiz behalten.</p>
  </div>
  <div class="stage"><div class="phone"><div class="screen"><img src="${shot}" alt=""></div></div></div>
</body></html>`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: OG_IMAGE.width, height: OG_IMAGE.height } })
await page.setContent(html, { waitUntil: 'load' })
await page.evaluate(() => document.fonts.ready)
await page.screenshot({ path: here + OG_IMAGE.path, type: 'jpeg', quality: 88 })
await browser.close()
console.log(`Vorschaubild: website/${OG_IMAGE.path}`)
