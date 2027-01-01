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

/** One page of Helvetica lines; `link` puts a web link (annotation) over that line, `more` adds pages with the same lines. */
function pdf(lines, link, more = 0) {
  const esc = s => s.replace(/[\\()]/g, m => '\\' + m)
  const content = ['BT', '/F1 12 Tf', '72 720 Td', '16 TL']
  lines.forEach((l, i) => content.push(i === 0 ? `(${esc(l)}) Tj` : `T* (${esc(l)}) Tj`))
  content.push('ET')
  const stream = content.join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [3 0 R${Array.from({ length: more }, (_, i) => ` ${7 + !!link + i} 0 R`).join('')}] /Count ${1 + more} >>`,
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R${link ? ' /Annots [7 0 R]' : ''} >>`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    '<< /Title (A Statistical Paper) /Author (Ada Tester) >>',
  ]
  if (link) {
    const y = 720 - 16 * link.line
    objects.push(`<< /Type /Annot /Subtype /Link /Rect [70 ${y - 4} 400 ${y + 12}] /Border [0 0 0] /A << /S /URI /URI (${link.uri}) >> >>`)
  }
  for (let i = 0; i < more; i++) objects.push(objects[2])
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
], { line: 3, uri: 'https://example.org/robust' })
// a page full of lines: words far down, and something to scroll when the page is as wide as the screen
const fullPage = pdf(Array.from({ length: 40 }, (_, i) => `Line ${i + 1} tells how the river found its way to the sea.`))

const threePages = pdf(['The story goes on and on.', 'Nobody knows how it ends.'], undefined, 2)

mkdirSync(outDir, { recursive: true })
writeFileSync(join(outDir, 'sample.epub'), epub)
writeFileSync(join(outDir, 'sample.pdf'), paper)
writeFileSync(join(outDir, 'page.pdf'), fullPage)
writeFileSync(join(outDir, 'pages.pdf'), threePages)
writeFileSync(join(outDir, 'scripted.epub'), evil)
export default () => {}
