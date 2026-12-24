import { useQuery, type UseQueryResult } from '@tanstack/react-query'
import { studentService } from '@/services/api/studentService'
import type { DashboardResponse } from '@/types/api'
import { useAuth } from '@/providers/AuthProvider'
import { studentIdFromAccount } from '@/features/auth/account'
import { studentDashboardKey } from './queryKeys'

const ONE_HOUR_MS = 60 * 60 * 1000
const TWO_HOURS_MS = 2 * ONE_HOUR_MS

/**
 * Fetches the single dashboard payload. Backs Home, Applications, Application
 * Details and Profile from one shared cache entry.
 *
 * The student id comes from the signed-in account. The query stays disabled
 * until it is known, so nothing is fetched (or cached) for an unidentified
 * student. Route guards guarantee an ACTIVE account before any student screen
 * renders.
 *
 * Cache policy (in memory only; private student data is never written to disk):
 *   staleTime: 1 hour   cached response is served fresh for an hour
 *   gcTime:    2 hours  retained after the last screen unmounts
 *   refetchInterval: 1h while a subscriber is mounted AND the app is in the
 *                       foreground (React Query's focus manager is wired to
 *                       AppState), so there is no background polling.
 *   refetchOnWindowFocus: returning to the foreground refetches only data that
 *                       is already stale; reporting-date rollover is handled
 *                       explicitly by `useReportingDateInvalidation`.
 */
export function useStudentDashboard(): UseQueryResult<DashboardResponse> {
  const { account } = useAuth()
  const studentId = studentIdFromAccount(account)

  return useQuery<DashboardResponse>({
    queryKey: studentDashboardKey(studentId),
    queryFn: ({ signal }) => studentService.getDashboard({ signal, studentId }),
    enabled: studentId !== undefined,
    staleTime: ONE_HOUR_MS,
    gcTime: TWO_HOURS_MS,
    refetchInterval: ONE_HOUR_MS,
    refetchIntervalInBackground: false
    // `retry` deliberately omitted: defers to the QueryClient-level default.
  })
}
