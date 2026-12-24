import { RouteGuard, useGuardInput } from '@/features/auth/RouteGuard'
import { guardRoot } from '@/features/auth/guards'

/** `/`: send everyone to the right starting point. */
export default function Index() {
  return <RouteGuard decision={guardRoot(useGuardInput())}>{null}</RouteGuard>
}
