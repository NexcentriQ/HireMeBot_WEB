import type { DashboardResponse } from '@/types/api'
import { studentHttpGet } from './httpClient'

/**
 * Student-facing API facade. Every call goes to the real backend of the
 * current environment (the validated `API_BASE_URL`): there is no mock or sample-data
 * implementation, and a failed request surfaces as an error with a retry
 * affordance — it is never replaced by placeholder data.
 */
export type GetDashboardOptions = {
  signal?: AbortSignal
  /** Signed-in student's backend `studentId` (from `GET /auth/me`). Required. */
  studentId?: number | string
}

export interface StudentService {
  getDashboard(opts?: GetDashboardOptions): Promise<DashboardResponse>
}

export class StudentApiService implements StudentService {
  async getDashboard(opts: GetDashboardOptions = {}): Promise<DashboardResponse> {
    // No query params — the backend always reports the current date and
    // returns every page inline. The student is identified by the Bearer token.
    return studentHttpGet<DashboardResponse>('/api/v1/student/applications', opts)
  }
}

/** Public facade (a plain object so `vi.spyOn(studentService, 'getDashboard')` works in tests). */
const api = new StudentApiService()
export const studentService: StudentService = {
  getDashboard: (opts) => api.getDashboard(opts)
}

/**
 * Front-end only helper. The backend returns `companyName` but no brand slug;
 * we derive one from the display name to pick a brand mark/color locally.
 */
export function companySlugFor(companyName: string): string {
  return companyName.toLowerCase().replace(/[^a-z0-9]+/g, '')
}
