/**
 * Typed, validated access to the public (VITE_-prefixed) environment vars
 * the frontend consumes at runtime. All reads happen through this module so
 * missing or malformed configuration surfaces as one clear error instead of
 * silently falling back to an unintended default.
 *
 * The reader is intentionally LAZY — it re-evaluates on every call. This
 * lets tests use `vi.stubEnv` to switch modes between suites without
 * needing to reset module caches.
 *
 * This is NOT a place for secrets — only non-secret public configuration
 * lives in VITE_* variables (they are embedded into the client bundle).
 */

export type AppEnv = {
  API_BASE_URL: string | undefined
}

/**
 * Which deployment this bundle was built for. Set by the committed
 * `.env.localdev` / `.env.development` / `.env.production` files and
 * cross-checked against the Vite mode at build time (config/envRules.ts), so a
 * deployed bundle can never carry a mismatching value.
 */
export type AppEnvironment = 'local' | 'development' | 'production'

/**
 * The build's environment, or `undefined` when unset/unsupported (e.g. unit
 * tests). Deliberately no default: an unlabeled build must not masquerade as one.
 */
export function appEnvironment(): AppEnvironment | undefined {
  const value = (import.meta.env.VITE_APP_ENV as string | undefined)?.trim()
  return value === 'local' || value === 'development' || value === 'production' ? value : undefined
}

function readString(raw: string | undefined): string | undefined {
  const trimmed = (raw ?? '').trim()
  return trimmed === '' ? undefined : trimmed
}

/**
 * Returns the current env snapshot. Call every time rather than caching —
 * the import.meta.env object is live under Vitest's `vi.stubEnv`.
 */
export function env(): AppEnv {
  return {
    API_BASE_URL: readString(import.meta.env.VITE_API_BASE_URL as string | undefined)
  }
}

/**
 * Public Amazon Cognito settings consumed by the Amplify configuration in
 * `src/features/auth/amplifyConfig.ts`. None of these are secrets: the app
 * client is a public client (no client secret) and these values ship in the
 * browser bundle by design. The Google OAuth client secret lives only inside
 * the Cognito user pool's identity-provider configuration in AWS.
 */
export type CognitoEnv = {
  userPoolId: string | undefined
  clientId: string | undefined
  /** Cognito domain without scheme or trailing slash, e.g. `xyz.auth.us-east-2.amazoncognito.com`. */
  domain: string | undefined
  /** Allowed OAuth callback URL(s). Comma-separated values are supported. */
  redirectSignIn: string[]
  /** Allowed sign-out URL(s). Comma-separated values are supported. */
  redirectSignOut: string[]
}

function readUrlList(raw: string | undefined): string[] {
  return (raw ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v !== '')
}

function normalizeDomain(raw: string | undefined): string | undefined {
  const value = readString(raw)
  if (!value) return undefined
  // Amplify expects the bare host. Tolerate a pasted `https://…/` value.
  return value.replace(/^https?:\/\//i, '').replace(/\/+$/, '')
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' || url.protocol === 'http:'
  } catch {
    return false
  }
}

/** Lazy snapshot of the Cognito env vars (re-evaluated on every call, like `env()`). */
export function cognitoEnv(): CognitoEnv {
  return {
    userPoolId: readString(import.meta.env.VITE_COGNITO_USER_POOL_ID as string | undefined),
    clientId: readString(import.meta.env.VITE_COGNITO_CLIENT_ID as string | undefined),
    domain: normalizeDomain(import.meta.env.VITE_COGNITO_DOMAIN as string | undefined),
    redirectSignIn: readUrlList(import.meta.env.VITE_COGNITO_REDIRECT_URL as string | undefined),
    redirectSignOut: readUrlList(import.meta.env.VITE_COGNITO_SIGNOUT_URL as string | undefined)
  }
}

/**
 * Names of Cognito env vars that are missing or malformed. Empty when the
 * configuration is usable.
 */
export function missingCognitoEnv(current: CognitoEnv = cognitoEnv()): string[] {
  const missing: string[] = []
  if (!current.userPoolId) missing.push('VITE_COGNITO_USER_POOL_ID')
  if (!current.clientId) missing.push('VITE_COGNITO_CLIENT_ID')
  if (!current.domain) missing.push('VITE_COGNITO_DOMAIN')
  if (current.redirectSignIn.length === 0 || !current.redirectSignIn.every(isHttpUrl)) {
    missing.push('VITE_COGNITO_REDIRECT_URL')
  }
  if (current.redirectSignOut.length === 0 || !current.redirectSignOut.every(isHttpUrl)) {
    missing.push('VITE_COGNITO_SIGNOUT_URL')
  }
  return missing
}

/**
 * Endpoints of the student account API (`GET /api/v1/auth/me`,
 * `POST /api/v1/students/register`). See STUDENT_AUTH_API.md.
 *
 * Resolution order per endpoint:
 *   1. Full URL override (`VITE_ACCOUNT_LOOKUP_URL` / `VITE_STUDENT_REGISTRATION_URL`),
 *      i.e. the deployed stack outputs `AccountLookupUrl` / `StudentRegistrationUrl`.
 *   2. `VITE_API_BASE_URL` + the documented path (local: `http://127.0.0.1:3000`).
 *   3. Same-origin relative path (the Vite dev proxy forwards `/api`).
 *
 * These calls authenticate with the Cognito access token.
 */
export type AccountApiEnv = {
  lookupUrl: string
  registrationUrl: string
  /** True when at least one source above was explicitly configured. */
  configured: boolean
}

export const ACCOUNT_LOOKUP_PATH = '/api/v1/auth/me'
export const STUDENT_REGISTRATION_PATH = '/api/v1/students/register'

function joinBase(base: string | undefined, path: string): string {
  if (!base) return path
  return `${base.replace(/\/+$/, '')}${path}`
}

export function accountApiEnv(): AccountApiEnv {
  const base = readString(import.meta.env.VITE_API_BASE_URL as string | undefined)
  const lookupOverride = readString(import.meta.env.VITE_ACCOUNT_LOOKUP_URL as string | undefined)
  const registrationOverride = readString(import.meta.env.VITE_STUDENT_REGISTRATION_URL as string | undefined)
  return {
    lookupUrl: lookupOverride ?? joinBase(base, ACCOUNT_LOOKUP_PATH),
    registrationUrl: registrationOverride ?? joinBase(base, STUDENT_REGISTRATION_PATH),
    configured: Boolean(base || (lookupOverride && registrationOverride))
  }
}

/**
 * Thrown when a DEV or PROD bundle has no backend URL. Those builds must talk
 * to their own API origin; there is no same-origin or localhost fallback.
 * (The build already fails in this case — this is the runtime backstop.)
 */
export class MissingApiBaseUrlError extends Error {
  constructor() {
    super('VITE_API_BASE_URL is not configured for this deployment; refusing to guess a backend.')
    this.name = 'MissingApiBaseUrlError'
  }
}

/**
 * Backend base URL for student API calls (the account API resolves its own
 * URLs through `accountApiEnv()`).
 *
 * - DEV / PROD bundles: `VITE_API_BASE_URL` is mandatory (`MissingApiBaseUrlError` otherwise).
 * - LOCAL (`npm run dev`): empty means same-origin `/api`, which the Vite dev
 *   proxy forwards to the local backend (or the DEV API).
 */
export function apiBaseUrl(): string {
  const base = env().API_BASE_URL
  if (base) return base
  const environment = appEnvironment()
  if (environment === 'development' || environment === 'production') throw new MissingApiBaseUrlError()
  return ''
}
