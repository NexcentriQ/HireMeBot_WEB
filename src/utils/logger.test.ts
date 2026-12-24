const { logger } = jest.requireActual<typeof import('./logger')>('./logger')

describe('logger', () => {
  const originalDev = (globalThis as { __DEV__?: boolean }).__DEV__
  let warn: jest.SpyInstance
  let error: jest.SpyInstance

  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => {})
    error = jest.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    ;(globalThis as { __DEV__?: boolean }).__DEV__ = originalDev
    jest.restoreAllMocks()
  })

  it('is completely silent in release builds', () => {
    ;(globalThis as { __DEV__?: boolean }).__DEV__ = false
    logger.warn('context', new Error('boom'))
    logger.error('context', new Error('boom'))
    expect(warn).not.toHaveBeenCalled()
    expect(error).not.toHaveBeenCalled()
  })

  it('logs only the context and the error NAME in development — never the message, URL, token or code', () => {
    ;(globalThis as { __DEV__?: boolean }).__DEV__ = true
    const err = Object.assign(new Error('GET https://x/doc?X-Amz-Signature=abc failed; code=auth-code-1; Bearer eyJabc.def.ghi'), {
      name: 'FetchError'
    })
    logger.warn('download failed', err)
    expect(warn).toHaveBeenCalledWith('[hmb] download failed: FetchError')
    const printed = JSON.stringify(warn.mock.calls)
    expect(printed).not.toMatch(/X-Amz|auth-code|Bearer|eyJ/)
  })

  it('never prints objects passed as the error (they can hold request/response payloads)', () => {
    ;(globalThis as { __DEV__?: boolean }).__DEV__ = true
    logger.warn('x', { accessToken: 'secret-token', name: 'Custom' })
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret-token')
  })
})
