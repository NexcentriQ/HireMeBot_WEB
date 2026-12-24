/**
 * The only place the app may write to the console.
 *
 * Rules (OWASP MASVS-STORAGE / PRIVACY):
 * - Silent in release builds.
 * - In development it logs a context label and the error *name* only. It never
 *   logs error messages, objects, URLs, tokens, OAuth codes, PKCE verifiers,
 *   signed document URLs or student data, because those can all be embedded in
 *   exception text.
 */

function errorName(err: unknown): string {
  if (err && typeof err === 'object' && 'name' in err) return String((err as { name: unknown }).name)
  return typeof err === 'string' ? 'Error' : 'Unknown'
}

function write(level: 'warn' | 'error', context: string, err?: unknown): void {
  if (!__DEV__) return
  const line = err === undefined ? `[hmb] ${context}` : `[hmb] ${context}: ${errorName(err)}`
  // eslint-disable-next-line no-console
  console[level](line)
}

export const logger = {
  warn: (context: string, err?: unknown) => write('warn', context, err),
  error: (context: string, err?: unknown) => write('error', context, err)
}
