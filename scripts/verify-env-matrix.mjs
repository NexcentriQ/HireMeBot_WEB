// Verifies the environment guard rails of the mobile app.
//
//   npm run verify:env              rules matrix + real `expo config` runs
//   npm run verify:env -- --rules   rules matrix only (a few seconds)
//
// Part 1 (rules matrix) feeds many valid and invalid DEV / PROD / LOCAL
//   configurations through the SAME validation code the build and the app use
//   (`src/config/envRules.ts`).
// Part 2 (expo config) runs the real `expo config` against `app.config.ts` and
//   checks what would actually be embedded in a build: platforms, application
//   ids, URL scheme, API origin, cleartext-traffic flags, and that an invalid
//   DEV/PROD configuration refuses to build.
//
// Scenarios supply every value themselves (and disable .env file loading), so
// the result does not depend on a developer's git-ignored .env.local. No
// network access and no real credentials: the Cognito values are fake.
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rulesOnly = process.argv.includes('--rules')

let rules
try {
  rules = await import(pathToFileURL(path.join(root, 'src', 'config', 'envRules.ts')).href)
} catch (error) {
  console.error('Could not load src/config/envRules.ts. This script needs Node >= 22.18 (native TypeScript support).')
  console.error(String(error?.message ?? error))
  process.exit(2)
}
const { validateBuildEnv, resolveAppConfig, rawValuesFromEnv, APP_IDENTITIES } = rules

const DEV_API = 'https://api-dev.copilotnora.com'
const PROD_API = 'https://api.copilotnora.com'
const FAKE_COGNITO = {
  COGNITO_USER_POOL_ID: 'us-east-2_TestPool1',
  COGNITO_CLIENT_ID: 'abcdefghij0123456789',
  COGNITO_DOMAIN: 'nora-test.auth.us-east-2.amazoncognito.com'
}
const DEV_ENV = { ...FAKE_COGNITO, APP_ENV: 'development', API_BASE_URL: DEV_API }
const PROD_ENV = { ...FAKE_COGNITO, APP_ENV: 'production', API_BASE_URL: PROD_API }
const LOCAL_ENV = { ...FAKE_COGNITO, APP_ENV: 'local', API_BASE_URL: 'http://10.0.2.2:3000' }

// Values that must never be echoed back in an error message.
const NEVER_PRINTED = [FAKE_COGNITO.COGNITO_CLIENT_ID, FAKE_COGNITO.COGNITO_USER_POOL_ID, FAKE_COGNITO.COGNITO_DOMAIN]
const CANARY = 'canary-secret-value-123'

const without = (env, key) => {
  const copy = { ...env }
  delete copy[key]
  return copy
}

/** `profile` mimics EAS_BUILD_PROFILE (a cloud build); undefined = a local run. */
const scenarios = [
  // ---- valid ------------------------------------------------------------------
  { name: 'LOCAL, Android emulator host (10.0.2.2, http)', env: LOCAL_ENV, expect: 'pass' },
  { name: 'LOCAL, iOS simulator (127.0.0.1, http)', env: { ...LOCAL_ENV, API_BASE_URL: 'http://127.0.0.1:3000' }, expect: 'pass' },
  { name: 'LOCAL, LAN address for a physical device', env: { ...LOCAL_ENV, API_BASE_URL: 'http://192.168.1.20:3000' }, expect: 'pass' },
  { name: 'DEV, correct DEV API', env: DEV_ENV, expect: 'pass' },
  { name: 'DEV via EAS profile "development"', env: DEV_ENV, profile: 'development', expect: 'pass' },
  { name: 'DEV via EAS profile "preview"', env: DEV_ENV, profile: 'preview', expect: 'pass' },
  { name: 'PROD, correct PROD API', env: PROD_ENV, expect: 'pass' },
  { name: 'PROD via EAS profile "production"', env: PROD_ENV, profile: 'production', expect: 'pass' },
  { name: 'Document host allowlist with a bucket pattern', env: { ...DEV_ENV, DOCUMENT_HOST_ALLOWLIST: 'docs.example.com,*.s3.us-east-2.amazonaws.com' }, expect: 'pass' },
  // ---- cross-environment contamination -----------------------------------------
  { name: 'DEV with the PROD API', env: { ...DEV_ENV, API_BASE_URL: PROD_API }, expect: 'fail', match: /API_BASE_URL points to the PROD environment/ },
  { name: 'PROD with the DEV API', env: { ...PROD_ENV, API_BASE_URL: DEV_API }, expect: 'fail', match: /API_BASE_URL points to the DEV environment/ },
  { name: 'PROD with localhost', env: { ...PROD_ENV, API_BASE_URL: 'http://127.0.0.1:3000' }, expect: 'fail', match: /points to a local network address/ },
  { name: 'PROD with the Android emulator host', env: { ...PROD_ENV, API_BASE_URL: 'http://10.0.2.2:3000' }, expect: 'fail', match: /points to a local network address/ },
  { name: 'DEV with a LAN address', env: { ...DEV_ENV, API_BASE_URL: 'http://192.168.0.5:3000' }, expect: 'fail', match: /points to a local network address/ },
  { name: 'LOCAL with the PROD API', env: { ...LOCAL_ENV, API_BASE_URL: PROD_API }, expect: 'fail', match: /LOCAL build may only use localhost/ },
  { name: 'LOCAL with the DEV API', env: { ...LOCAL_ENV, API_BASE_URL: DEV_API }, expect: 'fail', match: /LOCAL build may only use localhost/ },
  { name: 'Cleartext (http) PROD API', env: { ...PROD_ENV, API_BASE_URL: 'http://api.copilotnora.com' }, expect: 'fail', match: /must use https/ },
  { name: 'Cleartext (http) DEV API', env: { ...DEV_ENV, API_BASE_URL: 'http://api-dev.copilotnora.com' }, expect: 'fail', match: /must use https/ },
  { name: 'Look-alike host', env: { ...PROD_ENV, API_BASE_URL: 'https://api.copilotnora.com.evil.example' }, expect: 'fail', match: /unrecognised origin/ },
  // ---- malformed values ---------------------------------------------------------
  { name: 'API URL with a path', env: { ...PROD_ENV, API_BASE_URL: `${PROD_API}/v1` }, expect: 'fail', match: /bare origin/ },
  { name: 'API URL with credentials', env: { ...PROD_ENV, API_BASE_URL: 'https://user:pw@api.copilotnora.com' }, expect: 'fail', match: /must not contain credentials/ },
  { name: 'API URL that is not a URL', env: { ...DEV_ENV, API_BASE_URL: 'not a url' }, expect: 'fail', match: /not a valid absolute URL/ },
  // ---- missing / unsupported ----------------------------------------------------
  { name: 'Missing API_BASE_URL', env: without(PROD_ENV, 'API_BASE_URL'), expect: 'fail', match: /API_BASE_URL is required/ },
  { name: 'Missing COGNITO_CLIENT_ID', env: without(DEV_ENV, 'COGNITO_CLIENT_ID'), expect: 'fail', match: /COGNITO_CLIENT_ID is required/ },
  { name: 'Missing COGNITO_USER_POOL_ID', env: without(DEV_ENV, 'COGNITO_USER_POOL_ID'), expect: 'fail', match: /COGNITO_USER_POOL_ID is required/ },
  { name: 'Missing COGNITO_DOMAIN', env: without(DEV_ENV, 'COGNITO_DOMAIN'), expect: 'fail', match: /COGNITO_DOMAIN is required/ },
  { name: 'Missing APP_ENV', env: without(PROD_ENV, 'APP_ENV'), expect: 'fail', match: /APP_ENV is missing/ },
  { name: 'Unsupported APP_ENV', env: { ...PROD_ENV, APP_ENV: 'staging' }, expect: 'fail', match: /not a supported value/ },
  { name: 'Placeholder client id copied from .env.example', env: { ...DEV_ENV, COGNITO_CLIENT_ID: 'xxxxxxxxxxxxxxxxxxxxxxxxxx' }, expect: 'fail', match: /COGNITO_CLIENT_ID still contains a placeholder/ },
  { name: 'Hosted UI domain from another AWS region than the pool', env: { ...DEV_ENV, COGNITO_DOMAIN: 'nora-test.auth.us-west-2.amazoncognito.com' }, expect: 'fail', match: /different AWS region/ },
  { name: 'Whole-TLD document host', env: { ...DEV_ENV, DOCUMENT_HOST_ALLOWLIST: '*.com' }, expect: 'fail', match: /entire top-level domain/ },
  { name: 'Invalid document host pattern', env: { ...DEV_ENV, DOCUMENT_HOST_ALLOWLIST: 'https://docs.example.com/path' }, expect: 'fail', match: /invalid host pattern/ },
  // ---- EAS build profile must agree with the environment -------------------------
  { name: 'production profile building a DEV environment', env: DEV_ENV, profile: 'production', expect: 'fail', match: /requires "production"/ },
  { name: 'development profile building a PROD environment', env: PROD_ENV, profile: 'development', expect: 'fail', match: /requires "development"/ },
  { name: 'preview profile building a PROD environment', env: PROD_ENV, profile: 'preview', expect: 'fail', match: /requires "development"/ },
  { name: 'Unsupported EAS profile', env: DEV_ENV, profile: 'staging', expect: 'fail', match: /Unsupported EAS build profile/ },
  { name: 'LOCAL environment inside a cloud build', env: LOCAL_ENV, profile: 'development', expect: 'fail', match: /LOCAL build must not be produced by EAS/ },
  // ---- removed mock / bypass switches --------------------------------------------
  { name: 'Removed STUDENT_API_MODE=mock', env: { ...DEV_ENV, STUDENT_API_MODE: 'mock' }, expect: 'fail', match: /STUDENT_API_MODE was removed/ },
  { name: 'Removed EXPO_PUBLIC_STUDENT_API_MODE', env: { ...DEV_ENV, EXPO_PUBLIC_STUDENT_API_MODE: 'live' }, expect: 'fail', match: /EXPO_PUBLIC_STUDENT_API_MODE was removed/ },
  { name: 'Removed DEV_STUDENT_ID (fake identity)', env: { ...DEV_ENV, DEV_STUDENT_ID: '1' }, expect: 'fail', match: /DEV_STUDENT_ID was removed/ },
  { name: 'Removed EXPO_PUBLIC_DEV_AUTH_BYPASS', env: { ...DEV_ENV, EXPO_PUBLIC_DEV_AUTH_BYPASS: 'true' }, expect: 'fail', match: /EXPO_PUBLIC_DEV_AUTH_BYPASS was removed/ },
  // ---- secrets in public variables ------------------------------------------------
  { name: 'Secret-looking EXPO_PUBLIC variable', env: { ...PROD_ENV, EXPO_PUBLIC_OPENAI_API_KEY: CANARY }, expect: 'fail', match: /EXPO_PUBLIC_OPENAI_API_KEY looks like a secret/, canary: CANARY },
  { name: 'Secret-looking EXPO_PUBLIC client secret', env: { ...DEV_ENV, EXPO_PUBLIC_COGNITO_CLIENT_SECRET: CANARY }, expect: 'fail', match: /EXPO_PUBLIC_COGNITO_CLIENT_SECRET looks like a secret/, canary: CANARY }
]

let failures = 0
const fail = (message) => {
  failures += 1
  console.log(`  FAIL  ${message}`)
}
const ok = (message) => console.log(`  ok    ${message}`)

// ----------------------------------------------------------------------------------
console.log('Part 1: rules matrix (src/config/envRules.ts)\n')

for (const s of scenarios) {
  const problems = validateBuildEnv(s.env, { easProfile: s.profile })
  const text = problems.join('\n')
  if (s.expect === 'pass') {
    if (problems.length > 0) {
      fail(`${s.name}: expected no problems but got:\n          ${problems.join('\n          ')}`)
      continue
    }
    const resolved = resolveAppConfig(rawValuesFromEnv(s.env))
    const identity = APP_IDENTITIES[s.env.APP_ENV]
    if (!resolved.ok) fail(`${s.name}: validation passed but resolveAppConfig failed`)
    else if (resolved.config.cognito.redirectSignIn !== `${identity.scheme}://oauthredirect`) {
      fail(`${s.name}: unexpected sign-in redirect URI ${resolved.config.cognito.redirectSignIn}`)
    } else if (resolved.config.cognito.redirectSignOut !== `${identity.scheme}://signout`) {
      fail(`${s.name}: unexpected sign-out redirect URI ${resolved.config.cognito.redirectSignOut}`)
    } else ok(s.name)
    continue
  }
  if (problems.length === 0) {
    fail(`${s.name}: expected a failure but validation passed`)
  } else if (!s.match.test(text)) {
    fail(`${s.name}: failed, but not with ${s.match}. Got:\n          ${problems.join('\n          ')}`)
  } else if ([...NEVER_PRINTED, s.canary].filter(Boolean).some((v) => text.includes(v))) {
    fail(`${s.name}: an error message printed a configuration value`)
  } else ok(s.name)
}

// DEV and PROD must be installable side by side and never share an OAuth redirect.
{
  const { development: dev, production: prod, local } = APP_IDENTITIES
  const distinct = dev.applicationId !== prod.applicationId && dev.scheme !== prod.scheme
  const localIsDev = local.applicationId === dev.applicationId && local.scheme === dev.scheme
  if (distinct && localIsDev && prod.applicationId === 'com.copilotnora.student' && prod.scheme === 'hiremebot') {
    ok('DEV and PROD have distinct application ids and URL schemes (LOCAL reuses DEV)')
  } else fail('application identities are not isolated per environment')
}

// ----------------------------------------------------------------------------------
if (rulesOnly) {
  console.log(failures ? `\n${failures} check(s) failed.` : '\nAll rule checks passed (expo config runs skipped).')
  process.exit(failures ? 1 : 0)
}

console.log('\nPart 2: real `expo config` runs against app.config.ts (about 15 s each)\n')

function runExpoConfig(env, profile) {
  const childEnv = {
    ...process.env,
    // Never read a developer's .env.local; scenarios provide everything.
    EXPO_NO_DOTENV: '1',
    CI: '1',
    APP_ENV: '',
    API_BASE_URL: '',
    COGNITO_USER_POOL_ID: '',
    COGNITO_CLIENT_ID: '',
    COGNITO_DOMAIN: '',
    DOCUMENT_HOST_ALLOWLIST: '',
    EAS_BUILD_PROFILE: '',
    ...env,
    ...(profile ? { EAS_BUILD_PROFILE: profile } : {})
  }
  const result = spawnSync('npx', ['expo', 'config', '--json', '--type', 'public'], {
    cwd: root,
    env: childEnv,
    encoding: 'utf8',
    shell: process.platform === 'win32',
    maxBuffer: 16 * 1024 * 1024
  })
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' }
}

const SECRET_PATTERNS = [
  ['AWS access key id', /AKIA[0-9A-Z]{16}/],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['OpenAI-style key', /sk-[A-Za-z0-9]{32,}/],
  ['JWT-looking token', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/]
]
const LOCAL_HOSTS = /localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.|\b172\.(1[6-9]|2\d|3[01])\./
/** Hosts that must not appear anywhere in the resolved config of a given environment. */
const FORBIDDEN = {
  development: [/(?<![-\w])api\.copilotnora\.com/, LOCAL_HOSTS],
  production: [/api-dev\.copilotnora\.com/, LOCAL_HOSTS]
}

function androidCleartext(exp) {
  const plugin = (exp.plugins ?? []).find((p) => Array.isArray(p) && p[0] === 'expo-build-properties')
  return plugin?.[1]?.android?.usesCleartextTraffic
}

function checkBuilt(name, env, appEnv) {
  const { status, stdout, stderr } = runExpoConfig(env)
  if (status !== 0) return fail(`${name}: expo config failed:\n          ${(stderr || stdout).trim().split('\n').slice(0, 6).join('\n          ')}`)
  let exp
  try {
    exp = JSON.parse(stdout)
  } catch {
    return fail(`${name}: expo config did not print JSON`)
  }
  const identity = APP_IDENTITIES[appEnv]
  const problems = []
  if (JSON.stringify(exp.platforms) !== JSON.stringify(['ios', 'android'])) problems.push(`platforms is ${JSON.stringify(exp.platforms)} (expected ios + android only)`)
  if (exp.web !== undefined) problems.push('config has a "web" section')
  if (exp.ios?.bundleIdentifier !== identity.applicationId) problems.push(`iOS bundle id is ${exp.ios?.bundleIdentifier}`)
  if (exp.android?.package !== identity.applicationId) problems.push(`Android package is ${exp.android?.package}`)
  if (exp.scheme !== identity.scheme) problems.push(`URL scheme is ${exp.scheme}`)
  if (exp.name !== identity.displayName) problems.push(`display name is ${exp.name}`)
  if (exp.extra?.hmb?.apiBaseUrl !== env.API_BASE_URL) problems.push(`embedded API origin is ${exp.extra?.hmb?.apiBaseUrl}`)
  if (exp.android?.allowBackup !== false) problems.push('Android allowBackup is not disabled')
  for (const permission of ['READ_EXTERNAL_STORAGE', 'WRITE_EXTERNAL_STORAGE', 'SYSTEM_ALERT_WINDOW']) {
    if (!(exp.android?.blockedPermissions ?? []).includes(`android.permission.${permission}`)) problems.push(`Android permission ${permission} is not blocked`)
  }
  const local = appEnv === 'local'
  if (androidCleartext(exp) !== local) problems.push(`Android usesCleartextTraffic is ${androidCleartext(exp)} (expected ${local})`)
  const ats = exp.ios?.infoPlist?.NSAppTransportSecurity
  if (local ? !ats?.NSAllowsLocalNetworking : ats !== undefined) problems.push('iOS App Transport Security exception does not match the environment')
  if (ats?.NSAllowsArbitraryLoads) problems.push('iOS allows arbitrary HTTP loads')
  for (const pattern of FORBIDDEN[appEnv] ?? []) if (pattern.test(stdout)) problems.push(`forbidden endpoint matched ${pattern}`)
  for (const [label, pattern] of SECRET_PATTERNS) if (pattern.test(stdout)) problems.push(`possible ${label} in config`)
  if (/X-Dev-Student-Id|STUDENT_API_MODE|DEV_AUTH_BYPASS/.test(stdout)) problems.push('config contains a mock / bypass marker')
  if (problems.length) fail(`${name}:\n          ${problems.join('\n          ')}`)
  else ok(name)
}

function checkRefused(name, env, match, profile) {
  const { status, stdout, stderr } = runExpoConfig(env, profile)
  const text = `${stderr}\n${stdout}`
  if (status === 0) fail(`${name}: expo config succeeded but the build must be refused`)
  else if (!match.test(text)) fail(`${name}: refused, but not with ${match}. Got:\n          ${text.trim().split('\n').slice(0, 6).join('\n          ')}`)
  else ok(`${name} (refused)`)
}

checkBuilt('LOCAL build identity and cleartext scope', LOCAL_ENV, 'local')
checkBuilt('DEV build identity, https only', DEV_ENV, 'development')
checkBuilt('PROD build identity, https only', PROD_ENV, 'production')
checkRefused('DEV build with the PROD API', { ...DEV_ENV, API_BASE_URL: PROD_API }, /points to the PROD environment/)
checkRefused('PROD build with the DEV API', { ...PROD_ENV, API_BASE_URL: DEV_API }, /points to the DEV environment/)
checkRefused('PROD build with localhost', { ...PROD_ENV, API_BASE_URL: 'http://127.0.0.1:3000' }, /local network address/)
checkRefused('production EAS profile with a DEV environment', DEV_ENV, /requires "production"/, 'production')

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll environment checks passed.')
process.exit(failures ? 1 : 0)
