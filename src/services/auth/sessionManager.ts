import type { AppConfig } from '@/config/envRules'
import { AuthServiceError, type AuthUser } from '@/features/auth/types'
import { logger } from '@/utils/logger'
import { AUTH_MESSAGES, notConfiguredError } from './authErrors'
import { toAuthUser, validateAccessToken, validateIdToken } from './idTokenClaims'
import {
  DEFAULT_ENDPOINT_DEPS,
  TokenEndpointError,
  exchangeAuthorizationCode,
  refreshTokens,
  revokeRefreshToken,
  type EndpointDeps,
  type TokenResponse
} from './tokenEndpoint'

/**
 * Owns the Cognito session of the signed-in student.
 *
 * Storage model
 * - Access and ID tokens live in memory only.
 * - The refresh token is the only persisted credential, in OS-backed secure
 *   storage. It is never copied into React state, query caches, logs or files.
 *
 * Concurrency model
 * - At most one token refresh and one interactive sign-in run at a time;
 *   concurrent callers share the in-flight promise.
 * - A `generation` counter increments on every sign-in/sign-out. A refresh
 *   that completes after the session changed is discarded, so a late response
 *   can never resurrect a signed-out session or leak into another student's.
 */

const REFRESH_KEY = 'hmb.auth.refresh'
/** Treat an access token as expired this long before it really is. */
const EXPIRY_SKEW_MS = 60_000

export type AuthorizationResult = {
  code: string
  codeVerifier: string
  nonce: string
  redirectUri: string
}

export type SignedOutReason = 'user' | 'expired'

export type SessionEvent =
  | { type: 'signedIn'; user: AuthUser }
  | { type: 'signedOut'; reason: SignedOutReason }

export type SessionDeps = {
  getConfig: () => AppConfig
  storage: {
    get: (key: string) => Promise<string | null>
    set: (key: string, value: string) => Promise<void>
    delete: (key: string) => Promise<void>
  }
  endpoints?: EndpointDeps
  now?: () => number
  /** Interactive authorize step (system browser, PKCE, state). Rejects with `AuthServiceError`. */
  authorize: (config: AppConfig) => Promise<AuthorizationResult>
  /** Ends the Cognito Hosted UI browser session so the next sign-in can pick another account. */
  endHostedSession: (config: AppConfig) => Promise<void>
}

type TokenSet = { accessToken: string; accessExpiresAt: number; user: AuthUser }

export class SessionManager {
  private tokens: TokenSet | null = null
  private generation = 0
  private refreshInFlight: Promise<TokenSet | null> | null = null
  private signInInFlight: Promise<AuthUser> | null = null
  private readonly listeners = new Set<(event: SessionEvent) => void>()
  private readonly endpoints: EndpointDeps
  private readonly now: () => number

  constructor(private readonly deps: SessionDeps) {
    this.endpoints = deps.endpoints ?? DEFAULT_ENDPOINT_DEPS
    this.now = deps.now ?? Date.now
  }

  subscribe(listener: (event: SessionEvent) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private emit(event: SessionEvent): void {
    for (const listener of [...this.listeners]) {
      try {
        listener(event)
      } catch (err) {
        logger.warn('session listener failed', err)
      }
    }
  }

  /** Identity of the in-memory session (display/routing only). */
  getUser(): AuthUser | null {
    return this.tokens?.user ?? null
  }

  private config(): AppConfig {
    try {
      return this.deps.getConfig()
    } catch {
      throw notConfiguredError()
    }
  }

  // ---------------------------------------------------------------------------
  // Restore / access token
  // ---------------------------------------------------------------------------

  /**
   * App start: rebuild the session from the stored refresh token.
   * Resolves `null` when there is no (longer a) session; rejects with
   * `AuthServiceError('NETWORK')` when that can't be determined right now. In
   * that case the stored refresh token is kept.
   */
  async restore(): Promise<AuthUser | null> {
    if (this.tokens) return this.tokens.user
    return (await this.refresh())?.user ?? null
  }

  /** A valid access token for the Bearer header, refreshing it when needed; `null` when signed out. */
  async getAccessToken(): Promise<string | null> {
    const current = this.tokens
    if (current && current.accessExpiresAt - this.now() > EXPIRY_SKEW_MS) return current.accessToken
    return (await this.refresh())?.accessToken ?? null
  }

  private refresh(): Promise<TokenSet | null> {
    if (this.refreshInFlight) return this.refreshInFlight
    const promise = this.doRefresh().finally(() => {
      if (this.refreshInFlight === promise) this.refreshInFlight = null
    })
    this.refreshInFlight = promise
    return promise
  }

  private async doRefresh(): Promise<TokenSet | null> {
    const generation = this.generation
    const config = this.config()

    let refreshToken: string | null
    try {
      refreshToken = await this.deps.storage.get(REFRESH_KEY)
    } catch (err) {
      // Keystore/Keychain unreadable: fail closed (signed out) but keep whatever is stored.
      logger.warn('secure storage read failed', err)
      return null
    }
    if (!refreshToken) {
      // Nothing to renew with. An in-memory session whose token expired is over.
      if (this.tokens) await this.endSession('expired')
      return null
    }

    let response: TokenResponse
    try {
      response = await refreshTokens({ domain: config.cognito.domain, clientId: config.cognito.clientId, refreshToken }, this.endpoints)
    } catch (err) {
      if (generation !== this.generation) return null
      if (err instanceof TokenEndpointError && err.kind === 'rejected') {
        // Expired, revoked or rotated away: the session is over.
        await this.endSession('expired')
        return null
      }
      throw new AuthServiceError('NETWORK', AUTH_MESSAGES.network)
    }
    // Signed out / replaced while the request was in flight: discard.
    if (generation !== this.generation) return null

    const previousUser = this.tokens?.user ?? null
    const next = this.acceptTokens(config, response, { expectedNonce: null, previousUser })
    if (!next) {
      await this.endSession('expired')
      return null
    }
    // Refresh-token rotation (when enabled on the app client).
    if (response.refreshToken && response.refreshToken !== refreshToken) {
      await this.persistRefreshToken(response.refreshToken)
    }
    this.tokens = next
    return next
  }

  /** Validates a token response and turns it into a session; `null` when it is not acceptable. */
  private acceptTokens(
    config: AppConfig,
    response: TokenResponse,
    opts: { expectedNonce: string | null; previousUser: AuthUser | null }
  ): TokenSet | null {
    const common = { userPoolId: config.cognito.userPoolId, clientId: config.cognito.clientId, now: this.now() }
    const access = validateAccessToken(response.accessToken, common)
    if (!access.ok) return null

    let user = opts.previousUser
    if (response.idToken) {
      const id = validateIdToken(response.idToken, { ...common, expectedNonce: opts.expectedNonce })
      if (!id.ok) return null
      user = toAuthUser(id.value)
    }
    if (!user || !user.userId) return null
    // The identity behind a session can never change without a fresh sign-in.
    if (user.userId !== access.value.sub) return null
    if (opts.previousUser && opts.previousUser.userId !== user.userId) return null

    return { accessToken: response.accessToken, accessExpiresAt: this.now() + response.expiresIn * 1000, user }
  }

  private async persistRefreshToken(token: string): Promise<boolean> {
    try {
      await this.deps.storage.set(REFRESH_KEY, token)
      return true
    } catch (err) {
      // No insecure fallback: the session works until the app is closed, then the student signs in again.
      logger.warn('secure storage write failed', err)
      return false
    }
  }

  // ---------------------------------------------------------------------------
  // Sign in / sign out
  // ---------------------------------------------------------------------------

  /**
   * Interactive Google sign-in through the Cognito Hosted UI (system browser,
   * authorization code + PKCE S256, `state` and `nonce` validated). A second
   * call while one is running shares the first.
   */
  signIn(): Promise<AuthUser> {
    if (this.signInInFlight) return this.signInInFlight
    if (this.tokens) {
      return Promise.reject(new AuthServiceError('ALREADY_SIGNED_IN', 'You’re already signed in.'))
    }
    const promise = this.doSignIn().finally(() => {
      if (this.signInInFlight === promise) this.signInInFlight = null
    })
    this.signInInFlight = promise
    return promise
  }

  isSigningIn(): boolean {
    return this.signInInFlight !== null
  }

  private async doSignIn(): Promise<AuthUser> {
    const config = this.config()
    const auth = await this.deps.authorize(config)

    let response: TokenResponse
    try {
      response = await exchangeAuthorizationCode(
        {
          domain: config.cognito.domain,
          clientId: config.cognito.clientId,
          code: auth.code,
          redirectUri: auth.redirectUri,
          codeVerifier: auth.codeVerifier
        },
        this.endpoints
      )
    } catch (err) {
      if (err instanceof TokenEndpointError && err.kind === 'transient') {
        throw new AuthServiceError('NETWORK', AUTH_MESSAGES.network)
      }
      throw new AuthServiceError('GOOGLE_SIGN_IN_FAILED', AUTH_MESSAGES.googleFailed)
    }

    // Sign-in must come with an ID token carrying our nonce.
    const session = response.idToken
      ? this.acceptTokens(config, response, { expectedNonce: auth.nonce, previousUser: null })
      : null
    if (!session) throw new AuthServiceError('INVALID_TOKEN', AUTH_MESSAGES.invalidToken)

    if (response.refreshToken) await this.persistRefreshToken(response.refreshToken)
    this.generation++
    this.tokens = session
    this.emit({ type: 'signedIn', user: session.user })
    return session.user
  }

  /**
   * Ends the session: clears memory and secure storage first (the UI reacts
   * immediately), then revokes the refresh token and ends the Hosted UI
   * browser session on a best-effort basis.
   *
   * `hostedLogout: false` skips the browser step (used when the backend
   * already rejected the session and the student just needs to sign in again).
   */
  async signOut(options: { hostedLogout?: boolean } = {}): Promise<void> {
    let refreshToken: string | null = null
    try {
      refreshToken = await this.deps.storage.get(REFRESH_KEY)
    } catch (err) {
      logger.warn('secure storage read failed during sign-out', err)
    }
    let config: AppConfig | null = null
    try {
      config = this.deps.getConfig()
    } catch {
      config = null
    }

    await this.endSession('user')

    if (!config) return
    if (refreshToken) {
      await revokeRefreshToken({ domain: config.cognito.domain, clientId: config.cognito.clientId, refreshToken }, this.endpoints)
    }
    if (options.hostedLogout !== false) {
      try {
        await this.deps.endHostedSession(config)
      } catch (err) {
        logger.warn('hosted sign-out failed', err)
      }
    }
  }

  private async endSession(reason: SignedOutReason): Promise<void> {
    this.generation++
    this.tokens = null
    this.refreshInFlight = null
    try {
      await this.deps.storage.delete(REFRESH_KEY)
    } catch (err) {
      logger.warn('secure storage delete failed', err)
      try {
        // Last resort: overwrite so the old refresh token can't revive the session.
        await this.deps.storage.set(REFRESH_KEY, '')
      } catch {
        // Nothing more can be done locally; revocation (when attempted) still kills the token.
      }
    }
    this.emit({ type: 'signedOut', reason })
  }
}
