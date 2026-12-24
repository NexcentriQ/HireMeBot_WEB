import type { AppConfig } from '@/config/envRules'
import { AuthServiceError } from '@/features/auth/types'
import { accessTokenClaims, idTokenClaims, makeJwt, TEST_CLIENT_ID, TEST_POOL_ID } from '../../../tests/helpers/jwt'
import { SessionManager, type SessionEvent } from './sessionManager'

const NOW = Date.parse('2026-12-24T12:00:00Z')
const REFRESH_KEY = 'hmb.auth.refresh'

const CONFIG: AppConfig = {
  appEnv: 'development',
  apiBaseUrl: 'https://api-dev.copilotnora.com',
  cognito: {
    userPoolId: TEST_POOL_ID,
    clientId: TEST_CLIENT_ID,
    domain: 'test.auth.us-east-2.amazoncognito.com',
    scheme: 'hiremebot-dev',
    redirectSignIn: 'hiremebot-dev://oauthredirect',
    redirectSignOut: 'hiremebot-dev://signout'
  },
  documentHosts: []
}

type TokenOpts = { at?: number; sub?: string; nonce?: string | null; refreshToken?: string | null; idToken?: boolean; expiresIn?: number }

function tokenBody(opts: TokenOpts = {}) {
  const sub = opts.sub ?? 'sub-1'
  const at = opts.at ?? NOW
  return {
    access_token: makeJwt(accessTokenClaims({ sub }, at)),
    id_token:
      opts.idToken === false
        ? undefined
        : makeJwt(idTokenClaims({ sub, nonce: opts.nonce === null ? undefined : (opts.nonce ?? 'nonce-1') }, at)),
    refresh_token: opts.refreshToken === null ? undefined : (opts.refreshToken ?? 'refresh-1'),
    expires_in: opts.expiresIn ?? 3600,
    token_type: 'Bearer'
  }
}

const ok = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
const fail = (status: number, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

function form(call: unknown[]): URLSearchParams {
  return new URLSearchParams(String((call[1] as RequestInit).body))
}

function harness(opts: { initialRefreshToken?: string } = {}) {
  const store = new Map<string, string>()
  if (opts.initialRefreshToken) store.set(REFRESH_KEY, opts.initialRefreshToken)
  const state = { now: NOW }
  const fetchMock = jest.fn<Promise<Response>, [string, RequestInit]>()
  const storage = {
    get: jest.fn(async (key: string) => store.get(key) ?? null),
    set: jest.fn(async (key: string, value: string) => void store.set(key, value)),
    delete: jest.fn(async (key: string) => void store.delete(key))
  }
  const authorize = jest.fn(async () => ({
    code: 'auth-code-1',
    codeVerifier: 'verifier-1',
    nonce: 'nonce-1',
    redirectUri: CONFIG.cognito.redirectSignIn
  }))
  const endHostedSession = jest.fn(async () => {})
  const manager = new SessionManager({
    getConfig: () => CONFIG,
    storage,
    endpoints: { fetch: fetchMock as unknown as typeof fetch, timeoutMs: 1000 },
    now: () => state.now,
    authorize,
    endHostedSession
  })
  const events: SessionEvent[] = []
  manager.subscribe((e) => events.push(e))
  return { manager, store, state, fetchMock, storage, authorize, endHostedSession, events }
}

const grant = (h: ReturnType<typeof harness>, type: string) =>
  h.fetchMock.mock.calls.filter((c) => c[0].endsWith('/oauth2/token') && form(c).get('grant_type') === type)

describe('interactive sign-in', () => {
  it('exchanges the code with the PKCE verifier, validates tokens, persists ONLY the refresh token, and signs in', async () => {
    const h = harness()
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody()))

    const user = await h.manager.signIn()

    expect(user).toMatchObject({ userId: 'sub-1', email: 'alex@gmail.com', identityProvider: 'Google' })
    const [url, init] = h.fetchMock.mock.calls[0]!
    expect(url).toBe('https://test.auth.us-east-2.amazoncognito.com/oauth2/token')
    expect(init.method).toBe('POST')
    const body = form(h.fetchMock.mock.calls[0]!)
    expect(Object.fromEntries(body)).toEqual({
      grant_type: 'authorization_code',
      client_id: TEST_CLIENT_ID,
      code: 'auth-code-1',
      redirect_uri: 'hiremebot-dev://oauthredirect',
      code_verifier: 'verifier-1'
    })
    // Public client: no client secret is ever sent.
    expect(body.has('client_secret')).toBe(false)
    expect(new Headers(init.headers).has('Authorization')).toBe(false)

    expect([...h.store.keys()]).toEqual([REFRESH_KEY])
    expect(h.store.get(REFRESH_KEY)).toBe('refresh-1')
    expect(h.events).toEqual([{ type: 'signedIn', user }])
    expect(await h.manager.getAccessToken()).toBe(tokenBody().access_token)
  })

  it('never writes the access or ID token to storage', async () => {
    const h = harness()
    const body = tokenBody()
    h.fetchMock.mockResolvedValueOnce(ok(body))
    await h.manager.signIn()
    const stored = [...h.store.values()].join('|')
    expect(stored).not.toContain(body.access_token)
    expect(stored).not.toContain(body.id_token as string)
  })

  it('propagates a cancelled Google sign-in without touching the token endpoint or storage', async () => {
    const h = harness()
    h.authorize.mockRejectedValueOnce(new AuthServiceError('GOOGLE_CANCELLED', 'cancelled'))
    await expect(h.manager.signIn()).rejects.toMatchObject({ code: 'GOOGLE_CANCELLED' })
    expect(h.fetchMock).not.toHaveBeenCalled()
    expect(h.store.size).toBe(0)
    expect(h.events).toEqual([])
    expect(h.manager.getUser()).toBeNull()
  })

  it('rejects an ID token whose nonce does not match (replayed/injected response)', async () => {
    const h = harness()
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ nonce: 'attacker-nonce' })))
    await expect(h.manager.signIn()).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    expect(h.store.size).toBe(0)
    expect(h.manager.getUser()).toBeNull()
  })

  it('rejects a response without an ID token or without the nonce', async () => {
    const a = harness()
    a.fetchMock.mockResolvedValueOnce(ok(tokenBody({ idToken: false })))
    await expect(a.manager.signIn()).rejects.toMatchObject({ code: 'INVALID_TOKEN' })

    const b = harness()
    b.fetchMock.mockResolvedValueOnce(ok(tokenBody({ nonce: null })))
    await expect(b.manager.signIn()).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
  })

  it('rejects tokens whose subject differs between the access and ID token', async () => {
    const h = harness()
    const body = tokenBody()
    body.access_token = makeJwt(accessTokenClaims({ sub: 'someone-else' }, NOW))
    h.fetchMock.mockResolvedValueOnce(ok(body))
    await expect(h.manager.signIn()).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
    expect(h.manager.getUser()).toBeNull()
  })

  it('rejects an access token minted for another app client', async () => {
    const h = harness()
    const body = tokenBody()
    body.access_token = makeJwt(accessTokenClaims({ client_id: 'web-client' }, NOW))
    h.fetchMock.mockResolvedValueOnce(ok(body))
    await expect(h.manager.signIn()).rejects.toMatchObject({ code: 'INVALID_TOKEN' })
  })

  it('maps an OAuth error from the token endpoint to a sign-in failure, and a network failure to NETWORK', async () => {
    const a = harness()
    a.fetchMock.mockResolvedValueOnce(fail(400, { error: 'invalid_grant' }))
    await expect(a.manager.signIn()).rejects.toMatchObject({ code: 'GOOGLE_SIGN_IN_FAILED' })

    const b = harness()
    b.fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'))
    await expect(b.manager.signIn()).rejects.toMatchObject({ code: 'NETWORK' })
    expect(b.store.size).toBe(0)
  })

  it('shares one browser session between overlapping sign-in attempts (double tap)', async () => {
    const h = harness()
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody()))
    const [a, b] = await Promise.all([h.manager.signIn(), h.manager.signIn()])
    expect(a).toBe(b)
    expect(h.authorize).toHaveBeenCalledTimes(1)
    expect(grant(h, 'authorization_code')).toHaveLength(1)
  })

  it('can sign in again after a failed attempt', async () => {
    const h = harness()
    h.authorize.mockRejectedValueOnce(new AuthServiceError('GOOGLE_CANCELLED', 'cancelled'))
    await expect(h.manager.signIn()).rejects.toBeDefined()
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody()))
    await expect(h.manager.signIn()).resolves.toMatchObject({ userId: 'sub-1' })
  })

  it('refuses a second sign-in while a session exists', async () => {
    const h = harness()
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody()))
    await h.manager.signIn()
    await expect(h.manager.signIn()).rejects.toMatchObject({ code: 'ALREADY_SIGNED_IN' })
  })

  it('still signs in (in memory only) when secure storage cannot be written — no insecure fallback', async () => {
    const h = harness()
    h.storage.set.mockRejectedValueOnce(new Error('keystore unavailable'))
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody()))
    await expect(h.manager.signIn()).resolves.toMatchObject({ userId: 'sub-1' })
    expect(h.store.size).toBe(0)
  })
})

describe('session restoration (app start)', () => {
  it('restores the session from the stored refresh token', async () => {
    const h = harness({ initialRefreshToken: 'refresh-0' })
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ refreshToken: null })))

    const user = await h.manager.restore()

    expect(user).toMatchObject({ userId: 'sub-1' })
    const body = form(h.fetchMock.mock.calls[0]!)
    expect(Object.fromEntries(body)).toEqual({ grant_type: 'refresh_token', client_id: TEST_CLIENT_ID, refresh_token: 'refresh-0' })
    expect(h.store.get(REFRESH_KEY)).toBe('refresh-0') // not rotated: unchanged
    expect(h.events).toEqual([]) // restoration is not a new sign-in
  })

  it('is signed out when nothing is stored, without calling the network', async () => {
    const h = harness()
    expect(await h.manager.restore()).toBeNull()
    expect(h.fetchMock).not.toHaveBeenCalled()
    expect(await h.manager.getAccessToken()).toBeNull()
  })

  it('treats a revoked/expired refresh token as a finished session: clears storage and announces it', async () => {
    const h = harness({ initialRefreshToken: 'refresh-dead' })
    h.fetchMock.mockResolvedValueOnce(fail(400, { error: 'invalid_grant' }))

    expect(await h.manager.restore()).toBeNull()

    expect(h.store.size).toBe(0)
    expect(h.events).toEqual([{ type: 'signedOut', reason: 'expired' }])
    // And it does not keep retrying with the dead token.
    expect(await h.manager.getAccessToken()).toBeNull()
    expect(h.fetchMock).toHaveBeenCalledTimes(1)
  })

  it.each([
    ['the network is down', () => Promise.reject(new TypeError('Network request failed'))],
    ['the server is unavailable (503)', () => Promise.resolve(fail(503))],
    ['the server is throttling (429)', () => Promise.resolve(fail(429))]
  ])('keeps the stored session and reports NETWORK when %s', async (_label, respond) => {
    const h = harness({ initialRefreshToken: 'refresh-0' })
    h.fetchMock.mockImplementationOnce(respond)

    await expect(h.manager.restore()).rejects.toMatchObject({ code: 'NETWORK' })

    expect(h.store.get(REFRESH_KEY)).toBe('refresh-0')
    expect(h.events).toEqual([])
    // Back online: the same stored token works.
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ refreshToken: null })))
    await expect(h.manager.restore()).resolves.toMatchObject({ userId: 'sub-1' })
  })

  it('fails closed (signed out) but keeps the data when secure storage cannot be read', async () => {
    const h = harness({ initialRefreshToken: 'refresh-0' })
    h.storage.get.mockRejectedValueOnce(new Error('keystore unavailable'))
    expect(await h.manager.restore()).toBeNull()
    expect(h.fetchMock).not.toHaveBeenCalled()
    expect(h.store.get(REFRESH_KEY)).toBe('refresh-0')
  })

  it('ends the session if the refreshed tokens belong to a different identity', async () => {
    const h = harness({ initialRefreshToken: 'refresh-0' })
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ refreshToken: null })))
    await h.manager.restore()
    h.state.now += 2 * 3600_000 // access token now expired
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ at: h.state.now, sub: 'sub-2', refreshToken: null })))

    expect(await h.manager.getAccessToken()).toBeNull()
    expect(h.manager.getUser()).toBeNull()
    expect(h.store.size).toBe(0)
  })

  it('rejects refreshed tokens that fail validation (wrong client) and signs out', async () => {
    const h = harness({ initialRefreshToken: 'refresh-0' })
    const body = tokenBody({ refreshToken: null })
    body.access_token = makeJwt(accessTokenClaims({ client_id: 'web-client' }, NOW))
    h.fetchMock.mockResolvedValueOnce(ok(body))
    expect(await h.manager.restore()).toBeNull()
    expect(h.store.size).toBe(0)
  })
})

describe('access tokens', () => {
  async function signedIn() {
    const h = harness()
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody()))
    await h.manager.signIn()
    h.fetchMock.mockClear()
    return h
  }

  it('serves the cached access token without touching the network while it is fresh', async () => {
    const h = await signedIn()
    await h.manager.getAccessToken()
    await h.manager.getAccessToken()
    expect(h.fetchMock).not.toHaveBeenCalled()
  })

  it('renews an expired (or about-to-expire) access token with the refresh token', async () => {
    const h = await signedIn()
    h.state.now += 3600_000 - 30_000 // 30 s left: inside the 60 s skew
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ at: h.state.now, refreshToken: null })))
    expect(await h.manager.getAccessToken()).toBeTruthy()
    expect(grant(h, 'refresh_token')).toHaveLength(1)
  })

  it('runs ONE refresh for any number of concurrent callers (no refresh race)', async () => {
    const h = await signedIn()
    h.state.now += 2 * 3600_000
    let release!: (r: Response) => void
    h.fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (release = resolve)))

    const calls = [h.manager.getAccessToken(), h.manager.getAccessToken(), h.manager.getAccessToken()]
    await new Promise((r) => setImmediate(r))
    release(ok(tokenBody({ at: h.state.now, refreshToken: null })))
    const tokens = await Promise.all(calls)

    expect(grant(h, 'refresh_token')).toHaveLength(1)
    expect(new Set(tokens).size).toBe(1)
    expect(tokens[0]).toBeTruthy()
  })

  it('persists a rotated refresh token', async () => {
    const h = await signedIn()
    h.state.now += 2 * 3600_000
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ at: h.state.now, refreshToken: 'refresh-2' })))
    await h.manager.getAccessToken()
    expect(h.store.get(REFRESH_KEY)).toBe('refresh-2')
  })

  it('a failed refresh (revoked) signs the student out and announces expiry', async () => {
    const h = await signedIn()
    h.events.length = 0
    h.state.now += 2 * 3600_000
    h.fetchMock.mockResolvedValueOnce(fail(400, { error: 'invalid_grant' }))
    expect(await h.manager.getAccessToken()).toBeNull()
    expect(h.manager.getUser()).toBeNull()
    expect(h.store.size).toBe(0)
    expect(h.events).toEqual([{ type: 'signedOut', reason: 'expired' }])
  })

  it('a refresh that fails because of the network throws NETWORK and keeps the session', async () => {
    const h = await signedIn()
    h.state.now += 2 * 3600_000
    h.fetchMock.mockRejectedValueOnce(new TypeError('Network request failed'))
    await expect(h.manager.getAccessToken()).rejects.toMatchObject({ code: 'NETWORK' })
    expect(h.manager.getUser()).not.toBeNull()
    expect(h.store.get(REFRESH_KEY)).toBe('refresh-1')
  })

  it('discards a refresh that completes after sign-out (a late response cannot resurrect the session)', async () => {
    const h = await signedIn()
    h.state.now += 2 * 3600_000
    let release!: (r: Response) => void
    h.fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => (release = resolve)))
    const pending = h.manager.getAccessToken()
    await new Promise((r) => setImmediate(r))

    h.fetchMock.mockResolvedValueOnce(ok({})) // revoke
    await h.manager.signOut({ hostedLogout: false })
    release(ok(tokenBody({ at: h.state.now, refreshToken: 'refresh-late' })))

    expect(await pending).toBeNull()
    expect(h.manager.getUser()).toBeNull()
    expect(h.store.size).toBe(0)
  })
})

describe('sign-out', () => {
  async function signedIn() {
    const h = harness()
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody()))
    await h.manager.signIn()
    h.fetchMock.mockClear()
    h.events.length = 0
    return h
  }

  it('clears local credentials first, revokes the refresh token, and ends the Hosted UI session', async () => {
    const h = await signedIn()
    const order: string[] = []
    h.storage.delete.mockImplementation(async (key: string) => {
      order.push('local-clear')
      h.store.delete(key)
    })
    h.fetchMock.mockImplementation(async (url: string) => {
      order.push(url.endsWith('/oauth2/revoke') ? 'revoke' : 'other')
      return ok({})
    })
    h.endHostedSession.mockImplementation(async () => void order.push('hosted-logout'))

    await h.manager.signOut()

    expect(order).toEqual(['local-clear', 'revoke', 'hosted-logout'])
    expect(h.store.size).toBe(0)
    expect(h.manager.getUser()).toBeNull()
    expect(await h.manager.getAccessToken()).toBeNull()
    expect(h.events).toEqual([{ type: 'signedOut', reason: 'user' }])
    const revoke = h.fetchMock.mock.calls.find((c) => c[0].endsWith('/oauth2/revoke'))!
    expect(Object.fromEntries(form(revoke))).toEqual({ token: 'refresh-1', client_id: TEST_CLIENT_ID })
    expect(h.endHostedSession).toHaveBeenCalledWith(CONFIG)
  })

  it('skips the browser step when asked (backend already rejected the session)', async () => {
    const h = await signedIn()
    h.fetchMock.mockResolvedValue(ok({}))
    await h.manager.signOut({ hostedLogout: false })
    expect(h.endHostedSession).not.toHaveBeenCalled()
    expect(h.store.size).toBe(0)
  })

  it('still signs out locally when revocation or the browser step fails', async () => {
    const h = await signedIn()
    h.fetchMock.mockRejectedValue(new TypeError('Network request failed'))
    h.endHostedSession.mockRejectedValueOnce(new Error('browser unavailable'))
    await expect(h.manager.signOut()).resolves.toBeUndefined()
    expect(h.store.size).toBe(0)
    expect(h.manager.getUser()).toBeNull()
  })

  it('overwrites the stored token if it cannot be deleted, so it cannot revive the session', async () => {
    const h = await signedIn()
    h.fetchMock.mockResolvedValue(ok({}))
    h.storage.delete.mockRejectedValueOnce(new Error('keystore unavailable'))
    await h.manager.signOut({ hostedLogout: false })
    expect(h.store.get(REFRESH_KEY)).toBe('')
    const next = harness()
    next.store.set(REFRESH_KEY, h.store.get(REFRESH_KEY)!)
    expect(await next.manager.restore()).toBeNull()
  })

  it('allows a different student to sign in afterwards without inheriting anything', async () => {
    const h = await signedIn()
    h.fetchMock.mockResolvedValue(ok({}))
    await h.manager.signOut({ hostedLogout: false })
    h.fetchMock.mockResolvedValueOnce(ok(tokenBody({ sub: 'sub-2', refreshToken: 'refresh-b' })))
    const user = await h.manager.signIn()
    expect(user.userId).toBe('sub-2')
    expect(h.store.get(REFRESH_KEY)).toBe('refresh-b')
  })
})

describe('configuration', () => {
  it('fails with NOT_CONFIGURED (and no request) when the app configuration is invalid', async () => {
    const h = harness()
    const broken = new SessionManager({
      getConfig: () => {
        throw new Error('bad config')
      },
      storage: h.storage,
      authorize: h.authorize,
      endHostedSession: h.endHostedSession
    })
    await expect(broken.signIn()).rejects.toMatchObject({ code: 'NOT_CONFIGURED' })
    expect(h.authorize).not.toHaveBeenCalled()
  })
})
