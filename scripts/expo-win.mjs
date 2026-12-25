// Runs an Expo CLI command with scripts/win-glob-fix.cjs preloaded (see that file for why).
//
//   node scripts/expo-win.mjs run:android
//   node scripts/expo-win.mjs prebuild --platform android --no-install
//
// Also reachable as `npm run android:win`. On macOS / Linux the preload is a no-op, so the
// plain `npm run android` / `npm run ios` scripts are the right ones there.
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
if (args.length === 0) {
  console.error('Usage: node scripts/expo-win.mjs <expo command and arguments>')
  process.exit(2)
}

const preload = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'win-glob-fix.cjs').replace(/\\/g, '/')
const existing = process.env.NODE_OPTIONS ? `${process.env.NODE_OPTIONS} ` : ''
const env = { ...process.env, NODE_OPTIONS: `${existing}--require "${preload}"` }

const child = spawn('npx', ['expo', ...args], { stdio: 'inherit', env, shell: process.platform === 'win32' })
child.on('exit', (code, signal) => process.exit(code ?? (signal ? 1 : 0)))
