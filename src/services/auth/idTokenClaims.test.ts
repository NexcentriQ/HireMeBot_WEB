import { accessTokenClaims, idTokenClaims, makeJwt, TEST_CLIENT_ID, TEST_POOL_ID } from '../../../tests/helpers/jwt'
import { decodeJwtPayload, issuerFor, toAuthUser, validateAccessToken, validateIdToken } from './idTokenClaims'

const NOW = Date.parse('2026-12-24T12:00:00Z')
const common = { userPoolId: TEST_POOL_ID, clientId: TEST_CLIENT_ID, now: NOW }

describe('decodeJwtPayload', () => {
  it('decodes a well-formed token, including non-ASCII names', () => {
    const token = makeJwt({ sub: 'a', given_name: 'José', family_name: '李雷', emoji: '🎓' })
    expect(decodeJwtPayload(token)).toMatchObject({ given_name: 'José', family_name: '李雷', emoji: '🎓' })
  })

  it.each(['', 'a.b', 'a.b.c.d', '..', 'a..c', 'not-a-jwt'])('rejects %j', (token) => {
    expect(decodeJwtPayload(token)).toBeNull()
  })

  it('rejects a payload that is not a JSON object', () => {
    const arrayPayload = `${Buffer.from('{}').toString('base64url')}.${Buffer.from('[1]').toString('base64url')}.sig`
    expect(decodeJwtPayload(arrayPayload)).toBeNull()
    expect(decodeJwtPayload('e30.@@@.sig')).toBeNull()
  })
})

describe('issuerFor', () => {
  it('derives the Cognito issuer from the pool id', () => {
    expect(issuerFor('us-east-2_AbC123')).toBe('https://cognito-idp.us-east-2.amazonaws.com/us-east-2_AbC123')
  })
})

describe('validateIdToken', () => {
  const opts = { ...common, expectedNonce: 'nonce-1' }
  const check = (overrides: Record<string, unknown>) => validateIdToken(makeJwt(idTokenClaims(overrides, NOW)), opts)

  it('accepts a token for this pool, client and nonce', () => {
    expect(check({})).toMatchObject({ ok: true })
  })

  it.each([
    ['another user pool', { iss: 'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_Other' }, 'issuer'],
    ['another app client (token substitution)', { aud: 'some-other-client' }, 'audience'],
    ['an access token passed as an ID token', { token_use: 'access' }, 'token_use'],
    ['an expired token', { exp: Math.floor(NOW / 1000) - 3600 }, 'expired'],
    ['a different nonce (replay)', { nonce: 'attacker-nonce' }, 'nonce'],
    ['a missing nonce', { nonce: undefined }, 'nonce'],
    ['a missing subject', { sub: undefined }, 'subject']
  ])('rejects %s', (_label, overrides, reason) => {
    expect(check(overrides)).toEqual({ ok: false, reason })
  })

  it('accepts an audience list that contains this client', () => {
    expect(check({ aud: ['x', TEST_CLIENT_ID] })).toMatchObject({ ok: true })
  })

  it('tolerates small clock skew but not a long-expired token', () => {
    expect(check({ exp: Math.floor(NOW / 1000) - 30 })).toMatchObject({ ok: true })
    expect(check({ exp: Math.floor(NOW / 1000) - 600 })).toMatchObject({ ok: false })
  })

  it('skips the nonce for a refreshed ID token (expectedNonce: null)', () => {
    const token = makeJwt(idTokenClaims({ nonce: undefined }, NOW))
    expect(validateIdToken(token, { ...common, expectedNonce: null })).toMatchObject({ ok: true })
  })

  it('rejects garbage', () => {
    expect(validateIdToken('garbage', opts)).toEqual({ ok: false, reason: 'malformed' })
  })
})

describe('validateAccessToken', () => {
  const check = (overrides: Record<string, unknown>) => validateAccessToken(makeJwt(accessTokenClaims(overrides, NOW)), common)

  it('accepts an access token for this pool and client with the openid scope', () => {
    expect(check({})).toMatchObject({ ok: true })
  })

  it.each([
    ['an ID token passed as an access token', { token_use: 'id' }, 'token_use'],
    ['another app client', { client_id: 'web-client' }, 'client'],
    ['another user pool', { iss: 'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_Other' }, 'issuer'],
    ['a token without the openid scope', { scope: 'email' }, 'scope'],
    ['an expired token', { exp: Math.floor(NOW / 1000) - 3600 }, 'expired']
  ])('rejects %s', (_label, overrides, reason) => {
    expect(check(overrides)).toEqual({ ok: false, reason })
  })
})

describe('toAuthUser', () => {
  it('maps the ID token claims to the signed-in identity (display/routing only)', () => {
    expect(toAuthUser(idTokenClaims())).toEqual({
      userId: 'sub-1',
      username: 'google_123',
      email: 'alex@gmail.com',
      emailVerified: true,
      givenName: 'Alex',
      familyName: 'Smith',
      identityProvider: 'Google'
    })
  })

  it('handles string booleans and a JSON-string identities claim from federated attribute mapping', () => {
    const user = toAuthUser(
      idTokenClaims({ email_verified: 'true', identities: JSON.stringify([{ providerName: 'Google' }]) })
    )
    expect(user.emailVerified).toBe(true)
    expect(user.identityProvider).toBe('Google')
  })

  it('never invents role/activation/verification fields', () => {
    expect(Object.keys(toAuthUser(idTokenClaims())).sort()).toEqual(
      ['email', 'emailVerified', 'familyName', 'givenName', 'identityProvider', 'userId', 'username'].sort()
    )
  })
})
