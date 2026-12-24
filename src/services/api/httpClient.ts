import { getAppConfig } from '@/config/env'
import { getAccessToken, isNetworkAuthError } from '@/services/auth/accessToken'
import type { ApiErrorEnvelope, ApiSuccessEnvelope } from '@/types/api'

/**
 * Narrow error class the UI can branch on. Covers both HTTP-level errors
 * (status + optional server `error` code / `message`) and network-level
 * failures (status = 0).
 */
export class ApiError extends Error {
  readonly status: number
  readonly code: string | undefined
  readonly details: string[] | undefined

  constructor(args: { status: number; code?: string; message: string; details?: string[] }) {
    super(args.message)
    this.name = 'ApiError'
    this.status = args.status
    this.code = args.code
    this.details = args.details
  }

  get isNetwork(): boolean {
    return this.status === 0
  }

  get isTransient(): boolean {
    return this.status === 503 || this.isNetwork
  }

  /** The session is missing or the API rejected the token: sign in again. */
  get isUnauthorized(): boolean {
    return this.status === 401 || this.code === 'NO_SESSION'
  }
}

export const REQUEST_TIMEOUT_MS = 20_000

type HttpOptions = {
  /** Cancels the request (React Query passes its own signal). */
  signal?: AbortSignal
  /** Backend `studentId` of the signed-in student (from `GET /auth/me`). Required. */
  studentId?: number | string
  timeoutMs?: number
}

/**
 * Student-authenticated GET helper. Builds the URL from the validated app
 * configuration, attaches the Cognito Bearer ACCESS token, unwraps the
 * standard `{ success, data }` envelope, and throws `ApiError` for anything
 * else.
 *
 * The backend derives the student from the verified token. `studentId` is only
 * required here so callers can never issue a request (or populate a cache
 * entry) for an unidentified student; it is never sent to the server.
 *
 * Never retries. Never logs request or response bodies. The token is only ever
 * sent to the configured API origin.
 */
export async function studentHttpGet<T>(path: string, opts: HttpOptions = {}): Promise<T> {
  const { studentId } = opts
  if (studentId === undefined || studentId === '') {
    // Programmer error: the UI only calls this for an active, signed-in student.
    throw new Error('A signed-in student id is required to call the student API.')
  }
  const url = joinUrl(getAppConfig().apiBaseUrl, path)

  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Cache-Control': 'no-store',
    Authorization: `Bearer ${await requireAccessToken()}`
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? REQUEST_TIMEOUT_MS)
  const onCallerAbort = () => controller.abort()
  if (opts.signal?.aborted) controller.abort()
  else opts.signal?.addEventListener('abort', onCallerAbort)

  let res: Response
  let body: unknown = null
  try {
    res = await fetch(url, {
      method: 'GET',
      headers,
      // Auth is header-based (Cognito Bearer token), not cookie-based.
      credentials: 'omit',
      signal: controller.signal
    })
    const contentType = res.headers.get('content-type') ?? ''
    body = contentType.includes('application/json') ? ((await res.json().catch(() => null)) as unknown) : null
  } catch {
    throw new ApiError({
      status: 0,
      code: 'NETWORK',
      message: 'We couldn’t reach HireMeBot. Check your connection and try again.'
    })
  } finally {
    clearTimeout(timer)
    opts.signal?.removeEventListener('abort', onCallerAbort)
  }

  if (res.ok) {
    if (body && typeof body === 'object' && (body as ApiSuccessEnvelope<T>).success === true) {
      return (body as ApiSuccessEnvelope<T>).data
    }
    throw new ApiError({ status: res.status, message: 'The server returned an unexpected response shape.' })
  }

  if (body && typeof body === 'object' && (body as ApiErrorEnvelope).success === false) {
    const envelope = body as ApiErrorEnvelope
    throw new ApiError({
      status: res.status,
      code: envelope.error,
      message: envelope.message,
      details: envelope.details
    })
  }

  throw new ApiError({ status: res.status, message: `Request failed with status ${res.status}.` })
}

async function requireAccessToken(): Promise<string> {
  let token: string | null
  try {
    token = await getAccessToken()
  } catch (err) {
    // Offline while renewing the token: transient, not a signed-out session.
    if (isNetworkAuthError(err)) {
      throw new ApiError({
        status: 0,
        code: 'NETWORK',
        message: 'We couldn’t reach HireMeBot. Check your connection and try again.'
      })
    }
    token = null
  }
  if (!token) throw new ApiError({ status: 401, code: 'NO_SESSION', message: 'You are signed out. Please sign in again.' })
  return token
}

function joinUrl(base: string, path: string): string {
  const p = path.startsWith('/') ? path : `/${path}`
  return `${base.replace(/\/+$/, '')}${p}`
}
