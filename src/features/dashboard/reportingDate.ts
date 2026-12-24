import { useEffect } from 'react'
import { AppState } from 'react-native'
import { useQueryClient } from '@tanstack/react-query'
import { STUDENT_DASHBOARD_KEY } from './queryKeys'

/**
 * IANA-zone date arithmetic for reporting-date rollover handling. We never
 * trust the device clock's zone: the dashboard belongs to the server's
 * reporting zone, which comes back on each response as `statistics.timezone`.
 */

function zonedParts(timeZone: string, at: Date, hour12 = false) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour12,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  }).formatToParts(at)
  return parts.reduce<Record<string, string>>((acc, p) => {
    if (p.type !== 'literal') acc[p.type] = p.value
    return acc
  }, {})
}

/**
 * Returns the YYYY-MM-DD string that `now` falls under in `timeZone`.
 * Built from `formatToParts`, so it does not depend on any locale's date layout
 * (the JS engine on a phone may not ship every locale).
 */
export function currentDateInZone(timeZone: string, now: Date = new Date()): string {
  const p = zonedParts(timeZone, now)
  return `${p.year}-${p.month}-${p.day}`
}

/**
 * Milliseconds between `now` and the next midnight **in `timeZone`**. Uses the
 * zone offset at the instant in question, which handles DST transitions.
 */
export function msUntilNextMidnightInZone(timeZone: string, now: Date = new Date()): number {
  const today = currentDateInZone(timeZone, now)
  const [y, m, d] = today.split('-').map(Number) as [number, number, number]
  // "Tomorrow 00:00" as a UTC wall-clock, shifted by the zone's current offset.
  const tomorrowUtcMidnight = Date.UTC(y, m - 1, d + 1, 0, 0, 0, 0)
  const target = tomorrowUtcMidnight + zoneOffsetMinutes(timeZone, now) * 60_000
  // Guard against negative deltas across the boundary; clamp to >= 1s.
  return Math.max(1000, target - now.getTime())
}

function zoneOffsetMinutes(timeZone: string, at: Date): number {
  const p = zonedParts(timeZone, at)
  const asUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour === '24' ? '0' : p.hour),
    Number(p.minute),
    Number(p.second)
  )
  // Positive when the zone is behind UTC (e.g., America/Chicago → +300).
  return (at.getTime() - asUtc) / 60_000
}

/**
 * Side-effect hook: invalidate the student-dashboard query at the next
 * midnight in `timeZone`, AND when the app returns to the foreground after the
 * reporting day rolled over (timers do not run while the app is suspended).
 *
 * Pass the current cached response's timezone and date. It no-ops when they are
 * unavailable, so it is safe to call during the very first load.
 */
export function useReportingDateInvalidation(args: { timeZone?: string; cachedDate?: string }): void {
  const { timeZone, cachedDate } = args
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!timeZone) return

    function invalidate() {
      // Prefix match: invalidates every ['student-dashboard', <studentId>] entry.
      void queryClient.invalidateQueries({ queryKey: [STUDENT_DASHBOARD_KEY] })
    }

    const timer = setTimeout(invalidate, msUntilNextMidnightInZone(timeZone))

    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active' || !cachedDate) return
      if (currentDateInZone(timeZone) !== cachedDate) invalidate()
    })

    return () => {
      clearTimeout(timer)
      subscription.remove()
    }
  }, [queryClient, timeZone, cachedDate])
}
