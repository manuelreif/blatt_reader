// Google login per device with Google Identity Services, token model: runs in the
// browser only, no client secret. An access token lives about an hour; a new one
// needs a user gesture (it opens a popup), so background syncs only run while the
// last token is still valid (see driveSync.ts). iPad and iPhone log in without the popup (redirectLogin.ts).

import { features, type DriveMode } from '../edition'
import { isAppleTouch } from '../util/platform'
import { beginLogin, CANCELLED, leaveFor, missingScopes, readReturn, type Resume } from './redirectLogin'

export const GIS_URL = 'https://accounts.google.com/gsi/client'

const READONLY = 'https://www.googleapis.com/auth/drive.readonly'
const FILE = 'https://www.googleapis.com/auth/drive.file'

/**
 * folders (private): read the books folders, write only files the app created itself (no permission to
 * delete anything). picker (public): only the files the user picks in Google's picker and the app's own
 * files; Google limits drive.readonly to 100 users without a review, drive.file has no such limit.
 */
export const scopesFor = (mode: DriveMode): string[] => (mode === 'picker' ? [FILE] : [READONLY, FILE])

export const DRIVE_SCOPES = scopesFor(features.driveMode)

const TOKEN_KEY = 'vr_google_token'
/** a token with less time left is not used for a sync that may take a while */
const MIN_LEFT_MS = 2 * 60 * 1000

interface TokenResponse {
  access_token?: string
  expires_in?: number | string
  scope?: string
  error?: string
  error_description?: string
}

interface TokenClient {
  requestAccessToken(overrides?: { prompt?: string }): void
}

interface GoogleOAuth2 {
  initTokenClient(config: {
    client_id: string
    scope: string
    callback: (response: TokenResponse) => void
    error_callback?: (error: { type?: string; message?: string }) => void
  }): TokenClient
  hasGrantedAllScopes(response: TokenResponse, ...scopes: string[]): boolean
  revoke(token: string, done?: () => void): void
}

declare global {
  interface Window {
    // picker: Google's file picker (src/drive/picker.ts), typed there
    google?: { accounts?: { oauth2?: GoogleOAuth2 }; picker?: unknown }
  }
}

export class DriveAuthError extends Error {}

export const googleClientId = (): string => (import.meta.env.VITE_GOOGLE_CLIENT_ID ?? '').trim()

/** API key for Google's picker; restricted at Google to the Picker API and the app's address, so no secret */
export const googleApiKey = (): string => (import.meta.env.VITE_GOOGLE_API_KEY ?? '').trim()
/** the Google Cloud project number; the picker needs it to give the app access to the picked files */
export const googleAppId = (): string => (import.meta.env.VITE_GOOGLE_APP_ID ?? '').trim()

/**
 * The folder sync of the private edition (src/edition.ts). false: the build has no VITE_GOOGLE_CLIENT_ID,
 * the Drive features stay hidden.
 */
export const driveConfigured = (): boolean => !!googleClientId() && features.driveMode === 'folders'

/** The picker of the public edition: needs the client ID, the API key and the project number. */
export const pickerConfigured = (): boolean =>
  features.driveMode === 'picker' && !!googleClientId() && !!googleApiKey() && !!googleAppId()

/**
 * The vocabulary sync through the app's own Drive folder, in both editions: with the folder sync (private) or
 * next to the picker (public, where the app only sees the folder and file it created itself).
 */
export const syncConfigured = (): boolean => driveConfigured() || pickerConfigured()

interface StoredToken {
  accessToken: string
  expiresAt: number
}

/** The last access token if it is still valid for a few minutes, else null. Kept out of db.settings so it never lands in a backup. */
export function storedToken(now = Date.now()): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_KEY)
    if (!raw) return null
    const t = JSON.parse(raw) as StoredToken
    return t.expiresAt - now > MIN_LEFT_MS ? t.accessToken : null
  } catch {
    return null
  }
}

/**
 * true once this device signed in to Google: the token (also an expired one) stays until sign-out or a
 * rejected token. Only then do the Google scripts load ahead of a tap; before, no request reaches Google
 * until the user chooses a Drive feature (privacy texts in server/pages.ts).
 */
export function googleUsedHere(): boolean {
  try {
    return !!localStorage.getItem(TOKEN_KEY)
  } catch {
    return false
  }
}

function storeToken(accessToken: string, expiresIn: number) {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ accessToken, expiresAt: Date.now() + expiresIn * 1000 } satisfies StoredToken))
  } catch {
    // storage blocked: the token still works for this sync
  }
}

export function forgetToken() {
  try {
    localStorage.removeItem(TOKEN_KEY)
  } catch {
    // storage blocked: nothing to forget
  }
}

let gis: Promise<GoogleOAuth2> | null = null

/** Loads the Google script once. Called early where Google is in use (preloadGis), so a tap opens the popup without delay. */
function loadGis(): Promise<GoogleOAuth2> {
  gis ??= new Promise<GoogleOAuth2>((resolve, reject) => {
    const ready = () => window.google?.accounts?.oauth2
    if (ready()) return resolve(ready()!)
    const script = document.createElement('script')
    script.src = GIS_URL
    script.async = true
    script.onload = () => (ready() ? resolve(ready()!) : reject(new DriveAuthError('Google-Anmeldung konnte nicht geladen werden')))
    script.onerror = () => reject(new DriveAuthError('Google-Anmeldung nicht erreichbar (offline?)'))
    document.head.append(script)
  }).catch(e => {
    // try again with a fresh script next time (e.g. once back online)
    gis = null
    document.querySelectorAll(`script[src="${GIS_URL}"]`).forEach(s => s.remove())
    throw e
  })
  return gis
}

/**
 * Loads the Google script ahead of a tap, but only where the user already chose Google: connected to the
 * Drive sync (`connected`) or signed in on this device before. Otherwise the first tap loads it. iPad and
 * iPhone log in without it.
 */
export function preloadGis(connected = false) {
  if (isAppleTouch()) return
  if ((connected || googleUsedHere()) && (driveConfigured() || pickerConfigured())) void loadGis().catch(() => {})
}

/** Thrown when the first tap only loaded Google's script and the browser no longer allows the popup. */
export const TAP_AGAIN = 'Google-Anmeldung ist geladen. Bitte noch einmal tippen.'

const POPUP_ERRORS: Record<string, string> = {
  popup_closed: CANCELLED,
  popup_failed_to_open: 'Das Anmelde-Fenster wurde blockiert – bitte Popups für diese Seite erlauben',
}

/** iPad and iPhone: leaves the page for Google; the app starts anew with the answer (finishLogin). */
async function redirectForToken(resume: Resume): Promise<never> {
  let url: string
  try {
    url = beginLogin(googleClientId(), DRIVE_SCOPES, resume)
  } catch {
    throw new DriveAuthError('Der Browser speichert nichts (privates Fenster?), so geht die Google-Anmeldung nicht')
  }
  return leaveFor(url)
}

let returned: { resume: Resume; error?: string } | null = null

/** At the start of the app, before the router reads the address: Google's answer to redirectForToken, if any. */
export function finishLogin() {
  const answer = readReturn(DRIVE_SCOPES)
  if (!answer) return
  if ('error' in answer) returned = { resume: answer.resume, error: answer.error }
  else {
    storeToken(answer.accessToken, answer.expiresIn)
    returned = { resume: answer.resume }
  }
}

/** Once, for whoever goes on after the login (`resume`): how it went. null: there was none for them. */
export function takeLogin(...resume: Resume[]): { resume: Resume; error?: string } | null {
  if (!returned || !resume.includes(returned.resume)) return null
  const login = returned
  returned = null
  return login
}

/**
 * Asks Google for a new access token. On iPad and iPhone the page leaves for Google and `resume` says what
 * goes on after the return. Elsewhere a popup: must run right after a tap or click: browsers
 * only open the popup during a user gesture. Without an active Google session or on
 * first use the popup asks for the account and the Drive permissions.
 */
export async function requestToken(resume: Resume = 'none'): Promise<string> {
  if (isAppleTouch()) return redirectForToken(resume)
  const warm = !!window.google?.accounts?.oauth2
  const oauth2 = await loadGis()
  // first use on this device: the script loaded only now. Browsers allow a popup only for a few seconds after
  // the tap (Safari about one); if that is over, the popup would be blocked: ask for another tap instead.
  if (!warm && navigator.userActivation && !navigator.userActivation.isActive) throw new DriveAuthError(TAP_AGAIN)
  return new Promise<string>((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: googleClientId(),
      scope: DRIVE_SCOPES.join(' '),
      callback: response => {
        if (response.error || !response.access_token)
          return reject(new DriveAuthError(`Google-Anmeldung fehlgeschlagen${response.error ? ` (${response.error})` : ''}`))
        if (!oauth2.hasGrantedAllScopes(response, ...DRIVE_SCOPES))
          return reject(new DriveAuthError(missingScopes(DRIVE_SCOPES)))
        storeToken(response.access_token, Number(response.expires_in) || 3600)
        resolve(response.access_token)
      },
      error_callback: error =>
        reject(new DriveAuthError(POPUP_ERRORS[error.type ?? ''] ?? `Google-Anmeldung fehlgeschlagen${error.type ? ` (${error.type})` : ''}`)),
    })
    // empty prompt: no questions if the user already agreed and is signed in to Google
    client.requestAccessToken({ prompt: '' })
  })
}

/** Forgets the token on this device and withdraws it at Google if it is still valid. */
export async function revokeToken() {
  const token = storedToken(0) // also an expired one: nothing to lose by trying
  forgetToken()
  if (!token) return
  try {
    const oauth2 = await loadGis()
    await new Promise<void>(resolve => oauth2.revoke(token, resolve))
  } catch {
    // offline: the token expires within the hour anyway
  }
}
