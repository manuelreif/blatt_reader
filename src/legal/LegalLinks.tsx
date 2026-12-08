import { features } from '../edition'

/**
 * Links to the legal pages. They are static files of the build (server/pages.ts), not routes of the
 * app: plain links, the server answers them (the service worker lets them through).
 */
export function LegalLinks() {
  return (
    <nav className="legal-links" aria-label="Rechtliches" data-testid="legal-links">
      <a href="/datenschutz">Datenschutz</a>
      {features.imprint && <a href="/impressum">Impressum</a>}
      <a href="/lizenzen">Lizenzen und Quellcode</a>
    </nav>
  )
}
