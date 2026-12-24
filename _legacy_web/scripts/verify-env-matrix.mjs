// End-to-end check of the environment guard rails using REAL `vite build` runs
// (not just unit tests). Each scenario builds into its own folder under
// dist-verify/ so DEV and PROD evidence never overwrite each other.
//
//   npm run verify:env
//
// Scenarios override variables through the process environment (which Vite
// gives precedence over .env files), so the result does not depend on any
// personal, git-ignored .env.local on the machine. No network access and no
// real credentials: Cognito values below are fake placeholders.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const outRoot = path.join(root, 'dist-verify')
const viteBin = path.join(root, 'node_modules', 'vite', 'bin', 'vite.js')

const DEV_API = 'https://api-dev.copilotnora.com'
const PROD_API = 'https://api.copilotnora.com'
const DEV_APP = 'https://student-dev.copilotnora.com'
const PROD_APP = 'https://student.copilotnora.com'
const FAKE_COGNITO = {
  VITE_COGNITO_USER_POOL_ID: 'us-east-1_TestPool1',
  VITE_COGNITO_CLIENT_ID: 'testclientid0123',
  VITE_COGNITO_DOMAIN: 'nora-test.auth.us-east-1.amazoncognito.com'
}
// DEV / PROD / LOCAL values are NOT committed any more (Cloudflare project
// variables / a developer's .env.local), so every scenario supplies the full set
// itself. Real process variables outrank env files in Vite, which keeps the
// result independent of any .env.local on the machine.
const DEV_ENV = {
  ...FAKE_COGNITO,
  VITE_APP_ENV: 'development',
  VITE_API_BASE_URL: DEV_API,
  VITE_COGNITO_REDIRECT_URL: `${DEV_APP}/auth/callback`,
  VITE_COGNITO_SIGNOUT_URL: `${DEV_APP}/login`
}
const PROD_ENV = {
  ...FAKE_COGNITO,
  VITE_APP_ENV: 'production',
  VITE_API_BASE_URL: PROD_API,
  VITE_COGNITO_REDIRECT_URL: `${PROD_APP}/auth/callback`,
  VITE_COGNITO_SIGNOUT_URL: `${PROD_APP}/login`
}
const LOCAL_ENV = {
  VITE_APP_ENV: 'local',
  VITE_API_BASE_URL: 'http://127.0.0.1:3000',
  VITE_COGNITO_REDIRECT_URL: 'http://localhost:5173/auth/callback',
  VITE_COGNITO_SIGNOUT_URL: 'http://localhost:5173/login'
}
// Blank the optional variables a developer's git-ignored .env.local may define,
// so scenarios are reproducible on any machine (Cloudflare has no .env.local).
const BASE = {
  VITE_STUDENT_API_MODE: '',
  VITE_DEV_STUDENT_ID: '',
  VITE_API_PROXY_TARGET: '',
  VITE_ACCOUNT_LOOKUP_URL: '',
  VITE_STUDENT_REGISTRATION_URL: '',
  CF_PAGES: '',
  CF_PAGES_BRANCH: ''
}

/** Hosts that must not appear in a bundle of a given environment. */
const FORBIDDEN = {
  local: [/api-dev\.copilotnora\.com/, /(?<!-dev)api\.copilotnora\.com/, /student(-dev)?\.copilotnora\.com/],
  development: [/(?<![-\w])api\.copilotnora\.com/, /student\.copilotnora\.com/, /127\.0\.0\.1:3000/, /localhost:(3000|5173|8080)/],
  production: [/api-dev\.copilotnora\.com/, /student-dev\.copilotnora\.com/, /127\.0\.0\.1:3000/, /localhost:(3000|5173|8080)/]
}
const EXPECTED = { local: null, development: DEV_API, production: PROD_API }
/**
 * No bundle (any environment) may contain placeholder/sample data, a mock mode,
 * or the dev-only student header. These strings come from the removed mock layer
 * and from the test-only fixtures.
 */
const NO_MOCK_MARKERS = [
  ['mock student service', /MockStudentService|STUDENT_API_MODE|VITE_STUDENT_API_MODE/],
  ['fixture/sample dashboard data', /john\.doe@example\.com|files\.example\.test|sample-resume|sample-cover-letter/],
  ['simulated OTP code', /DEV_MOCK_OTP|dev-simulated/],
  ['dev-only student header', /X-Dev-Student-Id/]
]
const SECRET_PATTERNS = [
  ['AWS access key id', /AKIA[0-9A-Z]{16}/],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['OpenAI-style key', /sk-[A-Za-z0-9]{32,}/],
  ['JWT-looking token', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/]
]

const scenarios = [
  { name: 'LOCAL, valid localhost config', mode: 'localdev', env: { ...LOCAL_ENV }, expect: 'pass', bundle: 'local' },
  { name: 'DEV, correct DEV API', mode: 'development', env: { ...DEV_ENV }, expect: 'pass', bundle: 'development' },
  { name: 'PROD, correct PROD API', mode: 'production', env: { ...PROD_ENV }, expect: 'pass', bundle: 'production' },
  { name: 'DEV with PROD API', mode: 'development', env: { ...DEV_ENV, VITE_API_BASE_URL: PROD_API }, expect: 'fail', match: /VITE_API_BASE_URL points to the PROD environment/ },
  { name: 'PROD with DEV API', mode: 'production', env: { ...PROD_ENV, VITE_API_BASE_URL: DEV_API }, expect: 'fail', match: /VITE_API_BASE_URL points to the DEV environment/ },
  { name: 'PROD with localhost API', mode: 'production', env: { ...PROD_ENV, VITE_API_BASE_URL: 'http://127.0.0.1:3000' }, expect: 'fail', match: /VITE_API_BASE_URL points to a localhost address/ },
  { name: 'DEV with localhost API', mode: 'development', env: { ...DEV_ENV, VITE_API_BASE_URL: 'http://localhost:8080' }, expect: 'fail', match: /VITE_API_BASE_URL points to a localhost address/ },
  { name: 'Missing required variable (VITE_API_BASE_URL)', mode: 'production', env: { ...PROD_ENV, VITE_API_BASE_URL: '' }, expect: 'fail', match: /VITE_API_BASE_URL is required/ },
  { name: 'Missing required variable (VITE_COGNITO_CLIENT_ID)', mode: 'development', env: { ...DEV_ENV, VITE_COGNITO_CLIENT_ID: '' }, expect: 'fail', match: /VITE_COGNITO_CLIENT_ID is required/ },
  { name: 'Missing VITE_APP_ENV', mode: 'production', env: { ...PROD_ENV, VITE_APP_ENV: '' }, expect: 'fail', match: /VITE_APP_ENV is missing/ },
  { name: 'Invalid application environment', mode: 'production', env: { ...PROD_ENV, VITE_APP_ENV: 'staging' }, expect: 'fail', match: /not a supported value/ },
  { name: 'PROD build with DEV environment and DEV API', mode: 'production', env: { ...DEV_ENV }, expect: 'fail', match: /requires "production"/ },
  { name: 'Non-HTTPS remote API', mode: 'production', env: { ...PROD_ENV, VITE_API_BASE_URL: 'http://api.copilotnora.com' }, expect: 'fail', match: /must use https/ },
  { name: 'Invalid API URL', mode: 'development', env: { ...DEV_ENV, VITE_API_BASE_URL: 'not a url' }, expect: 'fail', match: /not a valid absolute URL/ },
  { name: 'Unsupported Vite mode', mode: 'staging', env: { ...DEV_ENV }, expect: 'fail', match: /Unsupported Vite mode/ },
  { name: 'Removed mock switch (VITE_STUDENT_API_MODE=mock) in DEV', mode: 'development', env: { ...DEV_ENV, VITE_STUDENT_API_MODE: 'mock' }, expect: 'fail', match: /VITE_STUDENT_API_MODE was removed/ },
  { name: 'Removed mock switch (VITE_STUDENT_API_MODE=live) in PROD', mode: 'production', env: { ...PROD_ENV, VITE_STUDENT_API_MODE: 'live' }, expect: 'fail', match: /VITE_STUDENT_API_MODE was removed/ },
  { name: 'Secret-looking VITE_ variable', mode: 'production', env: { ...PROD_ENV, VITE_OPENAI_API_KEY: 'canary-secret-value-123' }, expect: 'fail', match: /VITE_OPENAI_API_KEY looks like a secret/, secretCanary: 'canary-secret-value-123' },
  { name: 'Cloudflare PROD build on a non-master branch', mode: 'production', env: { ...PROD_ENV, CF_PAGES: '1', CF_PAGES_BRANCH: 'feature/x' }, expect: 'fail', match: /only allowed for the "master" branch/ },
  { name: 'Cloudflare PROD build on master', mode: 'production', env: { ...PROD_ENV, CF_PAGES: '1', CF_PAGES_BRANCH: 'master' }, expect: 'pass', bundle: 'production', outName: 'production-cf-master' }
]

function listFiles(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) out.push(...listFiles(full))
    else out.push(full)
  }
  return out
}

function inspectBundle(dir, kind) {
  const problems = []
  const files = listFiles(dir)
  const maps = files.filter((f) => f.endsWith('.map'))
  if (maps.length) problems.push(`source maps were generated (${maps.length})`)
  const text = files
    // _headers is deliberately excluded: it names the DEV domain for X-Robots-Tag in every build.
    .filter((f) => /\.(js|html|webmanifest|css|json)$/.test(f))
    .map((f) => readFileSync(f, 'utf8'))
    .join('\n')
  const expected = EXPECTED[kind]
  if (expected && !text.includes(expected)) problems.push(`expected API origin ${expected} not found in bundle`)
  for (const pattern of FORBIDDEN[kind]) {
    if (pattern.test(text)) problems.push(`forbidden endpoint matched ${pattern}`)
  }
  for (const [label, pattern] of SECRET_PATTERNS) {
    if (pattern.test(text)) problems.push(`possible ${label} in bundle`)
  }
  for (const [label, pattern] of NO_MOCK_MARKERS) {
    if (pattern.test(text)) problems.push(`bundle contains ${label} (${pattern})`)
  }
  if (files.some((f) => f.includes(`${path.sep}samples${path.sep}`))) problems.push('bundle ships a samples/ folder')
  if (!files.some((f) => path.basename(f) === '_headers')) problems.push('_headers missing from dist')
  return problems
}

rmSync(outRoot, { recursive: true, force: true })
mkdirSync(outRoot, { recursive: true })

const results = []
for (const s of scenarios) {
  const outDir = path.join(outRoot, s.outName ?? s.bundle ?? `rejected-${results.length}`)
  const proc = spawnSync(
    process.execPath,
    [viteBin, 'build', '--mode', s.mode, '--outDir', outDir, '--emptyOutDir'],
    { cwd: root, env: { ...process.env, ...BASE, ...s.env }, encoding: 'utf8', timeout: 240000 }
  )
  const output = `${proc.stdout ?? ''}\n${proc.stderr ?? ''}`
  const passed = proc.status === 0
  const notes = []
  let ok = s.expect === 'pass' ? passed : !passed
  if (s.expect === 'fail' && !passed && s.match && !s.match.test(output)) {
    ok = false
    notes.push(`failed, but not with the expected message ${s.match}`)
  }
  if (s.secretCanary && output.includes(s.secretCanary)) {
    ok = false
    notes.push('secret value was echoed in build output')
  }
  if (s.expect === 'pass' && passed) {
    const problems = inspectBundle(outDir, s.bundle)
    if (problems.length) {
      ok = false
      notes.push(...problems)
    }
  }
  if (s.expect === 'pass' && !passed) notes.push(output.trim().split('\n').slice(-6).join(' | '))
  if (s.expect === 'fail' && existsSync(outDir) && listFiles(outDir).length > 0) {
    ok = false
    notes.push('a rejected build still wrote output')
  }
  results.push({ name: s.name, mode: s.mode, expect: s.expect.toUpperCase(), actual: passed ? 'PASS' : 'FAIL', ok, notes })
  console.log(`${ok ? 'OK  ' : 'BAD '} [${s.mode.padEnd(11)}] expect ${s.expect.toUpperCase().padEnd(4)} got ${passed ? 'PASS' : 'FAIL'}  ${s.name}${notes.length ? `\n       ${notes.join('\n       ')}` : ''}`)
}

const bad = results.filter((r) => !r.ok)
console.log(`\n${results.length - bad.length}/${results.length} scenarios behaved as required.`)
console.log('Artifacts kept in dist-verify/ (git-ignored): local, development, production.')
process.exit(bad.length ? 1 : 0)
