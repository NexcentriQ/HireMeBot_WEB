/**
 * A URL that is safe to hand to the system browser: http(s) only (never
 * `javascript:`, `file:`, `intent:` or custom schemes) and no embedded
 * credentials. Returns the normalised URL, or null.
 */
export function safeWebUrl(raw: string | null | undefined): string | null {
  if (!raw) return null
  try {
    const url = new URL(raw.trim())
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (url.username || url.password) return null
    return url.toString()
  } catch {
    return null
  }
}
