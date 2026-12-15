import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * Env-level guards. The lazy `env()` reader means we can change variables per
 * test via `vi.stubEnv` without resetting modules.
 */
describe('env.ts guards', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('apiBaseUrl returns the configured backend URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api-dev.copilotnora.com')
    vi.stubEnv('VITE_APP_ENV', 'development')
    const { apiBaseUrl } = await import('../env')
    expect(apiBaseUrl()).toBe('https://api-dev.copilotnora.com')
  })

  it.each(['development', 'production'])(
    'apiBaseUrl refuses to fall back to same-origin in a %s bundle',
    async (environment) => {
      vi.stubEnv('VITE_API_BASE_URL', '')
      vi.stubEnv('VITE_APP_ENV', environment)
      const { apiBaseUrl, MissingApiBaseUrlError } = await import('../env')
      expect(() => apiBaseUrl()).toThrow(MissingApiBaseUrlError)
    }
  )

  it('apiBaseUrl falls back to same-origin (the Vite /api proxy) only for LOCAL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', '')
    vi.stubEnv('VITE_APP_ENV', 'local')
    const { apiBaseUrl } = await import('../env')
    expect(apiBaseUrl()).toBe('')
  })

  it('has no student API mode: VITE_STUDENT_API_MODE is ignored by the runtime', async () => {
    vi.stubEnv('VITE_STUDENT_API_MODE', 'mock')
    const { env } = await import('../env')
    expect(Object.keys(env())).toEqual(['API_BASE_URL'])
  })

  it('appEnvironment returns the supported VITE_APP_ENV values and undefined otherwise', async () => {
    const { appEnvironment } = await import('../env')
    for (const value of ['local', 'development', 'production'] as const) {
      vi.stubEnv('VITE_APP_ENV', value)
      expect(appEnvironment()).toBe(value)
    }
    vi.stubEnv('VITE_APP_ENV', 'staging')
    expect(appEnvironment()).toBeUndefined()
    vi.stubEnv('VITE_APP_ENV', '')
    expect(appEnvironment()).toBeUndefined()
  })
})
