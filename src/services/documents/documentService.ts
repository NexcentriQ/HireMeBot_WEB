import { checkDocumentUrl, MIME_TYPE, sanitizeFileName, type DocumentKind } from './documentUrl'

/** 20 MB: far larger than any resume, small enough to stop a hostile or broken link. */
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024

export type DocumentErrorCode = 'BLOCKED' | 'EXPIRED' | 'TOO_LARGE' | 'OFFLINE' | 'UNAVAILABLE' | 'FAILED'

const MESSAGES: Record<DocumentErrorCode, string> = {
  BLOCKED: 'This document link can’t be opened safely.',
  EXPIRED: 'This document link has expired. Pull down to refresh and try again.',
  TOO_LARGE: 'This document is too large to open on your phone.',
  OFFLINE: 'You appear to be offline. Check your connection and try again.',
  UNAVAILABLE: 'Sharing isn’t available on this device.',
  FAILED: 'We couldn’t open this document. Please try again.'
}

/** User-safe: never contains the URL (it can be a signed link). */
export class DocumentError extends Error {
  readonly code: DocumentErrorCode
  constructor(code: DocumentErrorCode) {
    super(MESSAGES[code])
    this.name = 'DocumentError'
    this.code = code
  }
}

/** Side effects, injectable so the orchestration is testable without a device. */
export type DocumentDeps = {
  allowedHosts: readonly string[]
  /** Opens a validated https URL in the system browser (no app credentials are attached). */
  openInBrowser(url: string): Promise<void>
  /**
   * Downloads to the app's private cache and returns the local file. Must refuse
   * a response over `maxBytes`, re-validate the final (post-redirect) URL with
   * `isAllowedUrl`, never send an Authorization header, and throw
   * `DocumentError` ('EXPIRED' for 401/403/404/410, 'TOO_LARGE', 'OFFLINE').
   */
  download(args: {
    url: URL
    fileName: string
    maxBytes: number
    isAllowedUrl: (finalUrl: string) => boolean
  }): Promise<{ uri: string; remove(): Promise<void> }>
  isSharingAvailable(): Promise<boolean>
  share(uri: string, options: { mimeType: string; dialogTitle: string }): Promise<void>
}

/** How a document is presented: PDFs are viewed in the browser, everything else is downloaded and shared. */
export function actionFor(kind: DocumentKind): 'view' | 'download' {
  return kind === 'pdf' ? 'view' : 'download'
}

/**
 * Opens a resume / cover-letter link.
 *
 * - The URL is validated first (https, allowlisted host); anything else is refused
 *   with a generic message.
 * - PDF: system browser. DOCX/other: private download, share sheet, then delete.
 * - The Cognito token is never sent to a document URL, and URLs are never logged.
 */
export async function openDocument(rawUrl: string, label: string, deps: DocumentDeps): Promise<void> {
  const check = checkDocumentUrl(rawUrl, deps.allowedHosts)
  if (!check.ok) throw new DocumentError('BLOCKED')

  if (actionFor(check.kind) === 'view') {
    try {
      await deps.openInBrowser(check.url.toString())
    } catch {
      throw new DocumentError('FAILED')
    }
    return
  }

  if (!(await deps.isSharingAvailable())) throw new DocumentError('UNAVAILABLE')

  let downloaded: Awaited<ReturnType<DocumentDeps['download']>> | undefined
  try {
    downloaded = await deps.download({
      url: check.url,
      fileName: sanitizeFileName(label, check.kind),
      maxBytes: MAX_DOCUMENT_BYTES,
      isAllowedUrl: (finalUrl) => checkDocumentUrl(finalUrl, deps.allowedHosts).ok
    })
    await deps.share(downloaded.uri, { mimeType: MIME_TYPE[check.kind], dialogTitle: label })
  } catch (err) {
    if (err instanceof DocumentError) throw err
    throw new DocumentError('FAILED')
  } finally {
    // The private copy never outlives the share sheet.
    await downloaded?.remove().catch(() => undefined)
  }
}
