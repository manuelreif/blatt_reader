// @vitest-environment jsdom
// iPad and iPhone: the page itself goes to Google and comes back with the token in the address.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { beginLogin, CANCELLED, leaveFor, readReturn } from '../src/drive/redirectLogin'

const FILE = 'https://www.googleapis.com/auth/drive.file'
const NOW = Date.UTC(2027, 0, 1)
const begin = (resume: 'pick' | 'sync' = 'pick') => new URL(beginLogin('client', [FILE], resume, NOW))
/** the page Google sends the browser back to */
const comeBack = (params: Record<string, string>) => history.replaceState(null, '', `/#${new URLSearchParams(params)}`)
const token = (state: string, scope = FILE) => ({ state, access_token: 'geheim', token_type: 'Bearer', expires_in: '3599', scope })

beforeEach(() => {
  localStorage.clear()
  history.replaceState(null, '', '/#/settings/drive')
})

describe('login without a popup', () => {
  it("asks Google for exactly the app's scope, back to the app's address", () => {
    const url = begin()
    expect(url.origin + url.pathname).toBe('https://accounts.google.com/o/oauth2/v2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      client_id: 'client', redirect_uri: `${location.origin}/`, response_type: 'token', scope: FILE, state: expect.stringMatching(/^[0-9a-f]{32}$/),
    })
    expect(begin().searchParams.get('state')).not.toBe(url.searchParams.get('state'))
  })

  it('takes the token, and the address is the page from before again', () => {
    const state = begin().searchParams.get('state')!
    comeBack(token(state, `${FILE} openid`))
    expect(readReturn([FILE], NOW + 60_000)).toEqual({ resume: 'pick', accessToken: 'geheim', expiresIn: 3599 })
    expect(location.hash).toBe('#/settings/drive')
    expect(localStorage.length).toBe(0)
  })

  it('an ordinary address is left alone', () => {
    begin()
    expect(readReturn([FILE], NOW)).toBeNull()
    expect(location.hash).toBe('#/settings/drive')
    expect(localStorage.length).toBe(1)
  })

  it('refuses a token nobody asked for, with another state, or too late', () => {
    comeBack(token('fremd'))
    expect(readReturn([FILE], NOW)).toMatchObject({ resume: 'none', error: expect.stringContaining('gehört nicht zu diesem Gerät') })
    expect(location.hash).toBe('#/')

    begin()
    comeBack(token('fremd'))
    expect(readReturn([FILE], NOW)).not.toHaveProperty('accessToken')

    const state = begin().searchParams.get('state')!
    comeBack(token(state))
    expect(readReturn([FILE], NOW + 11 * 60_000)).not.toHaveProperty('accessToken')
    // and the answer counts only once
    comeBack(token(state))
    expect(readReturn([FILE], NOW)).not.toHaveProperty('accessToken')
  })

  it('says so when the user cancels or leaves out the permission', () => {
    let state = begin('sync').searchParams.get('state')!
    comeBack({ state, error: 'access_denied' })
    expect(readReturn([FILE], NOW)).toEqual({ resume: 'sync', error: CANCELLED })
    state = begin().searchParams.get('state')!
    comeBack(token(state, 'openid'))
    expect(readReturn([FILE], NOW)).toEqual({ resume: 'pick', error: 'Bitte den Zugriff auf Google Drive erlauben' })
  })

  it('back in the same page without a login: ends the waiting', async () => {
    const go = vi.fn()
    const leaving = leaveFor('https://example.org/', go)
    expect(go).toHaveBeenCalledWith('https://example.org/')
    window.dispatchEvent(new Event('pageshow'))
    await expect(leaving).rejects.toThrow(CANCELLED)
  })
})

describe('googleAuth on an iPad', () => {
  const load = async () => {
    vi.resetModules()
    return import('../src/drive/googleAuth')
  }
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'client')
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X)', maxTouchPoints: 5 })
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
  })

  it('stores the token on return and hands the login once to whoever goes on', async () => {
    const auth = await load()
    const state = new URL(beginLogin('client', auth.DRIVE_SCOPES, 'pick')).searchParams.get('state')!
    comeBack(token(state, auth.DRIVE_SCOPES.join(' ')))
    auth.finishLogin()
    expect(auth.storedToken()).toBe('geheim')
    expect(auth.takeLogin('sync', 'none')).toBeNull()
    expect(auth.takeLogin('pick')).toEqual({ resume: 'pick' })
    expect(auth.takeLogin('pick')).toBeNull()
  })

  it("never loads Google's login script ahead: this login does not need it", async () => {
    const auth = await load()
    auth.preloadGis(true)
    expect(document.querySelectorAll('script')).toHaveLength(0)
  })
})
