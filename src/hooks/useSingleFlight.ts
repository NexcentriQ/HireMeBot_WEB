import { useMemo, useRef } from 'react'

/**
 * Guards an action against a second start while one is running.
 *
 * State (`busy`) is not enough: two taps in the same frame both run against the
 * same render, so both still see `busy === false`. The gate is a ref, so the
 * second `tryAcquire()` sees the first one immediately.
 *
 *   if (!gate.tryAcquire()) return
 *   try { await work() } catch { gate.release() }   // release on failure; keep held while leaving the screen
 */
export function useSingleFlight() {
  const held = useRef(false)
  return useMemo(
    () => ({
      tryAcquire(): boolean {
        if (held.current) return false
        held.current = true
        return true
      },
      release(): void {
        held.current = false
      }
    }),
    []
  )
}
