import { describe, expect, it } from 'vitest'
import { headersFile, routesJson } from '../server/pagesConfig'
import { EDITION, featuresFor, parseEdition } from '../src/edition'

describe('edition', () => {
  it('is private unless the build says public', () => {
    expect(parseEdition(undefined)).toBe('private')
    expect(parseEdition('')).toBe('private')
    expect(parseEdition('PUBLIC')).toBe('private')
    expect(parseEdition(' public ')).toBe('public')
    // vitest runs with the default config: the owner's edition
    expect(EDITION).toBe('private')
  })

  it('switches the features per edition', () => {
    expect(featuresFor('private')).toMatchObject({
      driveMode: 'folders',
      serverDeeplKey: true,
      appTokenField: true,
      onboarding: false,
      passwordGate: true,
      imprint: false,
    })
    expect(featuresFor('public')).toMatchObject({
      driveMode: 'picker',
      serverDeeplKey: false,
      appTokenField: false,
      onboarding: true,
      passwordGate: false,
      imprint: true,
    })
  })
})

describe('Cloudflare Pages files', () => {
  it('runs Functions only where the public edition needs them', () => {
    // private: no _routes.json, the password gate sees every request
    expect(routesJson('private')).toBeNull()
    const routes = JSON.parse(routesJson('public')!) as { version: number; include: string[]; exclude: string[] }
    expect(routes.version).toBe(1)
    // static files, the legal pages included, must not run the middleware (free plan: 100,000 Function
    // requests a day)
    expect(routes.include).toEqual(['/api/*'])
  })

  it('sends security headers, and keeps the private instance out of search engines', () => {
    for (const edition of ['private', 'public'] as const) {
      const h = headersFile(edition)
      expect(h.startsWith('/*\n')).toBe(true)
      expect(h).toContain('X-Content-Type-Options: nosniff')
      expect(h).toContain("frame-ancestors 'self'")
    }
    expect(headersFile('private')).toContain('X-Robots-Tag: noindex')
    expect(headersFile('public')).not.toContain('noindex')
    // the legal pages get a strict policy of their own; the private edition has no imprint
    expect(headersFile('public')).toMatch(/\n\/impressum\n  Content-Security-Policy: default-src 'none'/)
    expect(headersFile('private')).toMatch(/\n\/datenschutz\n  Content-Security-Policy: default-src 'none'/)
    expect(headersFile('private')).not.toContain('/impressum')
  })
})
