// @vitest-environment jsdom
// Google's scripts load only once the user chose a Drive feature: opening the library or the settings
// sends nothing to Google (privacy texts in server/pages.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const GIS = 'https://accounts.google.com/gsi/client'
const GAPI = 'https://apis.google.com/js/api.js'
const scripts = (src: string) => document.querySelectorAll(`script[src="${src}"]`)

/** fresh modules: the loaders cache their promise */
async function load() {
  vi.resetModules()
  return { auth: await import('../src/drive/googleAuth'), picker: await import('../src/drive/picker') }
}

/** what Google's script defines; the popup answers at once with a token */
function fakeGoogle() {
  window.google = {
    accounts: {
      oauth2: {
        initTokenClient: config => ({
          requestAccessToken: () => config.callback({ access_token: 'tok', expires_in: 3600 }),
        }),
        hasGrantedAllScopes: () => true,
        revoke: (_t, done) => done?.(),
      },
    },
  }
}

/** lets the GIS script "load" (jsdom fetches no external scripts) */
function finishGisLoad() {
  fakeGoogle()
  const s = scripts(GIS)[0] as HTMLScriptElement
  s.onload?.(new Event('load'))
}

function setActivation(isActive: boolean | undefined) {
  Object.defineProperty(navigator, 'userActivation', {
    configurable: true,
    value: isActive === undefined ? undefined : { isActive, hasBeenActive: true },
  })
}

beforeEach(() => {
  vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test.apps.googleusercontent.com')
  localStorage.clear()
  document.head.innerHTML = ''
  delete window.google
  setActivation(undefined)
})
afterEach(() => vi.unstubAllEnvs())

describe('Google scripts only on demand', () => {
  it('nothing loads for a device that never signed in to Google', async () => {
    const { auth, picker } = await load()
    expect(auth.googleUsedHere()).toBe(false)
    auth.preloadGis()
    picker.preloadPicker()
    expect(scripts(GIS)).toHaveLength(0)
    expect(scripts(GAPI)).toHaveLength(0)
  })

  it('preloads when connected to the sync or signed in on this device before (also with an expired token)', async () => {
    let { auth } = await load()
    auth.preloadGis(true)
    expect(scripts(GIS)).toHaveLength(1)

    document.head.innerHTML = ''
    localStorage.setItem('vr_google_token', JSON.stringify({ accessToken: 'old', expiresAt: 1 }))
    ;({ auth } = await load())
    expect(auth.googleUsedHere()).toBe(true)
    auth.preloadGis()
    expect(scripts(GIS)).toHaveLength(1)
  })

  it('signing out ends the preloading', async () => {
    localStorage.setItem('vr_google_token', JSON.stringify({ accessToken: 'old', expiresAt: Date.now() + 3_600_000 }))
    const { auth } = await load()
    fakeGoogle()
    await auth.revokeToken()
    expect(auth.googleUsedHere()).toBe(false)
  })

  it('first tap: loads the script and opens the popup while the tap still counts', async () => {
    const { auth } = await load()
    setActivation(true)
    const token = auth.requestToken()
    finishGisLoad()
    await expect(token).resolves.toBe('tok')
    expect(auth.googleUsedHere()).toBe(true)
  })

  it('first tap: asks for another tap when the browser no longer allows a popup, then works', async () => {
    const { auth } = await load()
    setActivation(false)
    const first = auth.requestToken()
    finishGisLoad()
    await expect(first).rejects.toThrow(auth.TAP_AGAIN)
    // the script is there now: the second tap opens the popup right away
    await expect(auth.requestToken()).resolves.toBe('tok')
  })

  it('a browser without navigator.userActivation just tries the popup', async () => {
    const { auth } = await load()
    const token = auth.requestToken()
    finishGisLoad()
    await expect(token).resolves.toBe('tok')
  })
})
