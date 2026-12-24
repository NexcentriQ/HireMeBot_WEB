import { useEffect } from 'react'
import { Stack, usePathname } from 'expo-router'
import { RouteGuard, useGuardInput } from '@/features/auth/RouteGuard'
import { guardStudent } from '@/features/auth/guards'
import { hasStudentEntered, markStudentEntered } from '@/features/auth/studentEntry'
import { useStudentDashboard } from '@/features/dashboard/useStudentDashboard'
import { useReportingDateInvalidation } from '@/features/dashboard/reportingDate'
import { cleanupDocumentCache } from '@/services/documents/nativeDocumentDeps'

/**
 * Everything the signed-in student sees. Only registered, ACTIVE students get past
 * `guardStudent`; the backend enforces the same rule on every API call.
 */
export default function StudentLayout() {
  const input = useGuardInput()
  const pathname = usePathname()

  // Remember where a signed-out visitor was heading (a deep link). After they have been
  // inside the app (explicit sign-out / expired session) the return path is dropped.
  const decision = guardStudent(input, { rememberPath: hasStudentEntered() ? undefined : pathname })

  useEffect(() => {
    if (decision.type === 'allow') markStudentEntered()
  })

  return (
    <RouteGuard decision={decision}>
      <StudentSession />
      <Stack screenOptions={{ headerBackButtonDisplayMode: 'minimal' }}>
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="application/[applicationId]" options={{ title: 'Application' }} />
        <Stack.Screen name="notifications" options={{ title: 'Notifications' }} />
      </Stack>
    </RouteGuard>
  )
}

/**
 * Session-wide work for signed-in students: reporting-date rollover (midnight and
 * foreground-after-rollover refetch) and clearing downloaded documents.
 */
function StudentSession() {
  const { data } = useStudentDashboard()
  useReportingDateInvalidation({ timeZone: data?.statistics.timezone, cachedDate: data?.date })

  useEffect(() => {
    void cleanupDocumentCache()
    return () => void cleanupDocumentCache()
  }, [])
  return null
}
