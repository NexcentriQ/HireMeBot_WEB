// Static guard rails for the mobile-only, no-mock, no-token-leak rules.
//
//   npm run verify:source
//
// Scans the app's own source (app/, src/; tests are excluded because they may
// legitimately mention a forbidden name in an assertion) and the repository
// layout. It does not replace code review: it makes the rules that are easy to
// violate by accident fail loudly in CI.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const rel = (file) => path.relative(root, file).split(path.sep).join('/')

let failures = 0
const fail = (message) => {
  failures += 1
  console.log(`  FAIL  ${message}`)
}
const ok = (message) => console.log(`  ok    ${message}`)

function walk(dir, out = []) {
  if (!existsSync(dir)) return out
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === '.git') continue
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) walk(full, out)
    else out.push(full)
  }
  return out
}

/** Removes comments so a rule written in a doc comment ("never use AsyncStorage") is not a violation. */
function stripComments(text) {
  return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1')
}

const isTest = (file) => /\.test\.(ts|tsx)$/.test(file)
const sourceFiles = [...walk(path.join(root, 'app')), ...walk(path.join(root, 'src'))].filter(
  (f) => /\.(ts|tsx)$/.test(f) && !isTest(f)
)
const code = new Map(sourceFiles.map((f) => [rel(f), stripComments(readFileSync(f, 'utf8'))]))

console.log(`Scanning ${sourceFiles.length} source files\n`)

// ---- 1. Forbidden identifiers in runtime code --------------------------------------
const FORBIDDEN = [
  ['plain AsyncStorage (tokens/PII must live in SecureStore or memory)', /AsyncStorage/],
  ['an embedded WebView', /\bWebView\b|react-native-webview/],
  ['web-only globals', /\b(localStorage|sessionStorage)\b|\bwindow\.\w+|\bdocument\.(getElementById|querySelector\w*|createElement|body|cookie|addEventListener|documentElement)\b|import\.meta/],
  ['react-native-web / react-dom / react-router', /from ['"](react-native-web|react-dom|react-router|react-router-dom)['"]/],
  ['the dev-only student header', /X-Dev-Student-Id/i],
  ['a mock student service / API mode switch', /MockStudentService|STUDENT_API_MODE|DEV_STUDENT_ID/],
  ['a simulated OTP', /DEV_MOCK_OTP|dev-simulated|simulat\w*Otp/i],
  ['an auth bypass', /DEV_AUTH_BYPASS|authBypass|skipAuth/i],
  ['direct console output (use src/utils/logger)', /\bconsole\.(log|info|debug|warn|error|trace)\b/],
  ['arbitrary code execution', /\beval\(|new Function\(/],
  ['cleartext http:// literals', /['"`]http:\/\//],
  ['the ID token used as a Bearer credential', /Bearer \$\{[^}]*idToken/i]
]
// Where a rule legitimately has to name the thing it forbids.
const EXCEPT = {
  'a mock student service / API mode switch': ['src/config/envRules.ts'],
  'an auth bypass': ['src/config/envRules.ts'],
  'direct console output (use src/utils/logger)': ['src/utils/logger.ts']
}
for (const [label, pattern] of FORBIDDEN) {
  const hits = [...code].filter(([file, text]) => pattern.test(text) && !(EXCEPT[label] ?? []).includes(file)).map(([file]) => file)
  if (hits.length) fail(`runtime code contains ${label}: ${hits.join(', ')}`)
  else ok(`no ${label}`)
}

// ---- 2. Network and credential call sites are confined --------------------------------
const CONFINED = [
  ['Authorization header', /\bAuthorization\b\s*:/, ['src/services/api/httpClient.ts', 'src/services/auth/studentAccountApi.ts']],
  ['fetch() call', /\bfetch\s*\(/, ['src/services/api/httpClient.ts', 'src/services/auth/studentAccountApi.ts', 'src/services/auth/tokenEndpoint.ts']],
  ['SecureStore access', /expo-secure-store/, ['src/services/storage/secureStorage.ts']],
  ['external browser open', /WebBrowser\.open(Browser|AuthSession)Async|Linking\.openURL/, [
    'src/features/applications/ApplicationDetailsScreen.tsx',
    'src/services/auth/cognitoOAuth.ts',
    'src/services/documents/nativeDocumentDeps.ts'
  ]]
]
for (const [label, pattern, allowed] of CONFINED) {
  const hits = [...code].filter(([file, text]) => pattern.test(text) && !allowed.includes(file)).map(([file]) => file)
  if (hits.length) fail(`${label} appears outside ${allowed.join(', ')}: ${hits.join(', ')}`)
  else ok(`${label} is confined to ${allowed.length} reviewed module(s)`)
}

// The access token (never the ID token) authorises API calls: the API clients must not touch the ID token.
{
  const clients = ['src/services/api/httpClient.ts', 'src/services/auth/studentAccountApi.ts', 'src/services/auth/accessToken.ts']
  const bad = clients.filter((file) => /id_?token/i.test(code.get(file) ?? ''))
  if (bad.length) fail(`API credential code references the ID token: ${bad.join(', ')}`)
  else ok('API clients never reference the ID token (Bearer = access token)')
}

// Logger calls take a context label and an error: never interpolate secrets or personal data into the label.
{
  const bad = []
  for (const [file, text] of code) {
    for (const match of text.matchAll(/logger\.(warn|error)\(([^)]*)\)/g)) {
      if (/\$\{\s*(\w+\.)*(token|accessToken|idToken|refreshToken|code|verifier|url|link|email|phone)\w*\s*\}/i.test(match[2])) bad.push(`${file}: ${match[0]}`)
    }
  }
  if (bad.length) fail(`logger calls interpolate sensitive values:\n          ${bad.join('\n          ')}`)
  else ok('logger calls never interpolate tokens, codes, URLs or contact details')
}

// ---- 3. Repository is mobile-only --------------------------------------------------------
const pkg = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
const declared = { ...pkg.dependencies, ...pkg.devDependencies }
const BANNED_DEPS = [
  'vite', '@vitejs/plugin-react', 'vite-plugin-pwa', 'workbox-build', 'react-router', 'react-router-dom', 'react-native-web',
  'react-dom', 'tailwindcss', 'postcss', 'autoprefixer', '@capacitor/core', '@capacitor/cli', 'cordova', '@ionic/react', 'electron',
  'react-native-webview', 'aws-amplify', '@aws-amplify/auth', '@react-native-async-storage/async-storage', 'expo-notifications'
]
const presentBanned = BANNED_DEPS.filter((name) => name in declared)
if (presentBanned.length) fail(`package.json declares: ${presentBanned.join(', ')}`)
else ok('package.json declares no web, wrapper, Amplify, AsyncStorage or push dependency')

const webScripts = Object.keys(pkg.scripts ?? {}).filter((name) => /(^|:)web($|:)|build:web|^dev$|^preview$/.test(name))
if (webScripts.length) fail(`package.json has web scripts: ${webScripts.join(', ')}`)
else ok('package.json has no web start/build script')
if (pkg.main !== 'expo-router/entry') fail(`package.json "main" is ${pkg.main}`)
else ok('entry point is expo-router/entry')

const WEB_FILES = ['index.html', 'vite.config.ts', 'tailwind.config.ts', 'postcss.config.js', 'vercel.json', 'app.json', 'public', 'src/main.tsx', 'src/styles', '_legacy_web']
const presentWeb = WEB_FILES.filter((f) => existsSync(path.join(root, f)))
if (presentWeb.length) fail(`web/legacy files still present: ${presentWeb.join(', ')}`)
else ok('no web entry, bundler, PWA or deployment files in the tree')

// ---- 4. Nothing sensitive is tracked ------------------------------------------------------
let tracked = []
try {
  tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
} catch {
  fail('could not list tracked files (is this a git checkout?)')
}
const isEnvFile = (f) => /(^|\/)\.env(\.|$)/.test(f) && f !== '.env.example'
const isCredentialFile = (f) =>
  /\.(jks|keystore|p8|p12|mobileprovision|pem)$/.test(f) || /(^|\/)(google-services\.json|GoogleService-Info\.plist|credentials\.json)$/.test(f)
const trackedBad = tracked.filter((f) => isEnvFile(f) || isCredentialFile(f))
if (trackedBad.length) fail(`secret-bearing files are tracked: ${trackedBad.join(', ')}`)
else ok('no .env files (other than .env.example), keystores or credential files are tracked')

const nativeTracked = tracked.filter((f) => /^(android|ios)\//.test(f))
if (nativeTracked.length) fail('generated native folders (android/, ios/) are tracked')
else ok('native projects are generated by expo prebuild, not committed')

const SECRET_PATTERNS = [
  ['AWS access key id', /AKIA[0-9A-Z]{16}/],
  ['private key block', /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ['OpenAI-style key', /sk-[A-Za-z0-9]{32,}/],
  ['JWT-looking token', /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
  ['client secret assignment', /client_secret['"]?\s*[:=]\s*['"][A-Za-z0-9]{12,}/i]
]
const leaks = []
for (const file of tracked) {
  if (!/\.(ts|tsx|js|mjs|json|md|yml|yaml|env|example|txt)$/.test(file) || file === 'package-lock.json') continue
  const full = path.join(root, file)
  if (!existsSync(full)) continue
  const text = readFileSync(full, 'utf8')
  for (const [label, pattern] of SECRET_PATTERNS) if (pattern.test(text)) leaks.push(`${file} (${label})`)
}
if (leaks.length) fail(`possible secrets in tracked files: ${leaks.join(', ')}`)
else ok(`no secret-looking strings in ${tracked.length} tracked files`)

// ---- 5. Public configuration carries no secrets -------------------------------------------
{
  const example = existsSync(path.join(root, '.env.example')) ? readFileSync(path.join(root, '.env.example'), 'utf8') : ''
  const secretNames = [...example.matchAll(/^\s*(?:EXPO_PUBLIC_)?([A-Z0-9_]+)=/gm)].map((m) => m[1]).filter((n) => /SECRET|PASSWORD|PRIVATE|ACCESS_KEY|API_KEY|TOKEN/.test(n))
  if (secretNames.length) fail(`.env.example defines secret-looking variables: ${secretNames.join(', ')}`)
  else ok('.env.example defines only public configuration')
}

console.log(failures ? `\n${failures} check(s) failed.` : '\nAll source rules passed.')
process.exit(failures ? 1 : 0)
