import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook, waitFor } from '@testing-library/react-native'
import { useStudentDashboard } from './useStudentDashboard'
import { STUDENT_DASHBOARD_KEY, studentDashboardKey } from './queryKeys'
import { studentService } from '@/services/api/studentService'
import { authMock, resetAuth, setAuth, signInAsStudent } from '../../../tests/helpers/authMock'
import { makeDashboard } from '../../../tests/helpers/fixtures'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)
jest.mock('@/services/api/studentService', () => ({
  ...jest.requireActual('@/services/api/studentService'),
  studentService: { getDashboard: jest.fn() }
}))

const getDashboard = studentService.getDashboard as jest.Mock

function wrapperFor(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>
  }
}
const newClient = () => new QueryClient({ defaultOptions: { queries: { retry: false } } })

beforeEach(() => {
  resetAuth()
  getDashboard.mockReset()
})

describe('useStudentDashboard', () => {
  it('requests the dashboard with the signed-in student’s id', async () => {
    signInAsStudent(42)
    getDashboard.mockResolvedValue(makeDashboard({ studentId: 42 }))
    const { result } = await renderHook(() => useStudentDashboard(), { wrapper: wrapperFor(newClient()) })
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    expect(getDashboard).toHaveBeenCalledWith(expect.objectContaining({ studentId: 42 }))
  })

  it('does not fetch while nobody is signed in or the account is not ACTIVE', async () => {
    const client = newClient()
    const { rerender } = await renderHook(() => useStudentDashboard(), { wrapper: wrapperFor(client) })
    setAuth({ account: { status: 'pending', student: { studentId: 7 } as never } })
    await rerender({})
    expect(getDashboard).not.toHaveBeenCalled()
    // A disabled query may exist, but it holds no data and never ran.
    expect(client.getQueryCache().getAll().every((q) => q.state.data === undefined && q.state.fetchStatus === 'idle')).toBe(true)
  })

  it('uses the one-hour / two-hour cache policy and pauses polling in the background', async () => {
    signInAsStudent()
    getDashboard.mockResolvedValue(makeDashboard())
    const client = newClient()
    const { result } = await renderHook(() => useStudentDashboard(), { wrapper: wrapperFor(client) })
    // Let the fetch settle so nothing is still in flight when the test ends.
    await waitFor(() => expect(result.current.isSuccess).toBe(true))
    const query = client.getQueryCache().getAll()[0]!
    const observed = query.observers[0]!.options
    expect(query.options.gcTime).toBe(2 * 60 * 60 * 1000)
    expect(observed.staleTime).toBe(60 * 60 * 1000)
    expect(observed.refetchInterval).toBe(60 * 60 * 1000)
    expect(observed.refetchIntervalInBackground).toBe(false)
  })

  it('keeps a separate cache entry per student', async () => {
    const client = newClient()
    signInAsStudent(1)
    getDashboard.mockResolvedValue(makeDashboard({ studentId: 1 }))
    const first = await renderHook(() => useStudentDashboard(), { wrapper: wrapperFor(client) })
    await waitFor(() => expect(first.result.current.isSuccess).toBe(true))
    await first.unmount()

    authMock.current = { ...authMock.current }
    signInAsStudent(2)
    getDashboard.mockResolvedValue(makeDashboard({ studentId: 2 }))
    const second = await renderHook(() => useStudentDashboard(), { wrapper: wrapperFor(client) })
    // Student 2 never sees student 1's data, even for a moment.
    expect(second.result.current.data).toBeUndefined()
    await waitFor(() => expect(second.result.current.data?.studentId).toBe(2))
    expect(client.getQueryData(studentDashboardKey(1))).toMatchObject({ studentId: 1 })
  })
})

describe('studentDashboardKey', () => {
  it('is scoped per student id', () => {
    expect(studentDashboardKey(1)).toEqual([STUDENT_DASHBOARD_KEY, '1'])
    expect(studentDashboardKey(1)).not.toEqual(studentDashboardKey(2))
    expect(studentDashboardKey('7')).toEqual(studentDashboardKey(7))
  })

  it('has an explicit placeholder when no student is known', () => {
    expect(studentDashboardKey()).toEqual([STUDENT_DASHBOARD_KEY, 'unknown'])
  })
})
