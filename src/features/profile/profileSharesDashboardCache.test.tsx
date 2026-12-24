import { screen } from '@testing-library/react-native'
import { HomeScreen } from '@/features/dashboard/HomeScreen'
import { ApplicationsScreen } from '@/features/applications/ApplicationsScreen'
import { studentDashboardKey } from '@/features/dashboard/queryKeys'
import { ProfileScreen } from './ProfileScreen'
import { studentService } from '@/services/api/studentService'
import { resetAuth, signInAsStudent } from '../../../tests/helpers/authMock'
import { makeDashboard } from '../../../tests/helpers/fixtures'
import { createTestQueryClient, renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)
jest.mock('@/services/api/studentService', () => ({
  ...jest.requireActual('@/services/api/studentService'),
  studentService: { getDashboard: jest.fn() }
}))

const getDashboard = studentService.getDashboard as jest.Mock

beforeEach(() => {
  resetAuth()
  signInAsStudent(7)
  getDashboard.mockReset()
})

describe('Home, Applications and Profile share one dashboard cache entry', () => {
  it('visiting all three screens makes exactly ONE dashboard request', async () => {
    getDashboard.mockResolvedValue(makeDashboard({ student: { firstName: 'Sarah', lastName: 'Johnson', email: 'sarah@example.com', phoneE164: null, phoneVerified: false } }))
    const client = createTestQueryClient()

    const home = await renderScreen(<HomeScreen />, client)
    expect(await screen.findByText(/Sarah/)).toBeTruthy()
    expect(getDashboard).toHaveBeenCalledTimes(1)
    await home.unmount()

    const profile = await renderScreen(<ProfileScreen />, client)
    expect(await screen.findByText('Sarah Johnson')).toBeTruthy()
    expect(screen.getByText('sarah@example.com')).toBeTruthy()
    await profile.unmount()

    const applications = await renderScreen(<ApplicationsScreen />, client)
    expect(await screen.findByText('Amazon')).toBeTruthy()
    await applications.unmount()

    await renderScreen(<HomeScreen />, client)
    expect(await screen.findByText(/Sarah/)).toBeTruthy()
    expect(getDashboard).toHaveBeenCalledTimes(1)
  })

  it('opening Profile first fetches once, from the dashboard endpoint only', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByText('Ada Lovelace')).toBeTruthy()
    expect(getDashboard).toHaveBeenCalledTimes(1)
  })

  it('a cold start (empty in-memory cache) fetches the profile again', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    const first = await renderScreen(<ProfileScreen />)
    expect(await screen.findByText('Ada Lovelace')).toBeTruthy()
    await first.unmount()

    // A new process starts with a new, empty cache: nothing private is persisted to disk.
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByText('Ada Lovelace')).toBeTruthy()
    expect(getDashboard).toHaveBeenCalledTimes(2)
  })

  it('never exposes a previous student’s profile while the new student loads', async () => {
    // Student 1000000001 is still cached under their own key.
    const client = createTestQueryClient()
    client.setQueryData(
      studentDashboardKey(1000000001),
      makeDashboard({ studentId: 1000000001, student: { firstName: 'Alice', lastName: 'Anderson', email: 'alice@example.com', phoneE164: null, phoneVerified: false } })
    )

    // The signed-in student is 7; their response is still in flight.
    let resolveSeven: (v: unknown) => void = () => undefined
    getDashboard.mockReturnValue(new Promise((r) => (resolveSeven = r)))

    await renderScreen(<ProfileScreen />, client)
    expect(screen.getByTestId('profile-skeleton')).toBeTruthy()
    expect(screen.queryByText(/Alice/)).toBeNull()
    expect(screen.queryByText('alice@example.com')).toBeNull()

    resolveSeven(makeDashboard({ student: { firstName: 'Bob', lastName: 'Brown', email: 'bob@example.com', phoneE164: null, phoneVerified: false } }))
    expect(await screen.findByText('Bob Brown')).toBeTruthy()
    expect(screen.queryByText(/Alice/)).toBeNull()
  })
})
