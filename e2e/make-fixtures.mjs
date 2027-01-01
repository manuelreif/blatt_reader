// Generates a tiny EPUB and PDF for the end-to-end tests (no dependencies).
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { makeEpub } from './epub.mjs'

const outDir = join(dirname(fileURLToPath(import.meta.url)), 'fixtures', 'generated')

const chapter = `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">
<head><title>Chapter One</title></head>
<body>
<h1>Chapter One</h1>
<p id="p1">We had a picnic on the bank of the river. The weather was <em>splendid</em>.</p>
<p id="p2">Every estimator has a variance. The unbiased estimator was surprisingly reliable.</p>
<p id="p3">She looked the word up in a dictionary and finally gave up.</p>
<p id="p4">See the <a href="#p1">glossary</a> for details.</p>
</body>
</html>`

const epub = makeEpub('The Test Book', chapter)
// EPUB with an inline script: must not run (CSP in the production build)
const evil = makeEpub(
  'Scripted Book',
  chapter.replace('</body>', '<script>parent.parent.document.body.dataset.pwned = "yes"</script></body>'),
)

/**
 * A page of Helvetica lines; `link` puts a web link (annotation) over that line, `more` adds pages with the same
 * lines, `cover` (PDF drawing commands) is a page of its own before them.
 */
function pdf(lines, { link, more = 0, cover, title = 'A Statistical Paper', author = 'Ada Tester' } = {}) {
  const esc = s => s.replace(/[\\()]/g, m => '\\' + m)
  const stream = s => `<< /Length ${Buffer.byteLength(s)} >>\nstream\n${s}\nendstream`
  const content = ['BT', '/F1 12 Tf', '72 720 Td', '16 TL']
  lines.forEach((l, i) => content.push(i === 0 ? `(${esc(l)}) Tj` : `T* (${esc(l)}) Tj`))
  content.push('ET')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '', // the page tree, as soon as all pages are there
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R${link ? ' /Annots [7 0 R]' : ''} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    stream(content.join('\n')),
    `<< /Title (${esc(title)}) /Author (${esc(author)}) >>`,
  ]
  /** returns the object's number */
  const add = object => objects.push(object)
  if (link) {
    const y = 720 - 16 * link.line
    add(`<< /Type /Annot /Subtype /Link /Rect [70 ${y - 4} 400 ${y + 12}] /Border [0 0 0] /A << /S /URI /URI (${link.uri}) >> >>`)
  }
  const pages = [3]
  for (let i = 0; i < more; i++) pages.push(add(objects[2]))
  if (cover) pages.unshift(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << >> /Contents ${add(stream(cover))} 0 R >>`))
  objects[1] = `<< /Type /Pages /Kids [${pages.map(n => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>`
  let out = '%PDF-1.4\n'
  const offsets = []
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out))
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(out)
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  out += offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

const paper = pdf([
  'Abstract. We fit a statis-',
  'tical model to the survey data.',
  'The estimator is consistent under mild assumptions.',
  'Heteroscedasticity was tested with a robust procedure.',
], { link: { line: 3, uri: 'https://example.org/robust' } })
// a page full of lines: words far down, and something to scroll when the page is as wide as the screen
const fullPage = pdf(Array.from({ length: 40 }, (_, i) => `Line ${i + 1} tells how the river found its way to the sea.`))

const threePages = pdf(['The story goes on and on.', 'Nobody knows how it ends.'], { more: 2 })
// the first page is a picture: an evening sky with a sun over hills
const pictureBook = pdf(['It was a bright cold day in April.'], {
  title: 'The Picture Book',
  cover: ['0.16 0.24 0.45 rg 0 0 612 792 re f', '0.95 0.6 0.25 rg 180 380 250 250 re f', '0.1 0.3 0.2 rg 0 0 m 0 260 l 300 400 l 612 220 l 612 0 l f'].join('\n'),
})

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'sample.epub'), epub)
writeFileSync(join(outDir, 'sample.pdf'), paper)
writeFileSync(join(outDir, 'page.pdf'), fullPage)
writeFileSync(join(outDir, 'pages.pdf'), threePages)
writeFileSync(join(outDir, 'cover.pdf'), pictureBook)
writeFileSync(join(outDir, 'scripted.epub'), evil)
export default () => {}
