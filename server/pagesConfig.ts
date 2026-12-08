// Files for Cloudflare Pages that differ per edition (src/edition.ts). vite.config.ts writes them
// into the build output; Pages reads them from the root of the uploaded folder.

import { featuresFor, type Edition } from '../src/edition.ts'

/**
 * _routes.json: which paths run the Functions (functions/_middleware.ts, functions/api/*).
 *
 * Without this file Pages runs the middleware for every request, static files included, and every
 * run counts against the free plan's 100,000 Function requests a day (shared with Workers). The
 * private edition needs that: its password gate must see every request. The public edition has no
 * gate, so only the DeepL proxy runs as a Function; everything else (app, dictionary, foliate-js, the
 * legal pages from server/pages.ts) is a static file, free and unlimited.
 */
export function routesJson(edition: Edition): string | null {
  if (edition !== 'public') return null
  return `${JSON.stringify({ version: 1, include: ['/api/*'], exclude: [] }, null, 2)}\n`
}

/** The legal pages (server/pages.ts) need nothing but their inline style and the watermark. */
const LEGAL_PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'"

/**
 * _headers: response headers for static files (Pages does not add them to Function responses).
 * The CSP itself is a <meta> tag (vite.config.ts), but frame-ancestors only works as a header:
 * no other site may embed the app in a frame (clickjacking). 'self' keeps foliate's blob: frames working.
 */
export function headersFile(edition: Edition): string {
  const lines = [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    "  Content-Security-Policy: frame-ancestors 'self'",
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  ]
  // the owner's instance stays out of search engines (the login page says so too)
  if (edition === 'private') lines.push('  X-Robots-Tag: noindex')
  // Pages joins it with the CSP of /* above: both policies apply
  for (const path of ['/datenschutz', '/impressum', '/lizenzen'])
    if (path !== '/impressum' || featuresFor(edition).imprint) lines.push(path, `  Content-Security-Policy: ${LEGAL_PAGE_CSP}`)
  return `${lines.join('\n')}\n`
}
