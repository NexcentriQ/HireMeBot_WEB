import { useMemo } from 'react'
import { Redirect } from 'expo-router'
import { SplashScreen } from '@/components/common/SplashScreen'
import { useAuth } from '@/providers/AuthProvider'
import type { GuardDecision, GuardInput } from './guards'

/** Snapshot of the auth state in the shape the pure guards expect. */
export function useGuardInput(): GuardInput {
  const { isLoading, isAuthenticated, account, user } = useAuth()
  const userId = user?.userId
  return useMemo(() => ({ isLoading, isAuthenticated, account, userId }), [isLoading, isAuthenticated, account, userId])
}

/** Renders the guarded content, a splash while loading, or a redirect. */
export function RouteGuard({ decision, children }: { decision: GuardDecision; children: React.ReactNode }) {
  if (decision.type === 'wait') return <SplashScreen />
  if (decision.type === 'redirect') {
    const href = decision.params ? { pathname: decision.to, params: decision.params } : decision.to
    return <Redirect href={href as never} />
  }
  return <>{children}</>
}
