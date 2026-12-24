import * as AuthSession from 'expo-auth-session'
import * as WebBrowser from 'expo-web-browser'
import { authorizeWithGoogle, COGNITO_OAUTH_SCOPES, endHostedSession } from './cognitoOAuth'
import type { AppConfig } from '@/config/envRules'

const mockPrompt = jest.fn()
const mockCtor = jest.fn()

jest.mock('expo-auth-session', () => ({
  ResponseType: { Code: 'code' },
  CodeChallengeMethod: { S256: 'S256' },
  AuthRequest: class {
    codeVerifier = 'verifier-123'
    constructor(config: unknown) {
      mockCtor(config)
    }
    promptAsync(discovery: unknown) {
      return mockPrompt(discovery)
    }
  }
}))
jest.mock('expo-crypto', () => ({
  getRandomBytes: (n: number) => Uint8Array.from({ length: n }, () => Math.floor(Math.random() * 256))
}))
jest.mock('expo-web-browser', () => ({ openAuthSessionAsync: jest.fn(async () => ({ type: 'success' })) }))

const config = {
  appEnv: 'development',
  cognito: {
    domain: 'hmb-dev.auth.us-east-2.amazoncognito.com',
    clientId: 'client123',
    redirectSignIn: 'hiremebot-dev://oauthredirect',
    redirectSignOut: 'hiremebot-dev://signout'
  }
} as unknown as AppConfig

beforeEach(() => {
  mockPrompt.mockReset()
  mockCtor.mockReset()
})

describe('authorizeWithGoogle', () => {
  it('uses the code flow with PKCE S256, Google, and the exact registered redirect URI', async () => {
    mockPrompt.mockResolvedValue({ type: 'success', params: { code: 'abc' } })
    await authorizeWithGoogle(config)
    const request = mockCtor.mock.calls[0]![0]
    expect(request).toMatchObject({
      clientId: 'client123',
      redirectUri: 'hiremebot-dev://oauthredirect',
      scopes: COGNITO_OAUTH_SCOPES,
      responseType: AuthSession.ResponseType.Code,
      usePKCE: true,
      codeChallengeMethod: AuthSession.CodeChallengeMethod.S256
    })
    expect(request.extraParams).toMatchObject({ identity_provider: 'Google' })
    expect(request.extraParams.nonce).toMatch(/^[0-9a-f]{32}$/)
    // Public client: no secret anywhere in the request.
    expect(JSON.stringify(request)).not.toMatch(/secret/i)
    // Authorization endpoint on the Cognito domain.
    expect(mockPrompt).toHaveBeenCalledWith({ authorizationEndpoint: 'https://hmb-dev.auth.us-east-2.amazoncognito.com/oauth2/authorize' })
  })

  it('asks for no more than openid and email', () => {
    expect(COGNITO_OAUTH_SCOPES).toEqual(['openid', 'email'])
  })

  it('returns the code with the verifier and nonce that belong to this request', async () => {
    mockPrompt.mockResolvedValue({ type: 'success', params: { code: 'abc' } })
    const result = await authorizeWithGoogle(config)
    expect(result).toMatchObject({ code: 'abc', codeVerifier: 'verifier-123', redirectUri: 'hiremebot-dev://oauthredirect' })
    expect(result.nonce).toBe(mockCtor.mock.calls[0]![0].extraParams.nonce)
  })

  it('uses a fresh nonce for every attempt', async () => {
    mockPrompt.mockResolvedValue({ type: 'success', params: { code: 'abc' } })
    const a = await authorizeWithGoogle(config)
    const b = await authorizeWithGoogle(config)
    expect(a.nonce).not.toBe(b.nonce)
  })

  it.each(['cancel', 'dismiss'])('maps %s to a cancellation', async (type) => {
    mockPrompt.mockResolvedValue({ type })
    await expect(authorizeWithGoogle(config)).rejects.toMatchObject({ code: 'GOOGLE_CANCELLED' })
  })

  it('maps a concurrent browser session to "in progress"', async () => {
    mockPrompt.mockResolvedValue({ type: 'locked' })
    await expect(authorizeWithGoogle(config)).rejects.toMatchObject({ code: 'SIGN_IN_IN_PROGRESS' })
  })

  it('maps access_denied at Google to a cancellation', async () => {
    mockPrompt.mockResolvedValue({ type: 'error', error: { code: 'access_denied' }, params: {} })
    await expect(authorizeWithGoogle(config)).rejects.toMatchObject({ code: 'GOOGLE_CANCELLED' })
  })

  it('rejects a callback whose state does not match', async () => {
    mockPrompt.mockResolvedValue({ type: 'error', error: { code: 'state_mismatch' }, params: {} })
    await expect(authorizeWithGoogle(config)).rejects.toMatchObject({ code: 'INVALID_STATE' })
  })

  it('rejects a "success" without a code', async () => {
    mockPrompt.mockResolvedValue({ type: 'success', params: {} })
    await expect(authorizeWithGoogle(config)).rejects.toMatchObject({ code: 'GOOGLE_SIGN_IN_FAILED' })
  })

  it('hides raw exception text (it can contain the redirect URL and code)', async () => {
    mockPrompt.mockRejectedValue(new Error('hiremebot-dev://oauthredirect?code=SECRETCODE'))
    const err = await authorizeWithGoogle(config).catch((e: unknown) => e)
    expect(err).toMatchObject({ code: 'GOOGLE_SIGN_IN_FAILED' })
    expect((err as Error).message).not.toContain('SECRETCODE')
  })
})

describe('endHostedSession', () => {
  it('ends the Cognito browser session so another account can be chosen next time', async () => {
    await endHostedSession(config)
    const [url, returnUrl] = (WebBrowser.openAuthSessionAsync as jest.Mock).mock.calls[0]!
    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://hmb-dev.auth.us-east-2.amazoncognito.com/logout')
    expect(parsed.searchParams.get('client_id')).toBe('client123')
    expect(parsed.searchParams.get('logout_uri')).toBe('hiremebot-dev://signout')
    expect(returnUrl).toBe('hiremebot-dev://signout')
  })
})
