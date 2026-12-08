// The look of the pages the server or the build makes without the app: login (server/auth.ts) and the
// legal pages (server/pages.ts). Palette and logo like src/styles.css, inline, so the pages need nothing
// but themselves (and /brand/pattern.svg for the watermark).

import { EMBLEM, LETTERING } from '../src/brand/logoPaths.ts'

export const escapeHtml = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export const LOGO_HTML = `<div class="logo" role="img" aria-label="Blatt-Reader">
  <svg class="emblem" viewBox="0 0 512 512" aria-hidden="true"><circle cx="256" cy="256" r="256" fill="#141f2d"/><circle cx="256" cy="256" r="${EMBLEM.ringR}" fill="none" stroke="#e6dfca" stroke-width="${EMBLEM.ringW}"/><path fill="#e6dfca" d="${EMBLEM.glyph}"/></svg>
  <svg class="lettering" viewBox="0 0 ${LETTERING.width} 100" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="${LETTERING.d}"/></svg>
</div>`

/** Palette, watermark, logo. */
const BASE_STYLE = `
  :root { --bg: #f4efe3; --surface: #fffcf5; --text: #18222f; --muted: #5d6877; --line: #e1d9c5; --accent: #1f3350; --accent-text: #f7f3e8; --danger: #a8322a; --watermark: rgb(20 31 45 / 0.04); color-scheme: light dark; }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #0f1722; --surface: #172231; --text: #ebe5d3; --muted: #9ba6b3; --line: #273548; --accent: #e2d5ad; --accent-text: #141f2d; --danger: #f0958b; --watermark: rgb(230 223 202 / 0.035); }
  }
  * { box-sizing: border-box; }
  body { margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 16px; background: var(--bg); color: var(--text);
    font: 16px/1.5 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  body::before { content: ""; position: fixed; inset: 0; z-index: -1; background: var(--watermark);
    -webkit-mask: url("/brand/pattern.svg") 0 0 / 200px 200px repeat; mask: url("/brand/pattern.svg") 0 0 / 200px 200px repeat; }
  main { width: 100%; max-width: 360px; }
  .logo { display: flex; align-items: center; justify-content: center; gap: 14px; height: 60px; margin-bottom: 28px; }
  .logo .emblem { width: 60px; height: 60px; flex: none; }
  .logo .lettering { height: 25px; width: auto; }`

export const pageHead = (title: string, style: string, opts: { index?: boolean } = {}) => `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${opts.index ? '' : '<meta name="robots" content="noindex">\n'}<meta name="theme-color" content="#141f2d">
<link rel="icon" href="/icon.svg" type="image/svg+xml">
<title>${title} · Blatt-Reader</title>
<style>${BASE_STYLE}${style}
</style>
</head>`
