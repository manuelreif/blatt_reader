// Serves the built website (dist-website/) for e2e/website.spec.ts the way Cloudflare Pages does: the
// headers from its _headers file, a directory answers with its index.html, a directory without the
// trailing slash is redirected, an unknown path gets 404.html with status 404 (Pages without 404.html
// would answer with the start page and 200; here plain 404 then, so a broken link still fails a test).
//
//   node e2e/serve-website.mjs <dir> <port>
import { createServer } from 'node:http'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'

const [dir = 'dist-website', port = '4181'] = process.argv.slice(2)
/** read by Pages itself, never served */
const PAGES_FILES = ['/_headers', '/_redirects', '/_routes.json', '/_worker.js']
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml',
}

/** _headers: a line with a path pattern, then indented "Name: value" lines (only `*` as wildcard) */
function parseHeaders(text) {
  const rules = []
  for (const line of text.split('\n')) {
    if (!line.trim() || line.trim().startsWith('#')) continue
    if (!/^\s/.test(line)) rules.push({ pattern: line.trim(), headers: {} })
    else if (rules.length) {
      const i = line.indexOf(':')
      rules.at(-1).headers[line.slice(0, i).trim()] = line.slice(i + 1).trim()
    }
  }
  return rules.map(r => ({ ...r, test: new RegExp('^' + r.pattern.split('*').map(s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$') }))
}

const rules = existsSync(join(dir, '_headers')) ? parseHeaders(readFileSync(join(dir, '_headers'), 'utf8')) : []

createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)
  let file = normalize(join(dir, path))
  if (!file.startsWith(normalize(dir)) || PAGES_FILES.includes(path)) {
    res.writeHead(404).end('404')
    return
  }
  if (existsSync(file) && statSync(file).isDirectory()) {
    if (!path.endsWith('/')) {
      res.writeHead(308, { location: path + '/' }).end()
      return
    }
    file = join(file, 'index.html')
  }
  let status = 200
  if (!existsSync(file)) {
    if (!existsSync(join(dir, '404.html'))) {
      res.writeHead(404, { 'content-type': 'text/plain' }).end('404')
      return
    }
    file = join(dir, '404.html')
    status = 404
  }
  const headers = Object.assign({}, ...rules.filter(r => r.test.test(path)).map(r => r.headers))
  res.writeHead(status, { ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' })
  res.end(readFileSync(file))
}).listen(Number(port), () => console.log(`website on http://localhost:${port}/ from ${dir}`))
