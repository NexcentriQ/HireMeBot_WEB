/**
 * Pure rules for document links (resume / cover letter).
 *
 * The backend will hand out short-lived signed URLs. The app only follows a
 * link when it is https, carries no embedded credentials, and its host is on
 * the explicit allowlist from build configuration. An empty allowlist blocks
 * every document: there is no "allow everything" default.
 */

export type DocumentKind = 'pdf' | 'docx' | 'file'

export type DocumentUrlCheck =
  | { ok: true; url: URL; kind: DocumentKind }
  | { ok: false; reason: 'INVALID_URL' | 'NOT_HTTPS' | 'HAS_CREDENTIALS' | 'HOST_NOT_ALLOWED' | 'NO_ALLOWLIST' }

/** `example.com` matches exactly; `*.example.com` matches subdomains only (not the apex). */
export function hostMatches(host: string, pattern: string): boolean {
  const h = host.toLowerCase()
  const p = pattern.toLowerCase()
  if (p.startsWith('*.')) {
    const suffix = p.slice(1) // ".example.com"
    return h.length > suffix.length && h.endsWith(suffix)
  }
  return h === p
}

export function documentKindOf(url: URL): DocumentKind {
  const path = url.pathname.toLowerCase()
  if (path.endsWith('.pdf')) return 'pdf'
  if (path.endsWith('.docx')) return 'docx'
  return 'file'
}

export function checkDocumentUrl(raw: string, allowedHosts: readonly string[]): DocumentUrlCheck {
  if (allowedHosts.length === 0) return { ok: false, reason: 'NO_ALLOWLIST' }
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return { ok: false, reason: 'INVALID_URL' }
  }
  if (url.protocol !== 'https:') return { ok: false, reason: 'NOT_HTTPS' }
  if (url.username || url.password) return { ok: false, reason: 'HAS_CREDENTIALS' }
  if (!allowedHosts.some((pattern) => hostMatches(url.hostname, pattern))) {
    return { ok: false, reason: 'HOST_NOT_ALLOWED' }
  }
  return { ok: true, url, kind: documentKindOf(url) }
}

const EXTENSION: Record<DocumentKind, string> = { pdf: '.pdf', docx: '.docx', file: '' }

export const MIME_TYPE: Record<DocumentKind, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  file: 'application/octet-stream'
}

/**
 * A safe local file name derived from the app's own label ("Resume"), never
 * from the URL: no path separators, control characters, dots-only names or
 * absurd lengths, and the extension always matches the detected kind.
 */
export function sanitizeFileName(label: string, kind: DocumentKind): string {
  const base = label
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[^\p{L}\p{N} _-]/gu, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 60)
  return `${base || 'document'}${EXTENSION[kind]}`
}
