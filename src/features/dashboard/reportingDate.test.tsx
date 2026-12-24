import { AppState } from 'react-native'
import { act, render } from '@testing-library/react-native'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  currentDateInZone,
  msUntilNextMidnightInZone,
  useReportingDateInvalidation
} from './reportingDate'
import { studentDashboardKey } from './queryKeys'

describe('reportingDate helpers', () => {
  it('currentDateInZone returns YYYY-MM-DD in the given zone', () => {
    // 2026-10-29T04:30:00Z = 2026-10-28 23:30 America/Chicago (CDT)
    const d = new Date('2026-10-29T04:30:00Z')
    expect(currentDateInZone('America/Chicago', d)).toBe('2026-10-28')
    expect(currentDateInZone('UTC', d)).toBe('2026-10-29')
  })

  it('msUntilNextMidnightInZone returns a positive delta no larger than ~24h', () => {
    const d = new Date('2026-10-29T06:00:00Z') // 01:00 CDT
    const delta = msUntilNextMidnightInZone('America/Chicago', d)
    expect(delta).toBeGreaterThan(0)
    expect(delta).toBeLessThanOrEqual(1000 * 60 * 60 * 25) // ≤ 25h accounts for DST
  })
})

describe('useReportingDateInvalidation', () => {
  beforeEach(() => {
    jest.useFakeTimers()
  })
  afterEach(() => {
    jest.useRealTimers()
  })

  function Harness(args: { timeZone?: string; cachedDate?: string }) {
    useReportingDateInvalidation(args)
    return null
  }

  it('invalidates the student-dashboard query when the midnight timer fires', async () => {
    jest.setSystemTime(new Date('2026-10-29T22:00:00Z')) // 17:00 CDT
    const client = new QueryClient()
    client.setQueryData(studentDashboardKey('abc'), { marker: 'before' })
    const spy = jest.spyOn(client, 'invalidateQueries')

    await render(
      <QueryClientProvider client={client}>
        <Harness timeZone="America/Chicago" cachedDate="2026-10-29" />
      </QueryClientProvider>
    )

    // Advance well past the next midnight in the zone.
    await act(async () => {
      jest.advanceTimersByTime(1000 * 60 * 60 * 24)
    })
    expect(spy).toHaveBeenCalledWith({ queryKey: ['student-dashboard'] })
  })

  it('no-ops when no timeZone is provided (e.g., before the first fetch)', async () => {
    const client = new QueryClient()
    const spy = jest.spyOn(client, 'invalidateQueries')
    await render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>
    )
    await act(async () => {
      jest.advanceTimersByTime(1000 * 60 * 60 * 48)
    })
    expect(spy).not.toHaveBeenCalled()
  })

  describe('app foreground (replaces the browser tab-focus check)', () => {
    let emit: (state: string) => void
    let remove: jest.Mock

    beforeEach(() => {
      remove = jest.fn()
      jest.spyOn(AppState, 'addEventListener').mockImplementation(((_type: string, handler: (s: string) => void) => {
        emit = handler
        return { remove }
      }) as never)
    })

    it('invalidates on resume when the reporting day rolled over while the app was suspended', async () => {
      jest.setSystemTime(new Date('2026-10-29T22:00:00Z')) // 2026-10-29 in Chicago
      const client = new QueryClient()
      const spy = jest.spyOn(client, 'invalidateQueries')
      await render(
        <QueryClientProvider client={client}>
          <Harness timeZone="America/Chicago" cachedDate="2026-10-29" />
        </QueryClientProvider>
      )

      // Suspended past midnight in Chicago (timers did not run), then resumed.
      jest.setSystemTime(new Date('2026-10-30T06:30:00Z')) // 2026-10-30 01:30 CDT
      await act(async () => emit('active'))
      expect(spy).toHaveBeenCalledWith({ queryKey: ['student-dashboard'] })
    })

    it('does nothing on resume while it is still the same reporting day, or when going to background', async () => {
      jest.setSystemTime(new Date('2026-10-29T22:00:00Z'))
      const client = new QueryClient()
      const spy = jest.spyOn(client, 'invalidateQueries')
      await render(
        <QueryClientProvider client={client}>
          <Harness timeZone="America/Chicago" cachedDate="2026-10-29" />
        </QueryClientProvider>
      )
      await act(async () => emit('active'))
      await act(async () => emit('background'))
      expect(spy).not.toHaveBeenCalled()
    })

    it('removes its AppState listener on unmount', async () => {
      const client = new QueryClient()
      const view = await render(
        <QueryClientProvider client={client}>
          <Harness timeZone="America/Chicago" cachedDate="2026-10-29" />
        </QueryClientProvider>
      )
      await view.unmount()
      expect(remove).toHaveBeenCalled()
    })
  })
})
