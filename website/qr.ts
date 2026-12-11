import QRCode from 'qrcode'

/** Colors of the code: navy modules on cream, as in the app (src/styles.css). */
const NAVY = '#141f2d'
const CREAM = '#f4efe3'
/** empty border around the code, in modules (the standard asks for 4; the cream card adds its own margin) */
const QUIET = 3

/**
 * The QR code of the website as an inline SVG: error correction H (30 %), so the emblem in the middle may
 * cover a small square of modules. Data modules are rounded squares, drawn as one path (tiny squares with
 * a round line join) to keep the markup small; the three finder patterns are drawn as rounded rings.
 * `emblemSvg` is a complete square SVG (public/icon.svg), nested in the middle.
 */
export function qrSvg(url: string, emblemSvg?: string): string {
  const qr = QRCode.create(url, { errorCorrectionLevel: 'H' })
  const n = qr.modules.size
  const on = (r: number, c: number) => qr.modules.data[r * n + c] === 1
  const finder = (r: number, c: number) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7)
  // the hole stays well under what level H corrects: about 7 % of the modules
  const hole = emblemSvg ? Math.round(n * 0.26) | 1 : 0
  const h0 = (n - hole) / 2
  const inHole = (r: number, c: number) => hole > 0 && r >= h0 && r < h0 + hole && c >= h0 && c < h0 + hole

  let d = ''
  for (let r = 0; r < n; r++)
    for (let c = 0; c < n; c++)
      if (on(r, c) && !finder(r, c) && !inHole(r, c)) d += `M${c + QUIET + 0.25} ${r + QUIET + 0.25}h.5v.5h-.5z`
  const ring = (r: number, c: number) =>
    `<rect x="${c + QUIET + 0.5}" y="${r + QUIET + 0.5}" width="6" height="6" rx="1.7" fill="none" stroke="${NAVY}"/>` +
    `<rect x="${c + QUIET + 2}" y="${r + QUIET + 2}" width="3" height="3" rx=".9" fill="${NAVY}"/>`

  const size = n + 2 * QUIET
  let emblem = ''
  if (emblemSvg) {
    const at = QUIET + h0 + 0.6
    const w = hole - 1.2
    emblem = emblemSvg
      .replace(/<\?xml[^>]*>\s*/, '')
      .replace(/<title>.*?<\/title>/s, '')
      .replace('<svg ', `<svg x="${at}" y="${at}" width="${w}" height="${w}" `)
  }
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" role="img" aria-label="QR-Code: ${escapeXml(url)}">` +
    `<rect width="${size}" height="${size}" rx="2" fill="${CREAM}"/>` +
    `<path d="${d}" fill="${NAVY}" stroke="${NAVY}" stroke-width=".38" stroke-linejoin="round"/>` +
    ring(0, 0) +
    ring(0, n - 7) +
    ring(n - 7, 0) +
    emblem +
    '</svg>'
  )
}

function escapeXml(s: string): string {
  return s.replace(/[<>&"']/g, ch => `&#${ch.charCodeAt(0)};`)
}
