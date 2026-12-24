import { renderHook } from '@testing-library/react-native'
import { useSingleFlight } from './useSingleFlight'

describe('useSingleFlight', () => {
  it('lets only the first of two same-frame callers through', async () => {
    const { result } = await renderHook(() => useSingleFlight())
    expect(result.current.tryAcquire()).toBe(true)
    expect(result.current.tryAcquire()).toBe(false)
  })

  it('allows a new start after release', async () => {
    const { result } = await renderHook(() => useSingleFlight())
    result.current.tryAcquire()
    result.current.release()
    expect(result.current.tryAcquire()).toBe(true)
  })

  it('returns the same gate on every render', async () => {
    const { result, rerender } = await renderHook(() => useSingleFlight())
    const first = result.current
    await rerender({})
    expect(result.current).toBe(first)
  })
})
