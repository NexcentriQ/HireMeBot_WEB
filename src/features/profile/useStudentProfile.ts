import { useEffect, useMemo } from 'react'
import { useStudentDashboard } from '@/features/dashboard/useStudentDashboard'
import { parseStudentProfile } from './studentProfile'
import type { StudentProfile } from '@/types/api'
import { logger } from '@/utils/logger'

export type StudentProfileView = {
  /** The validated profile, or null while loading / on error / if malformed. */
  profile: StudentProfile | null
  /** No dashboard response yet and no error. */
  isLoading: boolean
  /** The dashboard request failed and there is no earlier response to show. */
  isError: boolean
  /** A response arrived but `data.student` is missing or malformed. */
  isInvalid: boolean
  error: unknown
  refetch: () => void
}

/**
 * Derives the student profile from the SAME TanStack Query entry that powers
 * the dashboard. It is a selector, not a query: no separate cache key and no
 * extra backend request, so the profile shares the one-hour freshness,
 * midnight invalidation and logout clearing of the dashboard response.
 */
export function useStudentProfile(): StudentProfileView {
  const query = useStudentDashboard()
  const { data } = query

  const parsed = useMemo(() => (data ? parseStudentProfile(data.student) : null), [data])

  useEffect(() => {
    if (parsed && !parsed.ok) {
      // Field names only; profile values are PII and are never logged.
      logger.error(`student-profile: malformed "student" object (${parsed.problems.join(', ')})`)
    }
  }, [parsed])

  return {
    profile: parsed?.ok ? parsed.profile : null,
    isLoading: !data && !query.isError,
    isError: query.isError && !data,
    isInvalid: parsed !== null && !parsed.ok,
    error: query.error,
    refetch: () => {
      void query.refetch()
    }
  }
}
