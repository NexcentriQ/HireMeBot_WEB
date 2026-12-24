import { act, renderHook } from '@testing-library/react-native'
import { useResendCountdown } from './useResendCountdown'

describe('useResendCountdown', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  it('counts down to zero and stops', async () => {
    const { result } = await renderHook(() => useResendCountdown(3))
    expect(result.current.remaining).toBe(3)
    await act(async () => {
      jest.advanceTimersByTime(1000)
    })
    expect(result.current.remaining).toBe(2)
    await act(async () => {
      jest.advanceTimersByTime(3000)
    })
    expect(result.current.remaining).toBe(0)
  })

  it('restarts when start() is called', async () => {
    const { result } = await renderHook(() => useResendCountdown(2))
    await act(async () => {
      jest.advanceTimersByTime(5000)
    })
    expect(result.current.remaining).toBe(0)
    await act(async () => {
      result.current.start(5)
    })
    expect(result.current.remaining).toBe(5)
  })
})
