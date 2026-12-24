/**
 * Minimal client for the Cognito OAuth 2.0 token and revocation endpoints
 * (public client: no client secret is ever sent or stored).
 *
 * Failures are classified so the session layer can tell "the refresh token is
 * dead, sign out" (`rejected`) apart from "try again later, keep the session"
 * (`transient`).
 */

export type TokenResponse = {
  accessToken: string
  idToken: string | null
  /** Present on code exchange; present on refresh only if the app client rotates refresh tokens. */
  refreshToken: string | null
  /** Seconds until the access token expires. */
  expiresIn: number
}

export class TokenEndpointError extends Error {
  readonly kind: 'rejected' | 'transient'
  /** OAuth `error` code (`invalid_grant`, …) when the server returned one. Safe to log. */
  readonly oauthError: string | null

  constructor(kind: 'rejected' | 'transient', oauthError: string | null = null) {
    super(kind === 'rejected' ? 'The authorization server rejected the request.' : 'The authorization server is unreachable.')
    this.name = 'TokenEndpointError'
    this.kind = kind
    this.oauthError = oauthError
  }
}

export type EndpointDeps = {
  fetch: typeof fetch
  timeoutMs: number
}

export const DEFAULT_ENDPOINT_DEPS: EndpointDeps = {
  fetch: (...args) => globalThis.fetch(...args),
  timeoutMs: 20_000
}

export function cognitoEndpoints(domain: string) {
  const base = `https://${domain}`
  return {
    authorization: `${base}/oauth2/authorize`,
    token: `${base}/oauth2/token`,
    revocation: `${base}/oauth2/revoke`,
    endSession: `${base}/logout`
  }
}

async function postForm(url: string, form: Record<string, string>, deps: EndpointDeps): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), deps.timeoutMs)
  try {
    return await deps.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams(form).toString(),
      signal: controller.signal
    })
  } catch {
    throw new TokenEndpointError('transient')
  } finally {
    clearTimeout(timer)
  }
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await res.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? (body as Record<string, unknown>) : null
  } catch {
    return null
  }
}

async function tokenRequest(domain: string, form: Record<string, string>, deps: EndpointDeps): Promise<TokenResponse> {
  const res = await postForm(cognitoEndpoints(domain).token, form, deps)
  const body = await readJson(res)
  if (!res.ok) {
    const oauthError = typeof body?.error === 'string' ? body.error : null
    // 5xx / throttling: retry later. Any other 4xx: the grant itself is no good.
    throw new TokenEndpointError(res.status >= 500 || res.status === 429 ? 'transient' : 'rejected', oauthError)
  }
  const accessToken = body?.access_token
  const expiresIn = body?.expires_in
  if (typeof accessToken !== 'string' || typeof expiresIn !== 'number') throw new TokenEndpointError('rejected', 'invalid_response')
  return {
    accessToken,
    idToken: typeof body?.id_token === 'string' ? body.id_token : null,
    refreshToken: typeof body?.refresh_token === 'string' ? body.refresh_token : null,
    expiresIn
  }
}

export function exchangeAuthorizationCode(
  args: { domain: string; clientId: string; code: string; redirectUri: string; codeVerifier: string },
  deps: EndpointDeps = DEFAULT_ENDPOINT_DEPS
): Promise<TokenResponse> {
  return tokenRequest(
    args.domain,
    {
      grant_type: 'authorization_code',
      client_id: args.clientId,
      code: args.code,
      redirect_uri: args.redirectUri,
      code_verifier: args.codeVerifier
    },
    deps
  )
}

export function refreshTokens(
  args: { domain: string; clientId: string; refreshToken: string },
  deps: EndpointDeps = DEFAULT_ENDPOINT_DEPS
): Promise<TokenResponse> {
  return tokenRequest(
    args.domain,
    { grant_type: 'refresh_token', client_id: args.clientId, refresh_token: args.refreshToken },
    deps
  )
}

/** Best effort: revokes the refresh token (and the access tokens issued from it). Never throws. */
export async function revokeRefreshToken(
  args: { domain: string; clientId: string; refreshToken: string },
  deps: EndpointDeps = DEFAULT_ENDPOINT_DEPS
): Promise<void> {
  try {
    await postForm(cognitoEndpoints(args.domain).revocation, { token: args.refreshToken, client_id: args.clientId }, deps)
  } catch {
    // Local sign-out has already happened; the token still expires on its own.
  }
}
