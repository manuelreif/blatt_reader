// Runs after every `quarto render` / `quarto preview` (post-render in _quarto.yml), in plain Node.
// Writes into the output folder (../dist-website) what is not a Quarto page:
//   impressum/, datenschutz/, lizenzen/   the legal pages from server/pages.ts (one text with the app),
//                                         personal details from IMPRESSUM_* in .env.public
//   icon.svg, brand/pattern.svg, licenses/Inter-OFL.txt   what those pages link to
//   robots.txt, sitemap.xml               for search engines (PUBLIC_SITE_URL)
//   _headers                              CSP and other headers for Cloudflare Pages, with the hashes of
//                                         every inline <style> written so far
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadEnv } from 'vite'
import { imprintFromEnv, websitePages, WEBSITE_LICENSE_FILES } from '../server/pages.ts'
import { headersFile, robotsTxt, sitemapXml, styleHashes, type BuildInfo } from './site.ts'

const here = fileURLToPath(new URL('.', import.meta.url))
const repo = fileURLToPath(new URL('..', import.meta.url))
const outDir = resolve(here, process.env.QUARTO_PROJECT_OUTPUT_DIR ?? '../dist-website')
const env = { ...loadEnv('public', repo, ''), ...process.env } as Record<string, string>
const build = JSON.parse(readFileSync(here + '_build/build.json', 'utf8')) as BuildInfo

const write = (path: string, content: string) => {
  const file = join(outDir, path)
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
}
const copy = (from: string, path: string) => {
  mkdirSync(dirname(join(outDir, path)), { recursive: true })
  copyFileSync(from, join(outDir, path))
}

const copyright = readFileSync(repo + 'LICENSE', 'utf8').match(/^Copyright .*$/m)?.[0] ?? 'Copyright der Autorinnen und Autoren'
const info = { edition: 'public' as const, imprint: imprintFromEnv(env), sourceUrl: build.sourceUrl, copyright, packages: [] }
for (const [path, html] of Object.entries(websitePages(info, build.appUrl))) write(path, html)

copy(repo + 'public/icon.svg', 'icon.svg')
copy(repo + 'public/brand/pattern.svg', 'brand/pattern.svg')
copy(repo + 'node_modules/@fontsource-variable/inter/LICENSE', WEBSITE_LICENSE_FILES.inter.slice(1))

write('robots.txt', robotsTxt(build.siteUrl))
write('sitemap.xml', sitemapXml(build.siteUrl))

const htmlFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? htmlFiles(join(dir, e.name)) : e.name.endsWith('.html') ? [join(dir, e.name)] : [],
  )
write('_headers', headersFile(htmlFiles(outDir).flatMap(f => styleHashes(readFileSync(f, 'utf8')))))

console.log(`Website: rechtliche Seiten, robots.txt, sitemap.xml und _headers in ${outDir}`)
