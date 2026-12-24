import type { AuthUser } from '@/features/auth/types'

/**
 * Claim validation for the tokens returned by the Cognito token endpoint.
 *
 * The app receives these tokens directly from the token endpoint over TLS, in
 * exchange for a PKCE-bound authorization code, so (per OpenID Connect Core
 * §3.1.3.7) TLS server validation stands in for signature verification. The
 * checks below defend against a wrong pool/client, token substitution, replay
 * and expiry. They are NOT an authorization boundary: the backend verifies
 * signatures, issuer, token use, client and scopes on every API call.
 */

type Claims = Record<string, unknown>

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function base64UrlToBytes(input: string): number[] | null {
  const clean = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '')
  if (/[^A-Za-z0-9+/]/.test(clean)) return null
  const bytes: number[] = []
  let buffer = 0
  let bits = 0
  for (const ch of clean) {
    buffer = (buffer << 6) | B64.indexOf(ch)
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
      buffer &= (1 << bits) - 1
    }
  }
  return bytes
}

function utf8Decode(bytes: number[]): string {
  let out = ''
  for (let i = 0; i < bytes.length; ) {
    const b = bytes[i++]!
    if (b < 0x80) out += String.fromCharCode(b)
    else if (b >= 0xc0 && b < 0xe0) out += String.fromCharCode(((b & 0x1f) << 6) | (bytes[i++]! & 0x3f))
    else if (b >= 0xe0 && b < 0xf0) {
      out += String.fromCharCode(((b & 0x0f) << 12) | ((bytes[i++]! & 0x3f) << 6) | (bytes[i++]! & 0x3f))
    } else {
      const cp =
        ((b & 0x07) << 18) | ((bytes[i++]! & 0x3f) << 12) | ((bytes[i++]! & 0x3f) << 6) | (bytes[i++]! & 0x3f)
      out += String.fromCodePoint(cp)
    }
  }
  return out
}

/** Decodes a JWT payload. Returns `null` for anything that is not a well-formed JWT. */
export function decodeJwtPayload(token: string): Claims | null {
  const parts = token.split('.')
  if (parts.length !== 3 || parts.some((p) => p === '')) return null
  const bytes = base64UrlToBytes(parts[1]!)
  if (!bytes) return null
  try {
    const parsed: unknown = JSON.parse(utf8Decode(bytes))
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Claims) : null
  } catch {
    return null
  }
}

export function issuerFor(userPoolId: string): string {
  const region = userPoolId.split('_')[0]
  return `https://cognito-idp.${region}.amazonaws.com/${userPoolId}`
}

export type TokenCheck<T> = { ok: true; value: T } | { ok: false; reason: string }

type CommonOptions = {
  userPoolId: string
  clientId: string
  /** Epoch ms. */
  now: number
  /** Allowed clock skew in seconds. */
  skewSeconds?: number
}

function num(claims: Claims, key: string): number | null {
  const v = claims[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

function str(claims: Claims, key: string): string | null {
  const v = claims[key]
  return typeof v === 'string' && v.trim() !== '' ? v : null
}

function checkCommon(claims: Claims, o: CommonOptions): string | null {
  if (claims.iss !== issuerFor(o.userPoolId)) return 'issuer'
  const exp = num(claims, 'exp')
  if (exp === null || exp * 1000 <= o.now - (o.skewSeconds ?? 60) * 1000) return 'expired'
  if (!str(claims, 'sub')) return 'subject'
  return null
}

export function validateIdToken(
  token: string,
  o: CommonOptions & {
    /** Required at sign-in. `null` for a refreshed ID token, which does not repeat the nonce. */
    expectedNonce: string | null
  }
): TokenCheck<Claims> {
  const claims = decodeJwtPayload(token)
  if (!claims) return { ok: false, reason: 'malformed' }
  const common = checkCommon(claims, o)
  if (common) return { ok: false, reason: common }
  if (claims.token_use !== 'id') return { ok: false, reason: 'token_use' }
  const aud = claims.aud
  if (!(aud === o.clientId || (Array.isArray(aud) && aud.includes(o.clientId)))) return { ok: false, reason: 'audience' }
  if (o.expectedNonce !== null && claims.nonce !== o.expectedNonce) return { ok: false, reason: 'nonce' }
  return { ok: true, value: claims }
}

export function validateAccessToken(token: string, o: CommonOptions): TokenCheck<Claims> {
  const claims = decodeJwtPayload(token)
  if (!claims) return { ok: false, reason: 'malformed' }
  const common = checkCommon(claims, o)
  if (common) return { ok: false, reason: common }
  if (claims.token_use !== 'access') return { ok: false, reason: 'token_use' }
  if (claims.client_id !== o.clientId) return { ok: false, reason: 'client' }
  const scopes = typeof claims.scope === 'string' ? claims.scope.split(' ') : []
  if (!scopes.includes('openid')) return { ok: false, reason: 'scope' }
  return { ok: true, value: claims }
}

function claimBoolean(claims: Claims, key: string): boolean | null {
  const value = claims[key]
  if (typeof value === 'boolean') return value
  // Federated users can receive string booleans from attribute mapping.
  if (value === 'true') return true
  if (value === 'false') return false
  return null
}

function providerFromIdentities(claims: Claims): string | null {
  let identities = claims.identities
  if (typeof identities === 'string') {
    try {
      identities = JSON.parse(identities)
    } catch {
      return null
    }
  }
  if (!Array.isArray(identities) || identities.length === 0) return null
  const first = identities[0] as { providerName?: unknown }
  return typeof first?.providerName === 'string' ? first.providerName : null
}

/** Identity for display and routing. Claims come from a validated ID token. */
export function toAuthUser(idClaims: Claims): AuthUser {
  return {
    userId: str(idClaims, 'sub') ?? '',
    username: str(idClaims, 'cognito:username') ?? str(idClaims, 'username') ?? '',
    email: str(idClaims, 'email'),
    emailVerified: claimBoolean(idClaims, 'email_verified'),
    givenName: str(idClaims, 'given_name'),
    familyName: str(idClaims, 'family_name'),
    identityProvider: providerFromIdentities(idClaims)
  }
}
