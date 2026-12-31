// Google login without a popup, for iPad and iPhone (isAppleTouch): the whole page goes to Google and comes
// back with the token behind the "#". The popup of Google Identity Services has to report to the window
// that opened it, which hangs there, above all in an app on the home screen.
//
// Google calls this flow (response_type=token) outdated for new apps, but the recommended one needs a secret
// on a server, and this app has none. `state`, a random value kept on the device, makes sure that only an
// answer to a login started here counts. The address must be listed in the Google client as an authorized
// redirect URI (docs/veroeffentlichen.md).

/** what goes on after the return: Google's picker in the library, the sync, or nothing (tap again) */
export type Resume = 'pick' | 'sync' | 'none'

interface Pending {
  state: string
  at: number
  /** the page to come back to (hash route) */
  hash: string
  resume: Resume
}

export type LoginReturn = { resume: Resume } & ({ accessToken: string; expiresIn: number } | { error: string })

const KEY = 'vr_google_login'
const MAX_AGE_MS = 10 * 60 * 1000
const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth'

export const CANCELLED = 'Google-Anmeldung abgebrochen'
const STALE = 'Die Google-Anmeldung hat zu lange gedauert oder gehört nicht zu diesem Gerät. Bitte noch einmal tippen.'

/** exactly as it is listed at Google, with the slash */
export const redirectUri = () => new URL(import.meta.env.BASE_URL || '/', location.origin).href

/** Remembers the login on the device and returns Google's address for it. Throws if the browser stores nothing. */
export function beginLogin(clientId: string, scopes: string[], resume: Resume, now = Date.now()): string {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('')
  localStorage.setItem(KEY, JSON.stringify({ state, at: now, hash: location.hash, resume } satisfies Pending))
  const params = new URLSearchParams({ client_id: clientId, redirect_uri: redirectUri(), response_type: 'token', scope: scopes.join(' '), state })
  return `${AUTH_URL}?${params}`
}

function takePending(): Pending | null {
  try {
    const raw = localStorage.getItem(KEY)
    localStorage.removeItem(KEY)
    return raw ? (JSON.parse(raw) as Pending) : null
  } catch {
    return null
  }
}

/**
 * Reads Google's answer from the address, if there is one, and puts the page's own address back at once, so
 * the token neither stays in the address bar nor reaches the router. null: a normal start of the app.
 */
export function readReturn(scopes: string[], now = Date.now()): LoginReturn | null {
  const params = new URLSearchParams(location.hash.slice(1))
  const accessToken = params.get('access_token')
  const error = params.get('error')
  if (!accessToken && !error) return null
  const pending = takePending()
  history.replaceState(null, '', `${location.pathname}${location.search}${pending?.hash || '#/'}`)
  const resume = pending?.resume ?? 'none'
  if (!pending || pending.state !== params.get('state') || now - pending.at > MAX_AGE_MS) return { resume, error: STALE }
  if (!accessToken) return { resume, error: error === 'access_denied' ? CANCELLED : `Google-Anmeldung fehlgeschlagen (${error})` }
  const granted = (params.get('scope') ?? '').split(' ')
  if (!scopes.every(s => granted.includes(s))) return { resume, error: missingScopes(scopes) }
  return { resume, accessToken, expiresIn: Number(params.get('expires_in')) || 3600 }
}

export const missingScopes = (scopes: string[]) =>
  scopes.length > 1
    ? 'Bitte beide Google-Drive-Berechtigungen erlauben (Lesen und eigene Dateien)'
    : 'Bitte den Zugriff auf Google Drive erlauben'

/**
 * Leaves for Google. Normally the page ends here; the promise only settles (rejects) if the user comes back
 * without logging in and the page is still the same: "back" out of the browser's cache, or "Fertig" in the window
 * iOS lays over a home screen app.
 */
export function leaveFor(url: string, go: (url: string) => void = u => location.assign(u)): Promise<never> {
  return new Promise((_, reject) => {
    const back = () => {
      if (document.visibilityState === 'hidden') return
      window.removeEventListener('pageshow', back)
      document.removeEventListener('visibilitychange', back)
      clearTimeout(timer)
      reject(new Error(CANCELLED))
    }
    const timer = setTimeout(back, 60_000)
    window.addEventListener('pageshow', back)
    document.addEventListener('visibilitychange', back)
    go(url)
  })
}
