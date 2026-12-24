import Constants from 'expo-constants'
import { resolveAppConfig, type AppConfig, type ConfigResult, type RawConfigValues } from './envRules'

/**
 * Runtime access to the validated app configuration.
 *
 * `app.config.ts` embeds the raw PUBLIC build-time values in `expo.extra.hmb`;
 * this module validates them with the same rules the build used, so a missing
 * or mismatching value surfaces as one clear `ConfigError` (rendered as a
 * "configuration problem" screen) instead of a request to a guessed backend.
 *
 * Nothing here is secret: it all ships inside the app binary.
 */

export class ConfigError extends Error {
  readonly problems: readonly string[]

  constructor(problems: readonly string[]) {
    super('The app is not configured correctly.')
    this.name = 'ConfigError'
    this.problems = problems
  }
}

const KEYS: readonly (keyof RawConfigValues)[] = [
  'appEnv',
  'apiBaseUrl',
  'cognitoUserPoolId',
  'cognitoClientId',
  'cognitoDomain',
  'documentHosts'
]

function readRaw(): RawConfigValues {
  const extra = Constants.expoConfig?.extra as Record<string, unknown> | undefined
  const hmb = extra?.hmb
  const raw: RawConfigValues = {}
  if (hmb && typeof hmb === 'object') {
    for (const key of KEYS) {
      const value = (hmb as Record<string, unknown>)[key]
      if (typeof value === 'string') raw[key] = value
    }
  }
  return raw
}

let cached: ConfigResult | undefined

/** Validated configuration, or the list of problems (variable names only, never values). */
export function getConfigResult(): ConfigResult {
  if (cached) return cached
  const result = resolveAppConfig(readRaw())
  // A release bundle must never carry the LOCAL environment (cleartext / LAN backends).
  if (result.ok && result.config.appEnv === 'local' && !__DEV__) {
    cached = { ok: false, problems: ['APP_ENV=local is not allowed in a release build.'] }
  } else {
    cached = result
  }
  return cached
}

/** Validated configuration; throws `ConfigError` when the build is misconfigured. */
export function getAppConfig(): AppConfig {
  const result = getConfigResult()
  if (!result.ok) throw new ConfigError(result.problems)
  return result.config
}

/** Test seam: forget the cached result so the next read re-evaluates `Constants`. */
export function resetConfigCacheForTests(): void {
  cached = undefined
}
