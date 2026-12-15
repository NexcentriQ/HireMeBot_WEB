/**
 * Build-time environment rules for the Student frontend.
 *
 * The EXPECTED environment comes from the Vite mode chosen by the npm script
 * (`localdev` | `development` | `production`), never from the variable values
 * being validated. So a production build whose VITE_APP_ENV *and* API URL were
 * both mistakenly set to DEV still fails: the two values agree with each other
 * but not with the mode.
 *
 * Pure functions only (no fs / process access) so they are unit-tested
 * (`config/__tests__/envRules.test.ts`) and used by `vite.config.ts`.
 *
 * Error messages name variables, never print their values — values may be
 * pasted from dashboards and must not end up in CI logs.
 */

export type BuildMode = 'localdev' | 'development' | 'production'
export type AppEnvName = 'local' | 'development' | 'production'

export const BUILD_MODES: readonly BuildMode[] = ['localdev', 'development', 'production']

export const APP_ENV_FOR_MODE: Record<BuildMode, AppEnvName> = {
  localdev: 'local',
  development: 'development',
  production: 'production'
}

export type DeployedProfile = {
  /** Backend API (API Gateway custom domain). */
  apiOrigin: string
  /** Where THIS app is served; Cognito callback / sign-out URLs must live here. */
  studentOrigin: string
}

/** The only backend and app origin each deployed environment may use. */
export const DEPLOYED_PROFILES: Record<'development' | 'production', DeployedProfile> = {
  development: {
    apiOrigin: 'https://api-dev.copilotnora.com',
    studentOrigin: 'https://student-dev.copilotnora.com'
  },
  production: {
    apiOrigin: 'https://api.copilotnora.com',
    studentOrigin: 'https://student.copilotnora.com'
  }
}

/** Hosts a LOCAL build may talk to (any port, http or https). */
export const LOCAL_HOSTS: readonly string[] = ['localhost', '127.0.0.1']

/** Git branch Cloudflare Pages is allowed to build in PROD mode. */
export const PROD_DEPLOY_BRANCH = 'master'

const COGNITO_VARS = [
  'VITE_COGNITO_USER_POOL_ID',
  'VITE_COGNITO_CLIENT_ID',
  'VITE_COGNITO_DOMAIN',
  'VITE_COGNITO_REDIRECT_URL',
  'VITE_COGNITO_SIGNOUT_URL'
] as const

/**
 * Variables that used to switch the app away from the real backend (mock data).
 * Still being set anywhere is an error, so nobody believes a mock mode exists.
 */
const REMOVED_VARS = ['VITE_STUDENT_API_MODE'] as const

/** Variable names that must never be browser-exposed (VITE_* is public). */
const SECRET_NAME_PATTERN = /SECRET|PASSWORD|PASSWD|PRIVATE|ACCESS_KEY|API_KEY|TOKEN|CREDENTIAL|OPENAI/i

/** Values copied straight from `.env.example`. */
const PLACEHOLDER_PATTERN = /x{4,}|your-domain|<[^>]+>|changeme/i

export type RawEnv = Readonly<Record<string, string | undefined>>

export type HostContext = {
  /** `CF_PAGES` — set to "1" by Cloudflare Pages builds. */
  cfPages?: string
  /** `CF_PAGES_BRANCH` — branch Cloudflare is building. */
  cfBranch?: string
}

export type ValidateOptions = {
  command: 'build' | 'serve'
  mode: string
  host?: HostContext
}

export function isBuildMode(mode: string): mode is BuildMode {
  return (BUILD_MODES as readonly string[]).includes(mode)
}

function val(env: RawEnv, name: string): string {
  return (env[name] ?? '').trim()
}

function parseUrl(raw: string): URL | null {
  try {
    return new URL(raw)
  } catch {
    return null
  }
}

function isLocalOrigin(url: URL): boolean {
  return (
    (url.protocol === 'http:' || url.protocol === 'https:') && LOCAL_HOSTS.includes(url.hostname)
  )
}

/** Names of every origin that belongs to a different environment than `mode`. */
function describeOrigin(url: URL): string {
  if (isLocalOrigin(url)) return 'a localhost address'
  const prod = DEPLOYED_PROFILES.production
  const dev = DEPLOYED_PROFILES.development
  if (url.origin === prod.apiOrigin || url.origin === prod.studentOrigin) return 'the PROD environment'
  if (url.origin === dev.apiOrigin || url.origin === dev.studentOrigin) return 'the DEV environment'
  return 'an unrecognised origin'
}

/**
 * Validate one URL that must be exactly `expectedOrigin` (deployed), or a
 * localhost address (local). `allowPath` is for full-URL endpoint overrides.
 */
function checkApiUrl(
  name: string,
  raw: string,
  mode: BuildMode,
  errors: string[],
  opts: { allowPath: boolean }
): void {
  const url = parseUrl(raw)
  if (!url) {
    errors.push(`${name} is not a valid absolute URL.`)
    return
  }
  if (mode === 'localdev') {
    if (!isLocalOrigin(url)) {
      errors.push(
        `${name} points to ${describeOrigin(url)}, but a LOCAL build may only use localhost / 127.0.0.1.`
      )
    }
    return
  }
  const expected = DEPLOYED_PROFILES[mode].apiOrigin
  if (url.protocol !== 'https:' && url.hostname === new URL(expected).hostname) {
    errors.push(`${name} must use https:// in a ${mode.toUpperCase()} build.`)
    return
  }
  if (url.origin !== expected) {
    errors.push(
      `${name} points to ${describeOrigin(url)}, but a ${mode.toUpperCase()} build must use ${expected}.`
    )
    return
  }
  if (url.username || url.password) errors.push(`${name} must not contain credentials.`)
  if (url.search || url.hash) errors.push(`${name} must not contain a query string or fragment.`)
  if (!opts.allowPath && url.pathname !== '/' && url.pathname !== '') {
    errors.push(`${name} must be the bare origin ${expected} (no path).`)
  }
}

/** Cognito callback / sign-out URL lists: every entry must live on the app's own origin. */
function checkRedirectList(name: string, raw: string, mode: BuildMode, errors: string[]): void {
  const entries = raw.split(',').map((v) => v.trim()).filter(Boolean)
  if (entries.length === 0) {
    errors.push(`${name} is empty.`)
    return
  }
  for (const entry of entries) {
    const url = parseUrl(entry)
    if (!url) {
      errors.push(`${name} contains an invalid URL.`)
      continue
    }
    if (mode === 'localdev') {
      if (!isLocalOrigin(url)) {
        errors.push(`${name} points to ${describeOrigin(url)}; a LOCAL build must use a localhost origin.`)
      }
      continue
    }
    const expected = DEPLOYED_PROFILES[mode].studentOrigin
    if (url.protocol !== 'https:' || url.origin !== expected) {
      errors.push(
        `${name} points to ${describeOrigin(url)}; a ${mode.toUpperCase()} build must use ${expected}.`
      )
    }
  }
}

/**
 * Returns every problem found (empty array = OK). `vite.config.ts` throws when
 * the list is non-empty. `env` should be Vite's resolved `VITE_*` variables
 * (env files merged with real environment variables, exactly what ends up in
 * the bundle).
 */
export function validateBuildEnv(env: RawEnv, options: ValidateOptions): string[] {
  const { command, mode, host } = options
  const errors: string[] = []

  if (!isBuildMode(mode)) {
    errors.push(
      `Unsupported Vite mode "${mode}". Use "localdev" (npm run dev), "development" (npm run build:dev) ` +
        `or "production" (npm run build:prod).`
    )
    return errors
  }

  const onCloudflare = (host?.cfPages ?? '') === '1'
  const deployed = mode !== 'localdev'

  // --- Hosting guards (independent of every VITE_* value) -------------------
  if (onCloudflare && mode === 'localdev') {
    errors.push('A LOCAL (localdev) build must not run on Cloudflare Pages. Use npm run build:dev or build:prod.')
  }
  if (onCloudflare && mode === 'production' && (host?.cfBranch ?? '') !== PROD_DEPLOY_BRANCH) {
    errors.push(
      `A PROD build on Cloudflare Pages is only allowed for the "${PROD_DEPLOY_BRANCH}" branch ` +
        `(this build is for another branch). Disable preview deployments on the PROD project, ` +
        `or check that its build command is not used by the DEV project.`
    )
  }

  // --- VITE_APP_ENV must match the mode ------------------------------------
  const expectedAppEnv = APP_ENV_FOR_MODE[mode]
  const appEnv = val(env, 'VITE_APP_ENV')
  if (!appEnv) {
    errors.push(`VITE_APP_ENV is missing (expected "${expectedAppEnv}" for mode "${mode}").`)
  } else if (!(Object.values(APP_ENV_FOR_MODE) as string[]).includes(appEnv)) {
    errors.push('VITE_APP_ENV is not a supported value (use local, development or production).')
  } else if (appEnv !== expectedAppEnv) {
    errors.push(
      `VITE_APP_ENV is "${appEnv}" but the build mode "${mode}" requires "${expectedAppEnv}".`
    )
  }

  // --- API base URL ----------------------------------------------------------
  const apiBase = val(env, 'VITE_API_BASE_URL')
  if (apiBase) {
    checkApiUrl('VITE_API_BASE_URL', apiBase, mode, errors, { allowPath: false })
  } else if (deployed) {
    errors.push(`VITE_API_BASE_URL is required for a ${mode.toUpperCase()} build (no same-origin fallback).`)
  }
  // LOCAL + empty is valid: same-origin /api through the Vite dev proxy.

  // --- Full-URL account API overrides (both or neither) ----------------------
  const lookup = val(env, 'VITE_ACCOUNT_LOOKUP_URL')
  const registration = val(env, 'VITE_STUDENT_REGISTRATION_URL')
  if (Boolean(lookup) !== Boolean(registration)) {
    errors.push('VITE_ACCOUNT_LOOKUP_URL and VITE_STUDENT_REGISTRATION_URL must be set together or not at all.')
  }
  if (lookup) checkApiUrl('VITE_ACCOUNT_LOOKUP_URL', lookup, mode, errors, { allowPath: true })
  if (registration) checkApiUrl('VITE_STUDENT_REGISTRATION_URL', registration, mode, errors, { allowPath: true })

  // --- Dev-server proxy target (LOCAL only; never baked into a deployed bundle) --
  const proxyTarget = val(env, 'VITE_API_PROXY_TARGET')
  if (mode === 'localdev' && proxyTarget) {
    const url = parseUrl(proxyTarget)
    if (!url) {
      errors.push('VITE_API_PROXY_TARGET is not a valid absolute URL.')
    } else if (!isLocalOrigin(url) && url.origin !== DEPLOYED_PROFILES.development.apiOrigin) {
      errors.push(
        `VITE_API_PROXY_TARGET points to ${describeOrigin(url)}; the local dev proxy may only target ` +
          `localhost / 127.0.0.1 or ${DEPLOYED_PROFILES.development.apiOrigin}.`
      )
    }
  }

  // --- Removed switches: there is no mock/sample-data mode any more ------------
  for (const name of REMOVED_VARS) {
    if (val(env, name)) {
      errors.push(
        `${name} was removed: the app always uses the real backend of its environment. ` +
          'Delete it from your env files, shell and Cloudflare Pages variables.'
      )
    }
  }

  // --- Cognito -----------------------------------------------------------------
  const redirect = val(env, 'VITE_COGNITO_REDIRECT_URL')
  const signout = val(env, 'VITE_COGNITO_SIGNOUT_URL')
  if (deployed) {
    for (const name of COGNITO_VARS) {
      if (!val(env, name)) errors.push(`${name} is required for a ${mode.toUpperCase()} build (set it in the Cloudflare Pages project).`)
    }
  }
  for (const name of COGNITO_VARS) {
    const v = val(env, name)
    // LOCAL keeps the app's own graceful "Cognito not configured" screen; deployed builds must not ship placeholders.
    if (deployed && v && PLACEHOLDER_PATTERN.test(v)) {
      errors.push(`${name} still contains a placeholder value copied from .env.example.`)
    }
  }
  if (redirect) checkRedirectList('VITE_COGNITO_REDIRECT_URL', redirect, mode, errors)
  if (signout) checkRedirectList('VITE_COGNITO_SIGNOUT_URL', signout, mode, errors)

  // --- Anything that looks like a secret or a dev-only switch -----------------
  if (command === 'build') {
    for (const name of Object.keys(env)) {
      if (!name.startsWith('VITE_') || !val(env, name)) continue
      if (SECRET_NAME_PATTERN.test(name)) {
        errors.push(`${name} looks like a secret. VITE_* variables are public in the browser bundle; remove it.`)
      }
      if (deployed && name.startsWith('VITE_DEV_')) {
        errors.push(`${name} is a development-only variable and must not be set for a ${mode.toUpperCase()} build.`)
      }
    }
  }

  return errors
}

/** Formats `validateBuildEnv` output into one actionable error message. */
export function formatEnvErrors(mode: string, errors: string[]): string {
  return (
    `\nEnvironment validation failed for mode "${mode}":\n` +
    errors.map((e) => `  - ${e}`).join('\n') +
    `\n\nSee docs/FRONTEND_ENVIRONMENT_AND_DEPLOYMENT.md (troubleshooting).\n`
  )
}
