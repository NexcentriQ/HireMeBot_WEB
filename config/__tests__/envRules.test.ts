import { describe, expect, it } from 'vitest'
import { formatEnvErrors, validateBuildEnv, type RawEnv } from '../envRules'

const DEV_API = 'https://api-dev.copilotnora.com'
const PROD_API = 'https://api.copilotnora.com'
const COGNITO = {
  VITE_COGNITO_USER_POOL_ID: 'us-east-1_TestPool1',
  VITE_COGNITO_CLIENT_ID: 'testclientid0123',
  VITE_COGNITO_DOMAIN: 'nora-test.auth.us-east-1.amazoncognito.com'
}

const devEnv = (extra: RawEnv = {}): RawEnv => ({
  VITE_APP_ENV: 'development',
  VITE_API_BASE_URL: DEV_API,
  VITE_COGNITO_REDIRECT_URL: 'https://student-dev.copilotnora.com/auth/callback',
  VITE_COGNITO_SIGNOUT_URL: 'https://student-dev.copilotnora.com/',
  ...COGNITO,
  ...extra
})

const prodEnv = (extra: RawEnv = {}): RawEnv => ({
  VITE_APP_ENV: 'production',
  VITE_API_BASE_URL: PROD_API,
  VITE_COGNITO_REDIRECT_URL: 'https://student.copilotnora.com/auth/callback',
  VITE_COGNITO_SIGNOUT_URL: 'https://student.copilotnora.com/',
  ...COGNITO,
  ...extra
})

const localEnv = (extra: RawEnv = {}): RawEnv => ({
  VITE_APP_ENV: 'local',
  VITE_API_BASE_URL: 'http://127.0.0.1:3000',
  ...extra
})

const build = (mode: string, env: RawEnv, host = {}) =>
  validateBuildEnv(env, { command: 'build', mode, host })

describe('validateBuildEnv — passing configurations', () => {
  it('LOCAL with localhost API', () => expect(build('localdev', localEnv())).toEqual([]))
  it('LOCAL with empty API base (same-origin dev proxy) and localhost Cognito URLs', () => {
    const env = localEnv({
      VITE_API_BASE_URL: '',
      VITE_COGNITO_REDIRECT_URL: 'http://localhost:5173/auth/callback',
      VITE_COGNITO_SIGNOUT_URL: 'http://localhost:5173/'
    })
    expect(build('localdev', env)).toEqual([])
  })
  it('DEV with the DEV API', () => expect(build('development', devEnv())).toEqual([]))
  it('PROD with the PROD API', () => expect(build('production', prodEnv())).toEqual([]))
  it('accepts a trailing slash on the API origin', () =>
    expect(build('production', prodEnv({ VITE_API_BASE_URL: `${PROD_API}/` }))).toEqual([]))
  it('LOCAL dev server may proxy to localhost or the DEV API', () => {
    expect(build('localdev', localEnv({ VITE_API_PROXY_TARGET: 'http://127.0.0.1:3000' }))).toEqual([])
    expect(build('localdev', localEnv({ VITE_API_PROXY_TARGET: DEV_API }))).toEqual([])
  })
})

describe('validateBuildEnv — cross-environment isolation', () => {
  it('DEV build pointing at the PROD API fails', () => {
    const errors = build('development', devEnv({ VITE_API_BASE_URL: PROD_API }))
    expect(errors.join('\n')).toMatch(/VITE_API_BASE_URL points to the PROD environment/)
  })
  it('PROD build pointing at the DEV API fails', () => {
    const errors = build('production', prodEnv({ VITE_API_BASE_URL: DEV_API }))
    expect(errors.join('\n')).toMatch(/VITE_API_BASE_URL points to the DEV environment/)
  })
  it('PROD build pointing at localhost fails', () => {
    expect(build('production', prodEnv({ VITE_API_BASE_URL: 'http://localhost:8080' })).length).toBeGreaterThan(0)
  })
  it('DEV build pointing at localhost fails', () => {
    expect(build('development', devEnv({ VITE_API_BASE_URL: 'http://127.0.0.1:3000' })).length).toBeGreaterThan(0)
  })
  it('LOCAL build pointing at PROD fails', () => {
    expect(build('localdev', localEnv({ VITE_API_BASE_URL: PROD_API })).length).toBeGreaterThan(0)
  })
  it('PROD build whose VITE_APP_ENV and API are BOTH configured as DEV fails (mode is the independent truth)', () => {
    const text = build('production', devEnv()).join('\n')
    expect(text).toMatch(/VITE_APP_ENV is "development" but the build mode "production" requires "production"/)
    expect(text).toMatch(/VITE_API_BASE_URL points to the DEV environment/)
    expect(text).toMatch(/VITE_COGNITO_REDIRECT_URL points to the DEV environment/)
  })
  it('DEV build whose VITE_APP_ENV is production fails', () => {
    expect(build('development', devEnv({ VITE_APP_ENV: 'production' })).join('\n')).toMatch(/requires "development"/)
  })
  it('the local dev proxy may not target PROD', () => {
    expect(build('localdev', localEnv({ VITE_API_PROXY_TARGET: PROD_API })).join('\n')).toMatch(/VITE_API_PROXY_TARGET/)
  })
  it('Cognito redirect URLs from another environment fail', () => {
    const errors = build('production', prodEnv({ VITE_COGNITO_SIGNOUT_URL: 'http://localhost:5173/' }))
    expect(errors.join('\n')).toMatch(/VITE_COGNITO_SIGNOUT_URL points to a localhost address/)
  })
  it('account API URL overrides must stay on the environment API origin', () => {
    const wrong = build(
      'production',
      prodEnv({
        VITE_ACCOUNT_LOOKUP_URL: `${DEV_API}/api/v1/auth/me`,
        VITE_STUDENT_REGISTRATION_URL: `${DEV_API}/api/v1/students/register`
      })
    )
    expect(wrong.join('\n')).toMatch(/VITE_ACCOUNT_LOOKUP_URL points to the DEV environment/)
    const right = build(
      'production',
      prodEnv({
        VITE_ACCOUNT_LOOKUP_URL: `${PROD_API}/api/v1/auth/me`,
        VITE_STUDENT_REGISTRATION_URL: `${PROD_API}/api/v1/students/register`
      })
    )
    expect(right).toEqual([])
  })
  it('account API URL overrides must be set together', () => {
    const errors = build('production', prodEnv({ VITE_ACCOUNT_LOOKUP_URL: `${PROD_API}/api/v1/auth/me` }))
    expect(errors.join('\n')).toMatch(/together or not at all/)
  })
})

describe('validateBuildEnv — missing / invalid configuration', () => {
  it('missing VITE_APP_ENV fails', () => {
    expect(build('production', prodEnv({ VITE_APP_ENV: undefined })).join('\n')).toMatch(/VITE_APP_ENV is missing/)
  })
  it('unsupported VITE_APP_ENV fails', () => {
    expect(build('production', prodEnv({ VITE_APP_ENV: 'staging' })).join('\n')).toMatch(/not a supported value/)
  })
  it('missing API URL fails in deployed builds (no localhost / same-origin fallback)', () => {
    expect(build('production', prodEnv({ VITE_API_BASE_URL: '' })).join('\n')).toMatch(/VITE_API_BASE_URL is required/)
    expect(build('development', devEnv({ VITE_API_BASE_URL: undefined })).join('\n')).toMatch(/is required/)
  })
  it('invalid URL fails', () => {
    expect(build('production', prodEnv({ VITE_API_BASE_URL: 'not a url' })).join('\n')).toMatch(/not a valid absolute URL/)
  })
  it('non-HTTPS remote API fails', () => {
    expect(build('production', prodEnv({ VITE_API_BASE_URL: 'http://api.copilotnora.com' })).join('\n')).toMatch(
      /must use https/
    )
  })
  it('API URL with a path, query or credentials fails', () => {
    expect(build('production', prodEnv({ VITE_API_BASE_URL: `${PROD_API}/Prod` })).join('\n')).toMatch(/no path/)
    expect(build('production', prodEnv({ VITE_API_BASE_URL: `${PROD_API}/?x=1` })).join('\n')).toMatch(/query string/)
    expect(build('production', prodEnv({ VITE_API_BASE_URL: 'https://u:p@api.copilotnora.com' })).join('\n')).toMatch(
      /credentials/
    )
  })
  it('lookalike hosts are not accepted', () => {
    expect(
      build('production', prodEnv({ VITE_API_BASE_URL: 'https://api.copilotnora.com.evil.example' })).length
    ).toBeGreaterThan(0)
    expect(
      build('production', prodEnv({ VITE_API_BASE_URL: 'https://evil.example@api.copilotnora.com' })).length
    ).toBeGreaterThan(0)
  })
  it.each([
    'VITE_COGNITO_USER_POOL_ID',
    'VITE_COGNITO_CLIENT_ID',
    'VITE_COGNITO_DOMAIN',
    'VITE_COGNITO_REDIRECT_URL',
    'VITE_COGNITO_SIGNOUT_URL'
  ])('missing %s fails in deployed builds', (name) => {
    expect(build('production', prodEnv({ [name]: undefined })).join('\n')).toContain(`${name} is required`)
  })
  it('placeholder Cognito values copied from .env.example fail', () => {
    const errors = build('production', prodEnv({ VITE_COGNITO_USER_POOL_ID: 'us-east-2_xxxxxxxxx' }))
    expect(errors.join('\n')).toMatch(/placeholder/)
  })
  it('unsupported Vite mode fails', () => {
    expect(build('staging', prodEnv()).join('\n')).toMatch(/Unsupported Vite mode "staging"/)
    expect(build('test', prodEnv()).length).toBeGreaterThan(0)
  })
})

describe('validateBuildEnv — safety guards', () => {
  it.each(['mock', 'live', 'anything'])(
    'rejects the removed VITE_STUDENT_API_MODE=%s in every mode — there is no mock/sample-data mode',
    (value) => {
      const cases: Array<[string, RawEnv]> = [
        ['localdev', localEnv()],
        ['development', devEnv()],
        ['production', prodEnv()]
      ]
      for (const [mode, env] of cases) {
        const withSwitch = { ...env, VITE_STUDENT_API_MODE: value }
        expect(build(mode, withSwitch).join('\n')).toMatch(/VITE_STUDENT_API_MODE was removed/)
        // …for the dev server too, so a stale .env.local cannot silently look like a mode.
        expect(
          validateBuildEnv(withSwitch, { command: 'serve', mode }).join('\n')
        ).toMatch(/VITE_STUDENT_API_MODE was removed/)
      }
    }
  )
  it('accepts the valid configuration of every environment (no mode variable at all)', () => {
    expect(build('localdev', localEnv())).toEqual([])
    expect(build('development', devEnv())).toEqual([])
    expect(build('production', prodEnv())).toEqual([])
  })
  it('treats a blank VITE_STUDENT_API_MODE as unset', () => {
    expect(build('production', { ...prodEnv(), VITE_STUDENT_API_MODE: '' })).toEqual([])
  })
  it('rejects secret-looking and dev-only VITE_ variables without printing values', () => {
    const errors = build(
      'production',
      prodEnv({ VITE_OPENAI_API_KEY: 'sk-super-secret-value', VITE_DEV_STUDENT_ID: '42' })
    )
    const text = errors.join('\n')
    expect(text).toMatch(/VITE_OPENAI_API_KEY looks like a secret/)
    expect(text).toMatch(/VITE_DEV_STUDENT_ID is a development-only variable/)
    expect(text).not.toContain('sk-super-secret-value')
  })
  it('allows VITE_DEV_* locally', () => {
    expect(build('localdev', localEnv({ VITE_DEV_STUDENT_ID: '1' }))).toEqual([])
  })
  it('Cloudflare: PROD builds only on master', () => {
    expect(build('production', prodEnv(), { cfPages: '1', cfBranch: 'master' })).toEqual([])
    expect(build('production', prodEnv(), { cfPages: '1', cfBranch: 'feature/x' }).join('\n')).toMatch(
      /only allowed for the "master" branch/
    )
    expect(build('production', prodEnv(), { cfPages: '1', cfBranch: 'develop' }).length).toBeGreaterThan(0)
  })
  it('Cloudflare: DEV builds are allowed on any branch (previews hit the DEV backend)', () => {
    expect(build('development', devEnv(), { cfPages: '1', cfBranch: 'feature/x' })).toEqual([])
  })
  it('Cloudflare: LOCAL builds are refused', () => {
    expect(build('localdev', localEnv(), { cfPages: '1', cfBranch: 'develop' }).join('\n')).toMatch(
      /must not run on Cloudflare/
    )
  })
  it('formats errors without values', () => {
    const msg = formatEnvErrors('production', ['VITE_API_BASE_URL is required'])
    expect(msg).toContain('Environment validation failed for mode "production"')
    expect(msg).toContain('- VITE_API_BASE_URL is required')
  })
})
