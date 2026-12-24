import { useCallback, useEffect, useRef, useState } from 'react'

/**
 * "Resend (Ns)" countdown for a future SMS-code step. Not used by any screen
 * today (phone verification is unavailable) but kept, with its tests, so the
 * OTP step can be added without re-deriving the timing rules.
 */
export function useResendCountdown(initial = 60) {
  const [remaining, setRemaining] = useState(initial)
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const clear = useCallback(() => {
    if (intervalRef.current !== null) {
      clearInterval(intervalRef.current)
      intervalRef.current = null
    }
  }, [])

  const tick = useCallback(() => {
    clear()
    intervalRef.current = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          clear()
          return 0
        }
        return prev - 1
      })
    }, 1000)
  }, [clear])

  const start = useCallback(
    (seconds: number = initial) => {
      setRemaining(seconds)
      tick()
    },
    [initial, tick]
  )

  // The first countdown begins on mount (`remaining` already starts at `initial`).
  useEffect(() => {
    tick()
    return clear
  }, [tick, clear])

  return { remaining, start, clear }
}
