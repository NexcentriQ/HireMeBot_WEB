import { setAccessTokenProvider } from '@/services/auth/accessToken'
import { AuthServiceError } from '@/features/auth/types'
import { ApiError, studentHttpGet } from './httpClient'
import { StudentApiService, studentService } from './studentService'

/**
 * Tests for the HTTP layer of the student API (the only data source: there is
 * no mock implementation in the app). `fetch` and the token provider are
 * replaced per test; the base URL comes from the (mocked) validated config.
 */
jest.mock('@/config/env', () => ({
  getAppConfig: () => ({ apiBaseUrl: 'https://api-dev.copilotnora.com' })
}))

const DASHBOARD_PATH = '/api/v1/student/applications'

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}

const emptyDashboard = {
  studentId: 1000000002,
  date: '2026-10-29',
  student: { firstName: 'Sarah', lastName: 'Johnson', email: 'sarah.johnson@example.com', phoneE164: '+17135550123', phoneVerified: true },
  totalApplications: 0,
  pageSize: 20,
  totalPages: 0,
  pages: {},
  statistics: {}
}

let fetchSpy: jest.SpyInstance

beforeEach(() => {
  setAccessTokenProvider(async () => 'test-access-token')
  fetchSpy = jest.spyOn(global, 'fetch')
})
afterEach(() => {
  jest.restoreAllMocks()
  setAccessTokenProvider(async () => null)
})

describe('StudentApiService / studentHttpGet', () => {
  it('issues GET /api/v1/student/applications to the configured API with no query params', async () => {
    fetchSpy.mockResolvedValue(json({ success: true, data: emptyDashboard }))

    await new StudentApiService().getDashboard({ studentId: 1000000002 })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [calledUrl, init] = fetchSpy.mock.calls[0]!
    expect(String(calledUrl)).toBe(`https://api-dev.copilotnora.com${DASHBOARD_PATH}`)
    expect(String(calledUrl)).not.toContain('?')
    expect(init.method).toBe('GET')
    expect(init.credentials).toBe('omit')
  })

  it('authenticates with the Cognito Bearer access token only — never a dev student header', async () => {
    fetchSpy.mockResolvedValue(json({ success: true, data: emptyDashboard }))
    await studentService.getDashboard({ studentId: 1000000007 })

    const headers = new Headers(fetchSpy.mock.calls[0]![1].headers as ConstructorParameters<typeof Headers>[0])
    expect(headers.get('Authorization')).toBe('Bearer test-access-token')
    expect(headers.get('X-Dev-Student-Id')).toBeNull()
    expect([...headers.keys()].some((k) => /student-id|dev/i.test(k))).toBe(false)
  })

  it('never puts the student id (or any identity) in the URL or body: the backend derives it from the token', async () => {
    fetchSpy.mockResolvedValue(json({ success: true, data: emptyDashboard }))
    await studentService.getDashboard({ studentId: 1000000007 })
    expect(String(fetchSpy.mock.calls[0]![0])).not.toContain('1000000007')
    expect(fetchSpy.mock.calls[0]![1].body).toBeUndefined()
  })

  it('signed out (no access token): fails with a 401 ApiError and never calls the backend', async () => {
    setAccessTokenProvider(async () => null)
    await expect(new StudentApiService().getDashboard({ studentId: 1 })).rejects.toMatchObject({
      status: 401,
      code: 'NO_SESSION'
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('offline while renewing the token is a transient network error, not a signed-out session', async () => {
    setAccessTokenProvider(async () => {
      throw new AuthServiceError('NETWORK', 'offline')
    })
    const err = await new StudentApiService().getDashboard({ studentId: 1 }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).isNetwork).toBe(true)
    expect((err as ApiError).isUnauthorized).toBe(false)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('refuses to call the backend without a student id', async () => {
    await expect(new StudentApiService().getDashboard()).rejects.toThrow(/student id is required/i)
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it.each([
    { phoneE164: '+17135550123', phoneVerified: true },
    { phoneE164: '+17135550123', phoneVerified: false },
    { phoneE164: null, phoneVerified: false }
  ])('returns data.student verbatim from the single dashboard call (%j) with no profile request', async (phone) => {
    const student = { firstName: 'Sarah', lastName: 'Johnson', email: 'sarah.johnson@example.com', ...phone }
    fetchSpy.mockResolvedValue(json({ success: true, data: { ...emptyDashboard, student } }))

    const result = await new StudentApiService().getDashboard({ studentId: 1000000002 })

    expect(result.student).toEqual(student)
    expect(fetchSpy).toHaveBeenCalledTimes(1)
    expect(String(fetchSpy.mock.calls[0]![0])).not.toMatch(/profile/i)
  })

  it('never falls back to placeholder data when the backend fails', async () => {
    fetchSpy.mockResolvedValue(
      json({ success: false, error: 'SERVICE_UNAVAILABLE', message: 'The service is temporarily unavailable.' }, 503)
    )
    let resolved: unknown
    let caught: unknown
    try {
      resolved = await studentService.getDashboard({ studentId: 1000000002 })
    } catch (e) {
      caught = e
    }
    expect(resolved).toBeUndefined()
    expect(caught).toBeInstanceOf(ApiError)
    expect((caught as ApiError).status).toBe(503)
    expect((caught as ApiError).isTransient).toBe(true)
  })

  it('wraps a 403 error-envelope response in ApiError', async () => {
    fetchSpy.mockResolvedValue(
      json({ success: false, error: 'FORBIDDEN', message: 'Student authentication is not configured' }, 403)
    )
    const err = (await studentService.getDashboard({ studentId: 1 }).catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.code).toBe('FORBIDDEN')
    expect(err.status).toBe(403)
  })

  it('treats a 401 from the API as an unauthorized session', async () => {
    fetchSpy.mockResolvedValue(json({ message: 'Unauthorized' }, 401))
    const err = (await studentService.getDashboard({ studentId: 1 }).catch((e: unknown) => e)) as ApiError
    expect(err.isUnauthorized).toBe(true)
  })

  it('rejects a success response that is not the standard envelope', async () => {
    fetchSpy.mockResolvedValue(json({ unexpected: true }))
    await expect(studentService.getDashboard({ studentId: 1 })).rejects.toMatchObject({ message: /unexpected response/i })
  })

  it('wraps a network failure as a status-0 ApiError', async () => {
    fetchSpy.mockRejectedValue(new TypeError('Network request failed'))
    const err = (await studentService.getDashboard({ studentId: 1 }).catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(0)
    expect(err.isNetwork).toBe(true)
  })

  it('does not leak the token or URL into the error it throws', async () => {
    fetchSpy.mockRejectedValue(new TypeError('Network request failed for https://api-dev.copilotnora.com'))
    const err = (await studentService.getDashboard({ studentId: 1 }).catch((e: unknown) => e)) as ApiError
    expect(err.message).not.toContain('test-access-token')
    expect(err.message).not.toContain('copilotnora')
  })

  it('aborts a request that exceeds the timeout and reports a network error', async () => {
    fetchSpy.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })))
        })
    )
    const err = (await studentHttpGet(DASHBOARD_PATH, { studentId: 1, timeoutMs: 20 }).catch((e: unknown) => e)) as ApiError
    expect(err).toBeInstanceOf(ApiError)
    expect(err.isNetwork).toBe(true)
  })

  it('cancels the in-flight request when the caller aborts (e.g. sign-out clearing the cache)', async () => {
    let seenSignal: AbortSignal | undefined
    fetchSpy.mockImplementation(
      (_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          seenSignal = init.signal ?? undefined
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })))
        })
    )
    const controller = new AbortController()
    const pending = studentHttpGet(DASHBOARD_PATH, { studentId: 1, signal: controller.signal }).catch((e: unknown) => e)
    await new Promise((r) => setImmediate(r))
    controller.abort()
    const err = await pending
    expect(seenSignal?.aborted).toBe(true)
    expect(err).toBeInstanceOf(ApiError)
  })
})
