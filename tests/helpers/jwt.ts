/** Builds an UNSIGNED, obviously fake JWT for tests (the app never verifies signatures; the backend does). */
function b64url(value: unknown): string {
  return Buffer.from(JSON.stringify(value), 'utf8').toString('base64url')
}

export function makeJwt(payload: Record<string, unknown>): string {
  return `${b64url({ alg: 'none', typ: 'JWT' })}.${b64url(payload)}.fake-signature`
}

export const TEST_POOL_ID = 'us-east-2_TestPool1'
export const TEST_CLIENT_ID = 'testmobileclient0123456789'
export const TEST_ISSUER = `https://cognito-idp.us-east-2.amazonaws.com/${TEST_POOL_ID}`

export function idTokenClaims(overrides: Record<string, unknown> = {}, nowMs = Date.now()): Record<string, unknown> {
  return {
    sub: 'sub-1',
    iss: TEST_ISSUER,
    aud: TEST_CLIENT_ID,
    token_use: 'id',
    exp: Math.floor(nowMs / 1000) + 3600,
    iat: Math.floor(nowMs / 1000),
    nonce: 'nonce-1',
    email: 'alex@gmail.com',
    email_verified: true,
    given_name: 'Alex',
    family_name: 'Smith',
    'cognito:username': 'google_123',
    identities: [{ providerName: 'Google', userId: '123' }],
    ...overrides
  }
}

export function accessTokenClaims(overrides: Record<string, unknown> = {}, nowMs = Date.now()): Record<string, unknown> {
  return {
    sub: 'sub-1',
    iss: TEST_ISSUER,
    client_id: TEST_CLIENT_ID,
    token_use: 'access',
    scope: 'openid email',
    exp: Math.floor(nowMs / 1000) + 3600,
    username: 'google_123',
    ...overrides
  }
}
