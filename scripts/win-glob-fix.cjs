// Workaround for an upstream Expo bug on Windows. Loaded with `node --require`.
//
// `@expo/config-plugins` builds glob patterns with `path.join`, which yields backslashes on
// Windows (`C:\proj\android\app\src\debug\java\**\*.kt`). `tinyglobby` treats a backslash as an
// escape character, so the pattern degrades into a crawl of the whole project (including
// node_modules) and `expo prebuild` / `expo run:android` appears to hang for many minutes.
//
// This wraps `tinyglobby` so patterns always use forward slashes. It changes nothing in
// node_modules and does nothing on macOS / Linux. Remove it (and scripts/expo-win.mjs) once the
// installed Expo SDK no longer needs it. Use it through `npm run android:win` or
// `node scripts/expo-win.mjs <expo command>`.
const Module = require('module')

if (process.platform === 'win32') {
  const originalLoad = Module._load
  const toForwardSlashes = (pattern) =>
    typeof pattern === 'string' ? pattern.replace(/\\/g, '/') : Array.isArray(pattern) ? pattern.map(toForwardSlashes) : pattern

  Module._load = function patchedLoad(request) {
    const loaded = originalLoad.apply(this, arguments)
    if (request !== 'tinyglobby' || loaded.__forwardSlashes) return loaded
    const wrapped = Object.create(loaded)
    for (const name of ['glob', 'globSync']) {
      const original = loaded[name]
      Object.defineProperty(wrapped, name, {
        enumerable: true,
        value: (patterns, ...rest) => original(toForwardSlashes(patterns), ...rest)
      })
    }
    Object.defineProperty(wrapped, '__forwardSlashes', { value: true })
    return wrapped
  }
}
