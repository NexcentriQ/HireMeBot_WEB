import {
  APP_IDENTITIES,
  OAUTH_REDIRECT_PATH,
  OAUTH_SIGNOUT_PATH,
  formatEnvErrors,
  isLocalNetworkHost,
  rawValuesFromEnv,
  resolveAppConfig,
  validateBuildEnv,
  type RawEnv
} from './envRules'

const DEV_API = 'https://api-dev.copilotnora.com'
const PROD_API = 'https://api.copilotnora.com'
const COGNITO = {
  COGNITO_USER_POOL_ID: 'us-east-2_TestPool1',
  COGNITO_CLIENT_ID: 'testmobileclient0123456789',
  COGNITO_DOMAIN: 'nora-test.auth.us-east-2.amazoncognito.com'
}
const DEV_ENV: RawEnv = { ...COGNITO, APP_ENV: 'development', API_BASE_URL: DEV_API }
const PROD_ENV: RawEnv = { ...COGNITO, APP_ENV: 'production', API_BASE_URL: PROD_API }
const LOCAL_ENV: RawEnv = { ...COGNITO, APP_ENV: 'local', API_BASE_URL: 'http://10.0.2.2:3000' }

const problems = (env: RawEnv, easProfile?: string) => validateBuildEnv(env, { easProfile }).join('\n')

describe('valid configurations', () => {
  it.each([
    ['DEV', DEV_ENV, 'development'],
    ['PROD', PROD_ENV, 'production'],
    ['LOCAL (Android emulator host)', LOCAL_ENV, 'local']
  ])('%s passes', (_n, env, appEnv) => {
    expect(validateBuildEnv(env)).toEqual([])
    const result = resolveAppConfig(rawValuesFromEnv(env))
    expect(result).toMatchObject({ ok: true, config: { appEnv } })
  })

  it('derives the exact redirect URIs to register on the Cognito app client', () => {
    const dev = resolveAppConfig(rawValuesFromEnv(DEV_ENV))
    const prod = resolveAppConfig(rawValuesFromEnv(PROD_ENV))
    expect(dev.ok && dev.config.cognito).toMatchObject({
      scheme: 'hiremebot-dev',
      redirectSignIn: `hiremebot-dev://${OAUTH_REDIRECT_PATH}`,
      redirectSignOut: `hiremebot-dev://${OAUTH_SIGNOUT_PATH}`
    })
    expect(prod.ok && prod.config.cognito).toMatchObject({
      scheme: 'hiremebot',
      redirectSignIn: 'hiremebot://oauthredirect',
      redirectSignOut: 'hiremebot://signout'
    })
  })

  it('gives DEV and PROD different identifiers so both can be installed side by side', () => {
    expect(APP_IDENTITIES.production.applicationId).toBe('com.copilotnora.student')
    expect(APP_IDENTITIES.development.applicationId).toBe('com.copilotnora.student.dev')
    expect(APP_IDENTITIES.production.scheme).not.toBe(APP_IDENTITIES.development.scheme)
  })

  it('normalises the API origin and the Cognito domain', () => {
    const r = resolveAppConfig(
      rawValuesFromEnv({ ...DEV_ENV, API_BASE_URL: `${DEV_API}/`, COGNITO_DOMAIN: `https://${COGNITO.COGNITO_DOMAIN}/` })
    )
    expect(r.ok && r.config.apiBaseUrl).toBe(DEV_API)
    expect(r.ok && r.config.cognito.domain).toBe(COGNITO.COGNITO_DOMAIN)
  })
})

describe('environment isolation (DEV never reaches PROD and vice versa)', () => {
  it.each([
    ['DEV build with the PROD API', { ...DEV_ENV, API_BASE_URL: PROD_API }, /API_BASE_URL points to the PROD environment/],
    ['PROD build with the DEV API', { ...PROD_ENV, API_BASE_URL: DEV_API }, /API_BASE_URL points to the DEV environment/],
    ['PROD build with a localhost API', { ...PROD_ENV, API_BASE_URL: 'http://127.0.0.1:3000' }, /a local network address/],
    ['DEV build with a LAN API', { ...DEV_ENV, API_BASE_URL: 'http://192.168.1.20:3000' }, /local network address/],
    ['PROD build over plain http', { ...PROD_ENV, API_BASE_URL: 'http://api.copilotnora.com' }, /must use https/],
    ['LOCAL build pointing at PROD', { ...LOCAL_ENV, API_BASE_URL: PROD_API }, /LOCAL build may only use/],
    ['LOCAL build pointing at DEV', { ...LOCAL_ENV, API_BASE_URL: DEV_API }, /LOCAL build may only use/],
    ['an unknown backend', { ...DEV_ENV, API_BASE_URL: 'https://evil.example.com' }, /unrecognised origin/]
  ])('rejects %s', (_label, env, pattern) => {
    expect(problems(env)).toMatch(pattern)
  })

  it('rejects an API URL with credentials, a path, a query or a fragment', () => {
    expect(problems({ ...DEV_ENV, API_BASE_URL: 'https://user:pw@api-dev.copilotnora.com' })).toMatch(/credentials/)
    expect(problems({ ...DEV_ENV, API_BASE_URL: `${DEV_API}/api/v1` })).toMatch(/bare origin/)
    expect(problems({ ...DEV_ENV, API_BASE_URL: `${DEV_API}?x=1` })).toMatch(/bare origin/)
  })

  it('never lets the EAS profile and APP_ENV disagree (production profile + DEV values)', () => {
    expect(problems(DEV_ENV, 'production')).toMatch(/EAS profile "production" requires "production"/)
    expect(problems(PROD_ENV, 'development')).toMatch(/EAS profile "development" requires "development"/)
    expect(problems(PROD_ENV, 'preview')).toMatch(/requires "development"/)
    expect(validateBuildEnv(DEV_ENV, { easProfile: 'preview' })).toEqual([])
    expect(validateBuildEnv(PROD_ENV, { easProfile: 'production' })).toEqual([])
  })

  it('does not let EAS produce a LOCAL build, or an unknown profile', () => {
    expect(problems(LOCAL_ENV, 'development')).toMatch(/LOCAL build must not be produced by EAS/)
    expect(problems(DEV_ENV, 'staging')).toMatch(/Unsupported EAS build profile/)
  })
})

describe('required and malformed values', () => {
  it.each([
    ['APP_ENV', /APP_ENV is missing/],
    ['API_BASE_URL', /API_BASE_URL is required/],
    ['COGNITO_USER_POOL_ID', /COGNITO_USER_POOL_ID is required/],
    ['COGNITO_CLIENT_ID', /COGNITO_CLIENT_ID is required/],
    ['COGNITO_DOMAIN', /COGNITO_DOMAIN is required/]
  ])('fails safely when %s is missing (no fallback backend)', (name, pattern) => {
    expect(problems({ ...PROD_ENV, [name]: '' })).toMatch(pattern)
    expect(problems({ ...PROD_ENV, [name]: undefined })).toMatch(pattern)
  })

  it('rejects an unsupported APP_ENV and an invalid API URL', () => {
    expect(problems({ ...PROD_ENV, APP_ENV: 'staging' })).toMatch(/not a supported value/)
    expect(problems({ ...DEV_ENV, API_BASE_URL: 'not a url' })).toMatch(/not a valid absolute URL/)
  })

  it('rejects placeholder values copied from .env.example', () => {
    expect(problems({ ...DEV_ENV, COGNITO_USER_POOL_ID: 'us-east-2_xxxxxxxxx' })).toMatch(/placeholder/)
    expect(problems({ ...DEV_ENV, COGNITO_CLIENT_ID: 'xxxxxxxxxxxxxxxxxxxxxxxxxx' })).toMatch(/placeholder/)
    expect(problems({ ...DEV_ENV, COGNITO_DOMAIN: 'your-domain.auth.us-east-2.amazoncognito.com' })).toMatch(/placeholder/)
  })

  it('rejects a Cognito domain from another AWS region than the user pool (wrong pool/client combination)', () => {
    expect(problems({ ...DEV_ENV, COGNITO_DOMAIN: 'nora.auth.us-west-2.amazoncognito.com' })).toMatch(/different AWS region/)
  })

  it('rejects malformed pool ids, client ids and domains', () => {
    expect(problems({ ...DEV_ENV, COGNITO_USER_POOL_ID: 'not-a-pool' })).toMatch(/not a valid Cognito user pool id/)
    expect(problems({ ...DEV_ENV, COGNITO_CLIENT_ID: 'short' })).toMatch(/not a valid Cognito app client id/)
    expect(problems({ ...DEV_ENV, COGNITO_DOMAIN: 'host/with/path' })).toMatch(/bare host name/)
  })

  it('never prints the offending values (they may come from a dashboard)', () => {
    const out = problems({ ...DEV_ENV, API_BASE_URL: 'https://secret-host.example.com', COGNITO_CLIENT_ID: 'short' })
    expect(out).not.toContain('secret-host')
    expect(out).not.toContain('short')
  })
})

describe('document host allowlist', () => {
  it('defaults to empty (documents blocked: fail closed)', () => {
    const r = resolveAppConfig(rawValuesFromEnv(DEV_ENV))
    expect(r.ok && r.config.documentHosts).toEqual([])
  })

  it('parses and lower-cases hosts and wildcard subdomains', () => {
    const r = resolveAppConfig(rawValuesFromEnv({ ...DEV_ENV, DOCUMENT_HOST_ALLOWLIST: ' Docs.Example.com, *.s3.us-east-2.amazonaws.com ' }))
    expect(r.ok && r.config.documentHosts).toEqual(['docs.example.com', '*.s3.us-east-2.amazonaws.com'])
  })

  it.each(['https://docs.example.com', 'docs.example.com/path', '*', '*.com', 'localhost', 'a b.example.com'])(
    'rejects the invalid or over-broad entry %j',
    (entry) => {
      expect(problems({ ...DEV_ENV, DOCUMENT_HOST_ALLOWLIST: entry })).toMatch(/DOCUMENT_HOST_ALLOWLIST/)
    }
  )
})

describe('removed switches and secrets', () => {
  it.each(['STUDENT_API_MODE', 'EXPO_PUBLIC_STUDENT_API_MODE', 'DEV_STUDENT_ID', 'EXPO_PUBLIC_DEV_AUTH_BYPASS'])(
    'fails if the removed mock/bypass variable %s is set',
    (name) => {
      expect(problems({ ...DEV_ENV, [name]: 'mock' })).toMatch(new RegExp(`${name} was removed`))
    }
  )

  it('rejects secret-looking EXPO_PUBLIC_ variables (they ship in the bundle)', () => {
    expect(problems({ ...PROD_ENV, EXPO_PUBLIC_OPENAI_API_KEY: 'canary-secret-value-123' })).toMatch(/looks like a secret/)
    expect(problems({ ...PROD_ENV, EXPO_PUBLIC_CLIENT_SECRET: 'x' })).toMatch(/looks like a secret/)
    expect(problems({ ...PROD_ENV, EXPO_PUBLIC_OPENAI_API_KEY: 'canary-secret-value-123' })).not.toContain('canary-secret')
  })
})

describe('isLocalNetworkHost', () => {
  it.each(['localhost', '127.0.0.1', '10.0.2.2', '10.1.2.3', '192.168.0.5', '172.16.0.1', '172.31.255.255'])('accepts %s', (h) =>
    expect(isLocalNetworkHost(h)).toBe(true)
  )
  it.each(['api.copilotnora.com', '8.8.8.8', '172.32.0.1', '172.15.0.1', '192.169.0.1', '11.0.0.1', 'localhost.evil.com'])('rejects %s', (h) =>
    expect(isLocalNetworkHost(h)).toBe(false)
  )
})

describe('formatEnvErrors', () => {
  it('lists every problem and points at the docs', () => {
    const text = formatEnvErrors(['A is missing', 'B is wrong'])
    expect(text).toContain('- A is missing')
    expect(text).toContain('- B is wrong')
    expect(text).toContain('docs/MOBILE_ARCHITECTURE.md')
  })
})
