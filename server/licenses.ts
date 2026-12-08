// Licenses of the npm packages that end up in the app bundle, for /lizenzen and
// /third-party-licenses.txt (server/pages.ts). Build time only (Node): vite.config.ts collects the
// packages of all rendered modules, so the list is exactly what the browser gets. MIT, BSD, Apache …
// all ask for their notice to travel with the code; a minified bundle drops the comments.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

export interface PackageLicense {
  name: string
  version: string
  /** SPDX expression from package.json */
  license: string
  /** the license file of the package; empty if it has none */
  text: string
  homepage?: string
}

/** A package.json homepage or repository as a web link: "github:u/r", "git+https://….git", "u/r" … */
export function webUrl(value: string | undefined): string | undefined {
  const v = value?.trim()
  if (!v) return undefined
  const short = v.match(/^(?:github:)?([\w.-]+\/[\w.-]+)$/)
  if (short) return `https://github.com/${short[1].replace(/\.git$/, '')}`
  const ssh = v.match(/^(?:git\+)?(?:ssh:\/\/)?git@([\w.-]+)[:/](.+?)(?:\.git)?$/)
  if (ssh) return `https://${ssh[1]}/${ssh[2]}`
  const url = v.replace(/^git\+/, '').replace(/^git:\/\//, 'https://').replace(/\.git(#.*)?$/, '')
  return /^https?:\/\//.test(url) ? url : undefined
}

/** Directory of the npm package a module id belongs to (the innermost node_modules), else null. */
export function packageDirOf(id: string): string | null {
  const clean = id.replace(/^\0/, '').split('?')[0].replace(/\\/g, '/')
  const m = clean.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)\//)
  return m ? m[1] : null
}

const LICENSE_FILE = /^(licen[cs]e|copying|notice)(\.|-|$)/i

export function readPackageLicense(dir: string): PackageLicense {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as {
    name: string
    version: string
    license?: string | { type?: string }
    licenses?: { type?: string }[]
    homepage?: string
    repository?: string | { url?: string }
  }
  const license =
    (typeof pkg.license === 'string' ? pkg.license : pkg.license?.type) ??
    pkg.licenses?.map(l => l.type).join(' OR ') ??
    'unbekannt'
  const files = readdirSync(dir)
    .filter(f => LICENSE_FILE.test(f))
    .sort()
  const text = files.map(f => readFileSync(join(dir, f), 'utf8').trim()).join('\n\n')
  const repo = typeof pkg.repository === 'string' ? pkg.repository : pkg.repository?.url
  const homepage = webUrl(pkg.homepage) ?? webUrl(repo)
  return { name: pkg.name, version: pkg.version, license, text, ...(homepage ? { homepage } : {}) }
}

/** One entry per package name and version, sorted; directories without package.json are skipped. */
export function collectLicenses(dirs: Iterable<string>): PackageLicense[] {
  const seen = new Map<string, PackageLicense>()
  for (const dir of dirs) {
    if (!existsSync(join(dir, 'package.json'))) continue
    const p = readPackageLicense(dir)
    seen.set(`${p.name}@${p.version}`, p)
  }
  return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name) || a.version.localeCompare(b.version))
}

/** Plain text with every notice in full, served as /third-party-licenses.txt. */
export function thirdPartyText(packages: PackageLicense[]): string {
  const head = [
    'Blatt-Reader: Lizenzen der Bibliotheken im App-Code',
    '(Übersicht mit Wörterbuch, foliate-js und PDF.js: /lizenzen)',
    '',
  ]
  const body = packages.map(p =>
    [
      '='.repeat(72),
      `${p.name} ${p.version} (${p.license})`,
      ...(p.homepage ? [p.homepage] : []),
      '='.repeat(72),
      '',
      p.text || `Das Paket enthält keine Lizenzdatei; Lizenz laut package.json: ${p.license}.`,
      '',
    ].join('\n'),
  )
  return `${[...head, ...body].join('\n').trimEnd()}\n`
}
