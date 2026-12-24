import { DocumentError, MAX_DOCUMENT_BYTES, actionFor, openDocument, type DocumentDeps } from './documentService'
import { checkDocumentUrl, hostMatches, sanitizeFileName } from './documentUrl'

const HOSTS = ['docs.example.com', '*.cdn.example.org']

describe('hostMatches', () => {
  it('matches an exact host case-insensitively', () => {
    expect(hostMatches('Docs.Example.com', 'docs.example.com')).toBe(true)
    expect(hostMatches('other.example.com', 'docs.example.com')).toBe(false)
  })

  it('wildcards match subdomains but not the apex or look-alikes', () => {
    expect(hostMatches('a.cdn.example.org', '*.cdn.example.org')).toBe(true)
    expect(hostMatches('a.b.cdn.example.org', '*.cdn.example.org')).toBe(true)
    expect(hostMatches('cdn.example.org', '*.cdn.example.org')).toBe(false)
    expect(hostMatches('evilcdn.example.org', '*.cdn.example.org')).toBe(false)
    expect(hostMatches('a.cdn.example.org.evil.com', '*.cdn.example.org')).toBe(false)
  })
})

describe('checkDocumentUrl', () => {
  it('accepts an https URL on an allowlisted host and detects the kind', () => {
    const pdf = checkDocumentUrl('https://docs.example.com/r/resume.PDF?sig=abc', HOSTS)
    expect(pdf).toMatchObject({ ok: true, kind: 'pdf' })
    expect(checkDocumentUrl('https://x.cdn.example.org/cv.docx', HOSTS)).toMatchObject({ ok: true, kind: 'docx' })
    expect(checkDocumentUrl('https://docs.example.com/blob', HOSTS)).toMatchObject({ ok: true, kind: 'file' })
  })

  it.each([
    ['http://docs.example.com/a.pdf', 'NOT_HTTPS'],
    ['ftp://docs.example.com/a.pdf', 'NOT_HTTPS'],
    ['javascript:alert(1)', 'NOT_HTTPS'],
    ['file:///data/user/0/x', 'NOT_HTTPS'],
    ['https://user:pw@docs.example.com/a.pdf', 'HAS_CREDENTIALS'],
    ['https://evil.com/a.pdf', 'HOST_NOT_ALLOWED'],
    ['https://docs.example.com.evil.com/a.pdf', 'HOST_NOT_ALLOWED'],
    ['not a url', 'INVALID_URL'],
    ['', 'INVALID_URL']
  ])('refuses %s', (raw, reason) => {
    expect(checkDocumentUrl(raw, HOSTS)).toEqual({ ok: false, reason })
  })

  it('blocks everything when no host is allowlisted', () => {
    expect(checkDocumentUrl('https://docs.example.com/a.pdf', [])).toEqual({ ok: false, reason: 'NO_ALLOWLIST' })
  })
})

describe('sanitizeFileName', () => {
  it('uses the label, not the URL, and forces the right extension', () => {
    expect(sanitizeFileName('Resume', 'docx')).toBe('Resume.docx')
    expect(sanitizeFileName('Cover Letter', 'pdf')).toBe('Cover_Letter.pdf')
  })

  it('strips path traversal, separators and control characters', () => {
    expect(sanitizeFileName('../../etc/passwd', 'docx')).toBe('etcpasswd.docx')
    expect(sanitizeFileName('a\\b/c\u0000d', 'file')).toBe('abcd')
    expect(sanitizeFileName('...', 'pdf')).toBe('document.pdf')
    expect(sanitizeFileName('', 'docx')).toBe('document.docx')
  })

  it('caps the length', () => {
    expect(sanitizeFileName('x'.repeat(500), 'pdf').length).toBeLessThanOrEqual(64)
  })
})

type Download = DocumentDeps['download']

function makeDeps(over: Partial<DocumentDeps> = {}) {
  const remove = jest.fn(async () => undefined)
  const mocks = {
    openInBrowser: jest.fn<ReturnType<DocumentDeps['openInBrowser']>, Parameters<DocumentDeps['openInBrowser']>>(async () => undefined),
    download: jest.fn<ReturnType<Download>, Parameters<Download>>(async () => ({ uri: 'file:///cache/documents/1/Resume.docx', remove })),
    isSharingAvailable: jest.fn(async () => true),
    share: jest.fn<ReturnType<DocumentDeps['share']>, Parameters<DocumentDeps['share']>>(async () => undefined)
  }
  const deps: DocumentDeps = { allowedHosts: HOSTS, ...mocks, ...over }
  return { deps, remove, ...mocks }
}

describe('openDocument', () => {
  it('opens a PDF in the system browser and downloads nothing', async () => {
    const { deps, openInBrowser, download } = makeDeps()
    await openDocument('https://docs.example.com/a.pdf?sig=1', 'Resume', deps)
    expect(openInBrowser).toHaveBeenCalledWith('https://docs.example.com/a.pdf?sig=1')
    expect(download).not.toHaveBeenCalled()
  })

  it('downloads a DOCX, shares it, then deletes the private copy', async () => {
    const { deps, remove, download, share } = makeDeps()
    await openDocument('https://docs.example.com/a.docx', 'Resume', deps)
    expect(download).toHaveBeenCalledWith(expect.objectContaining({ fileName: 'Resume.docx', maxBytes: MAX_DOCUMENT_BYTES }))
    expect(share).toHaveBeenCalledWith(
      'file:///cache/documents/1/Resume.docx',
      expect.objectContaining({ mimeType: expect.stringContaining('wordprocessingml') })
    )
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('deletes the private copy even when sharing fails', async () => {
    const { deps, remove } = makeDeps({
      share: async () => {
        throw new Error('boom')
      }
    })
    await expect(openDocument('https://docs.example.com/a.docx', 'Resume', deps)).rejects.toMatchObject({ code: 'FAILED' })
    expect(remove).toHaveBeenCalledTimes(1)
  })

  it('refuses a blocked URL before doing any I/O', async () => {
    const { deps, openInBrowser, download } = makeDeps()
    await expect(openDocument('https://evil.com/a.pdf', 'Resume', deps)).rejects.toMatchObject({ code: 'BLOCKED' })
    await expect(openDocument('http://docs.example.com/a.docx', 'Resume', deps)).rejects.toMatchObject({ code: 'BLOCKED' })
    expect(openInBrowser).not.toHaveBeenCalled()
    expect(download).not.toHaveBeenCalled()
  })

  it('hands the downloader a final-URL check that enforces the same allowlist', async () => {
    const { deps, download } = makeDeps()
    await openDocument('https://docs.example.com/a.docx', 'Resume', deps)
    const { isAllowedUrl } = download.mock.calls[0]![0]
    expect(isAllowedUrl('https://docs.example.com/redirected.docx')).toBe(true)
    expect(isAllowedUrl('https://evil.com/x.docx')).toBe(false)
    expect(isAllowedUrl('http://docs.example.com/x.docx')).toBe(false)
  })

  it('passes download errors through with their user-safe code', async () => {
    const { deps } = makeDeps({
      download: async () => {
        throw new DocumentError('EXPIRED')
      }
    })
    await expect(openDocument('https://docs.example.com/a.docx', 'Resume', deps)).rejects.toMatchObject({ code: 'EXPIRED' })
  })

  it('reports an unavailable share sheet without downloading', async () => {
    const { deps, download } = makeDeps({ isSharingAvailable: async () => false })
    await expect(openDocument('https://docs.example.com/a.docx', 'Resume', deps)).rejects.toMatchObject({ code: 'UNAVAILABLE' })
    expect(download).not.toHaveBeenCalled()
  })

  it('never puts the URL in an error message', async () => {
    const url = 'https://docs.example.com/a.pdf?sig=SECRET'
    const { deps } = makeDeps({
      openInBrowser: async () => {
        throw new Error(url)
      }
    })
    const err = await openDocument(url, 'Resume', deps).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(DocumentError)
    expect((err as Error).message).not.toContain('SECRET')
  })
})

describe('actionFor', () => {
  it('views PDFs and downloads everything else', () => {
    expect(actionFor('pdf')).toBe('view')
    expect(actionFor('docx')).toBe('download')
    expect(actionFor('file')).toBe('download')
  })
})
