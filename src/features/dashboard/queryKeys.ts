/** Prefix shared by every student-scoped dashboard query (used for prefix invalidation/removal). */
export const STUDENT_DASHBOARD_KEY = 'student-dashboard'

/**
 * Stable TanStack Query key for the single dashboard response. Keyed by the
 * signed-in student's backend `studentId` (from `GET /auth/me`), so switching
 * students (or signing out and in as a different student) never reuses the
 * prior student's cache.
 */
export function studentDashboardKey(studentId?: string | number) {
  return [STUDENT_DASHBOARD_KEY, String(studentId ?? 'unknown')] as const
}
