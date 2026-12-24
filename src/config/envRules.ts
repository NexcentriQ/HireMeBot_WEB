/**
 * Environment rules for the HireMeBot student mobile app.
 *
 * Pure functions only (no fs / process / React Native access) so the very same
 * rules run in three places:
 *   - `app.config.ts`        at build time (fails a mis-configured DEV/PROD build),
 *   - `src/config/env.ts`    at runtime (fails safe instead of guessing a backend),
 *   - Jest tests and `scripts/verify-env-matrix.mjs`.
 *
 * The EXPECTED environment of a cloud build comes from the EAS build profile,
 * never from the values being validated, so a production build whose APP_ENV
 * and API URL were both mistakenly set to DEV still fails.
 *
 * Messages name variables, never print their values.
 *
 * Everything validated here is PUBLIC configuration: it is embedded in the app
 * binary and visible to anyone who unpacks it. Never put a secret in it.
 */

export type AppEnvName = 'local' | 'development' | 'production'

export const APP_ENV_NAMES: readonly AppEnvName[] = ['local', 'development', 'production']

/** EAS build profile (eas.json) → the only environment it may produce. */
export const APP_ENV_FOR_EAS_PROFILE: Readonly<Record<string, AppEnvName>> = {
  development: 'development',
  preview: 'development',
  production: 'production'
}

export type AppIdentity = {
  displayName: string
  /** iOS bundle identifier and Android application id. */
  applicationId: string
  /** Custom URL scheme. Also the OAuth redirect scheme registered on the Cognito app client. */
  scheme: string
}

/**
 * Application identity per environment, so DEV and PROD builds can coexist on
 * one device. LOCAL development builds reuse the DEV identity (and therefore
 * the DEV Cognito app client's registered redirect URIs).
 */
export const APP_IDENTITIES: Readonly<Record<AppEnvName, AppIdentity>> = {
  production: { displayName: 'HireMeBot', applicationId: 'com.copilotnora.student', scheme: 'hiremebot' },
  development: { displayName: 'HireMeBot Dev', applicationId: 'com.copilotnora.student.dev', scheme: 'hiremebot-dev' },
  local: { displayName: 'HireMeBot Dev', applicationId: 'com.copilotnora.student.dev', scheme: 'hiremebot-dev' }
}

/** Paths appended to the app scheme. Both must be registered on the Cognito app client. */
export const OAUTH_REDIRECT_PATH = 'oauthredirect'
export const OAUTH_SIGNOUT_PATH = 'signout'

/** The only backend each deployed environment may talk to. */
export const DEPLOYED_API_ORIGINS: Readonly<Record<'development' | 'production', string>> = {
  development: 'https://api-dev.copilotnora.com',
  production: 'https://api.copilotnora.com'
}

/** Names of the public build-time variables (read by app.config.ts). */
export const ENV_VAR_NAMES = {
  appEnv: 'APP_ENV',
  apiBaseUrl: 'API_BASE_URL',
  cognitoUserPoolId: 'COGNITO_USER_POOL_ID',
  cognitoClientId: 'COGNITO_CLIENT_ID',
  cognitoDomain: 'COGNITO_DOMAIN',
  documentHosts: 'DOCUMENT_HOST_ALLOWLIST'
} as const

/** Variables that used to switch the app away from the real backend, or bypass auth. */
const REMOVED_VARS: readonly string[] = [
  'STUDENT_API_MODE',
  'VITE_STUDENT_API_MODE',
  'EXPO_PUBLIC_STUDENT_API_MODE',
  'DEV_STUDENT_ID',
  'EXPO_PUBLIC_DEV_STUDENT_ID',
  'EXPO_PUBLIC_DEV_AUTH_BYPASS'
]

/** Public (`EXPO_PUBLIC_*`) variables must never look like secrets. */
const SECRET_NAME_PATTERN = /SECRET|PASSWORD|PASSWD|PRIVATE|ACCESS_KEY|API_KEY|TOKEN|CREDENTIAL|OPENAI/i

/** Values copied straight from `.env.example`. */
const PLACEHOLDER_PATTERN = /x{4,}|your-domain|<[^>]+>|changeme/i

export type RawEnv = Readonly<Record<string, string | undefined>>

/** Raw, still-unvalidated configuration values (the shape stored in `expo.extra`). */
export type RawConfigValues = {
  appEnv?: string
  apiBaseUrl?: string
  cognitoUserPoolId?: string
  cognitoClientId?: string
  cognitoDomain?: string
  /** Comma-separated host patterns (`example.com`, `*.example.com`). */
  documentHosts?: string
}

export type AppConfig = {
  appEnv: AppEnvName
  /** Backend origin, no trailing slash. */
  apiBaseUrl: string
  cognito: {
    userPoolId: string
    clientId: string
    /** Bare host, e.g. `xyz.auth.us-east-2.amazoncognito.com`. */
    domain: string
    scheme: string
    redirectSignIn: string
    redirectSignOut: string
  }
  /** Hosts a student document may be downloaded from. Empty = documents are blocked. */
  documentHosts: readonly string[]
}

export type ConfigResult = { ok: true; config: AppConfig } | { ok: false; problems: string[] }

function clean(raw: string | undefined): string {
  return (raw ?? '').trim()
}

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw)
  } catch {
    return null
  }
}

/** localhost, loopback, Android emulator host alias, and RFC 1918 LAN addresses. */
export function isLocalNetworkHost(hostname: string): boolean {
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '10.0.2.2') return true
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(hostname)
  if (!m) return false
  const [a, b] = [Number(m[1]), Number(m[2])]
  return a === 10 || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)
}

function describeOrigin(url: URL): string {
  if (isLocalNetworkHost(url.hostname)) return 'a local network address'
  if (url.origin === DEPLOYED_API_ORIGINS.production) return 'the PROD environment'
  if (url.origin === DEPLOYED_API_ORIGINS.development) return 'the DEV environment'
  return 'an unrecognised origin'
}

export function parseDocumentHosts(raw: string | undefined): string[] {
  return clean(raw)
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean)
}

const HOST_PATTERN = /^(\*\.)?([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/

/** Resolves and validates the app configuration. Used at build time and at runtime. */
export function resolveAppConfig(raw: RawConfigValues): ConfigResult {
  const problems: string[] = []
  const N = ENV_VAR_NAMES

  // --- Environment ----------------------------------------------------------
  const appEnvRaw = clean(raw.appEnv)
  const appEnv = (APP_ENV_NAMES as readonly string[]).includes(appEnvRaw) ? (appEnvRaw as AppEnvName) : undefined
  if (!appEnvRaw) problems.push(`${N.appEnv} is missing (use local, development or production).`)
  else if (!appEnv) problems.push(`${N.appEnv} is not a supported value (use local, development or production).`)

  // --- API base URL ----------------------------------------------------------
  const apiRaw = clean(raw.apiBaseUrl)
  let apiBaseUrl = ''
  if (!apiRaw) {
    problems.push(`${N.apiBaseUrl} is required (the app never guesses a backend).`)
  } else {
    const url = parseUrl(apiRaw)
    if (!url) {
      problems.push(`${N.apiBaseUrl} is not a valid absolute URL.`)
    } else if (url.username || url.password) {
      problems.push(`${N.apiBaseUrl} must not contain credentials.`)
    } else if (url.search || url.hash || (url.pathname !== '/' && url.pathname !== '')) {
      problems.push(`${N.apiBaseUrl} must be a bare origin (no path, query string or fragment).`)
    } else if (appEnv === 'local') {
      if (!isLocalNetworkHost(url.hostname) || (url.protocol !== 'http:' && url.protocol !== 'https:')) {
        problems.push(
          `${N.apiBaseUrl} points to ${describeOrigin(url)}, but a LOCAL build may only use localhost, ` +
            '127.0.0.1, 10.0.2.2 (Android emulator) or a LAN address.'
        )
      } else apiBaseUrl = url.origin
    } else if (appEnv) {
      const expected = DEPLOYED_API_ORIGINS[appEnv]
      if (url.protocol !== 'https:' && url.hostname === new URL(expected).hostname) {
        problems.push(`${N.apiBaseUrl} must use https:// in a ${appEnv.toUpperCase()} build.`)
      } else if (url.origin !== expected) {
        problems.push(
          `${N.apiBaseUrl} points to ${describeOrigin(url)}, but a ${appEnv.toUpperCase()} build must use ${expected}.`
        )
      } else apiBaseUrl = url.origin
    }
  }

  // --- Cognito ---------------------------------------------------------------
  const poolId = clean(raw.cognitoUserPoolId)
  const clientId = clean(raw.cognitoClientId)
  const domain = clean(raw.cognitoDomain).replace(/^https?:\/\//i, '').replace(/\/+$/, '')

  const poolRegion = /^([a-z]{2}(?:-[a-z]+)+-\d)_[A-Za-z0-9]+$/.exec(poolId)?.[1]
  if (!poolId) problems.push(`${N.cognitoUserPoolId} is required.`)
  else if (PLACEHOLDER_PATTERN.test(poolId)) problems.push(`${N.cognitoUserPoolId} still contains a placeholder value.`)
  else if (!poolRegion) problems.push(`${N.cognitoUserPoolId} is not a valid Cognito user pool id.`)

  if (!clientId) problems.push(`${N.cognitoClientId} is required (the MOBILE public app client, not the web client).`)
  else if (PLACEHOLDER_PATTERN.test(clientId)) problems.push(`${N.cognitoClientId} still contains a placeholder value.`)
  else if (!/^[A-Za-z0-9]{10,64}$/.test(clientId)) problems.push(`${N.cognitoClientId} is not a valid Cognito app client id.`)

  if (!domain) problems.push(`${N.cognitoDomain} is required.`)
  else if (PLACEHOLDER_PATTERN.test(domain)) problems.push(`${N.cognitoDomain} still contains a placeholder value.`)
  else if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i.test(domain) || !domain.includes('.')) {
    problems.push(`${N.cognitoDomain} must be a bare host name (no scheme, path or port).`)
  } else {
    // A Cognito-hosted domain embeds its region: it must match the user pool's.
    const domainRegion = /\.auth\.([a-z0-9-]+)\.amazoncognito\.com$/i.exec(domain)?.[1]
    if (domainRegion && poolRegion && domainRegion !== poolRegion) {
      problems.push(`${N.cognitoDomain} belongs to a different AWS region than ${N.cognitoUserPoolId}.`)
    }
  }

  // --- Document hosts --------------------------------------------------------
  const documentHosts = parseDocumentHosts(raw.documentHosts)
  for (const host of documentHosts) {
    if (!HOST_PATTERN.test(host)) {
      problems.push(`${N.documentHosts} contains an invalid host pattern (use example.com or *.example.com).`)
      break
    }
  }
  // Public suffixes would allow anyone's bucket/site.
  if (documentHosts.some((h) => h === '*.com' || h === '*.net' || h === '*.org')) {
    problems.push(`${N.documentHosts} must not allow an entire top-level domain.`)
  }

  if (problems.length > 0 || !appEnv) return { ok: false, problems }

  const identity = APP_IDENTITIES[appEnv]
  return {
    ok: true,
    config: {
      appEnv,
      apiBaseUrl,
      cognito: {
        userPoolId: poolId,
        clientId,
        domain,
        scheme: identity.scheme,
        redirectSignIn: `${identity.scheme}://${OAUTH_REDIRECT_PATH}`,
        redirectSignOut: `${identity.scheme}://${OAUTH_SIGNOUT_PATH}`
      },
      documentHosts
    }
  }
}

export function rawValuesFromEnv(env: RawEnv): RawConfigValues {
  const N = ENV_VAR_NAMES
  return {
    appEnv: env[N.appEnv],
    apiBaseUrl: env[N.apiBaseUrl],
    cognitoUserPoolId: env[N.cognitoUserPoolId],
    cognitoClientId: env[N.cognitoClientId],
    cognitoDomain: env[N.cognitoDomain],
    documentHosts: env[N.documentHosts]
  }
}

export type BuildContext = {
  /** `EAS_BUILD_PROFILE`; undefined for a local `expo start` / `expo run:*`. */
  easProfile?: string
}

/**
 * Build-time validation from the process environment. Returns every problem
 * found (empty array = OK). `app.config.ts` throws when the list is non-empty
 * for a DEV/PROD build.
 */
export function validateBuildEnv(env: RawEnv, ctx: BuildContext = {}): string[] {
  const problems: string[] = []
  const profile = clean(ctx.easProfile)
  const appEnv = clean(env[ENV_VAR_NAMES.appEnv])

  if (profile) {
    const expected = APP_ENV_FOR_EAS_PROFILE[profile]
    if (!expected) {
      problems.push(`Unsupported EAS build profile "${profile}" (use development, preview or production).`)
    } else if (appEnv && appEnv !== expected) {
      problems.push(`${ENV_VAR_NAMES.appEnv} is "${appEnv}" but the EAS profile "${profile}" requires "${expected}".`)
    }
    if (appEnv === 'local') problems.push('A LOCAL build must not be produced by EAS Build.')
  }

  for (const name of REMOVED_VARS) {
    if (clean(env[name])) {
      problems.push(`${name} was removed: the app always uses the real backend and real Cognito sign-in.`)
    }
  }
  for (const name of Object.keys(env)) {
    if (name.startsWith('EXPO_PUBLIC_') && clean(env[name]) && SECRET_NAME_PATTERN.test(name)) {
      problems.push(`${name} looks like a secret. EXPO_PUBLIC_* variables are public in the app bundle; remove it.`)
    }
  }

  const resolved = resolveAppConfig(rawValuesFromEnv(env))
  if (!resolved.ok) problems.push(...resolved.problems)
  return problems
}

export function formatEnvErrors(errors: readonly string[]): string {
  return (
    `\nEnvironment validation failed:\n` +
    errors.map((e) => `  - ${e}`).join('\n') +
    `\n\nSee docs/MOBILE_ARCHITECTURE.md ("Environments") and .env.example.\n`
  )
}
