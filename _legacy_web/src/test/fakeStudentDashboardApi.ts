import { vi } from 'vitest'
import { FAKE_ACCESS_TOKEN, getFakeCognitoUser } from './fakeAmplifyAuth'
import { DASHBOARD_FIXTURE } from './dashboardData'

/**
 * In-memory stand-in for the backend's student dashboard endpoint
 * (`GET /api/v1/student/applications`), installed for every test by
 * src/test/setup.ts as the global `fetch`. The real `studentHttpGet` code
 * (URL building, Bearer token, envelope parsing) runs against it; there is no
 * mock implementation inside `src/`.
 *
 * Answers 401 unless a fake user is signed in and the Bearer token matches,
 * like the real API.
 */
export type FakeDashboardCall = { url: string; headers: Headers }

export const fakeDashboardCalls: FakeDashboardCall[] = []

async function simulateFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = String(input)
  if (!url.endsWith('/api/v1/student/applications')) {
    throw new Error(`fakeStudentDashboardApi: unexpected URL ${url}`)
  }
  const headers = new Headers(init?.headers)
  fakeDashboardCalls.push({ url, headers })

  const authorized = getFakeCognitoUser() !== null && headers.get('Authorization') === `Bearer ${FAKE_ACCESS_TOKEN}`
  const body = authorized
    ? { success: true, data: structuredClone(DASHBOARD_FIXTURE) }
    : { success: false, error: 'UNAUTHORIZED', message: 'Unauthorized' }
  return new Response(JSON.stringify(body), {
    status: authorized ? 200 : 401,
    headers: { 'Content-Type': 'application/json' }
  })
}

export const fakeDashboardFetch = vi.fn(simulateFetch)

export function installFakeStudentDashboardApi(): void {
  fakeDashboardCalls.length = 0
  fakeDashboardFetch.mockReset().mockImplementation(simulateFetch)
  vi.stubGlobal('fetch', fakeDashboardFetch)
}
