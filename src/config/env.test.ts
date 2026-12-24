import Constants from 'expo-constants'
import { ConfigError, getAppConfig, getConfigResult, resetConfigCacheForTests } from './env'

jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: {} } } }))

const mockConstants = Constants as unknown as { expoConfig: { extra: Record<string, unknown> } }

const DEV = {
  appEnv: 'development',
  apiBaseUrl: 'https://api-dev.copilotnora.com',
  cognitoUserPoolId: 'us-east-2_AbCdEf123',
  cognitoClientId: '3n4b5urk1ft4fl3mg5e62d9ado',
  cognitoDomain: 'hmb-dev.auth.us-east-2.amazoncognito.com'
}

function setExtra(hmb: Record<string, unknown> | undefined) {
  mockConstants.expoConfig = { extra: hmb === undefined ? {} : { hmb } }
  resetConfigCacheForTests()
}

afterEach(() => {
  ;(globalThis as { __DEV__?: boolean }).__DEV__ = true
})

describe('runtime configuration', () => {
  it('returns the validated DEV configuration', () => {
    setExtra(DEV)
    const config = getAppConfig()
    expect(config.appEnv).toBe('development')
    expect(config.apiBaseUrl).toBe('https://api-dev.copilotnora.com')
    expect(config.cognito.redirectSignIn).toBe('hiremebot-dev://oauthredirect')
    expect(config.cognito.redirectSignOut).toBe('hiremebot-dev://signout')
  })

  it('fails closed, naming variables but never values, when the build carries no configuration', () => {
    setExtra(undefined)
    const result = getConfigResult()
    expect(result.ok).toBe(false)
    expect(() => getAppConfig()).toThrow(ConfigError)
    if (!result.ok) {
      expect(result.problems.join(' ')).toMatch(/API_BASE_URL/)
      expect(result.problems.join(' ')).toMatch(/COGNITO_CLIENT_ID/)
    }
  })

  it('refuses a DEV build that points at the PROD API', () => {
    setExtra({ ...DEV, apiBaseUrl: 'https://api.copilotnora.com' })
    expect(getConfigResult().ok).toBe(false)
  })

  it('refuses a configuration that still has placeholder values', () => {
    setExtra({ ...DEV, cognitoClientId: 'xxxxxxxxxxxxxxxxxxxxxxxxxx' })
    const result = getConfigResult()
    expect(result.ok).toBe(false)
    // Problems never echo the offending value.
    if (!result.ok) expect(result.problems.join(' ')).not.toContain('xxxxxxxx')
  })

  it('ignores non-string values instead of coercing them', () => {
    setExtra({ ...DEV, apiBaseUrl: 12345 })
    expect(getConfigResult().ok).toBe(false)
  })

  it('never lets the LOCAL environment run in a release build', () => {
    setExtra({
      appEnv: 'local',
      apiBaseUrl: 'http://10.0.2.2:3000',
      cognitoUserPoolId: DEV.cognitoUserPoolId,
      cognitoClientId: DEV.cognitoClientId,
      cognitoDomain: DEV.cognitoDomain
    })
    expect(getConfigResult().ok).toBe(true)
    ;(globalThis as { __DEV__?: boolean }).__DEV__ = false
    resetConfigCacheForTests()
    const result = getConfigResult()
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.problems.join(' ')).toMatch(/local is not allowed in a release build/i)
  })

  it('caches the result until reset', () => {
    setExtra(DEV)
    const first = getConfigResult()
    mockConstants.expoConfig = { extra: {} }
    expect(getConfigResult()).toBe(first)
  })
})
