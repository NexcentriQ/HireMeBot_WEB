import { Alert } from 'react-native'
import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { ProfileScreen } from './ProfileScreen'
import { THEME_PREFERENCE_KEY } from '@/providers/ThemeProvider'
import { studentService } from '@/services/api/studentService'
import { secureGet } from '@/services/storage/secureStorage'
import { mockRouter } from '../../../tests/setup'
import { authMock, resetAuth, signInAsStudent } from '../../../tests/helpers/authMock'
import { makeDashboard } from '../../../tests/helpers/fixtures'
import { renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)
jest.mock('@/services/api/studentService', () => ({
  ...jest.requireActual('@/services/api/studentService'),
  studentService: { getDashboard: jest.fn() }
}))

const getDashboard = studentService.getDashboard as jest.Mock

beforeEach(() => {
  resetAuth()
  signInAsStudent()
  getDashboard.mockReset()
})

describe('ProfileScreen', () => {
  it('shows the profile from the backend, not from the Cognito token', async () => {
    getDashboard.mockResolvedValue(
      makeDashboard({ student: { firstName: 'Grace', lastName: 'Hopper', email: 'grace@navy.example', phoneE164: '+14155552671', phoneVerified: false } })
    )
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByText('Grace Hopper')).toBeTruthy()
    expect(screen.getByText('grace@navy.example')).toBeTruthy()
    expect(screen.getByText('+14155552671')).toBeTruthy()
    // The signed-in Cognito identity is Ada; none of it leaks onto the screen.
    expect(screen.queryByText(/ada@example.com/)).toBeNull()
  })

  it('reflects the backend phoneVerified flag and never marks a phone verified itself', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByLabelText('Phone not verified')).toBeTruthy()
    expect(screen.queryByLabelText('Phone verified')).toBeNull()
  })

  it('shows "Verified" only when the backend says so', async () => {
    getDashboard.mockResolvedValue(
      makeDashboard({ student: { firstName: 'Ada', lastName: 'Lovelace', email: 'a@b.co', phoneE164: '+14155552671', phoneVerified: true } })
    )
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByLabelText('Phone verified')).toBeTruthy()
  })

  it('shows "Not available" and no badge when there is no phone on file', async () => {
    getDashboard.mockResolvedValue(
      makeDashboard({ student: { firstName: 'Ada', lastName: 'Lovelace', email: 'a@b.co', phoneE164: null, phoneVerified: false } })
    )
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByText('Not available')).toBeTruthy()
    expect(screen.queryByLabelText('Phone not verified')).toBeNull()
  })

  it('reports a malformed student object instead of inventing identity data', async () => {
    getDashboard.mockResolvedValue(makeDashboard({ student: { firstName: 'Ada' } as never }))
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByTestId('profile-invalid')).toBeTruthy()
    expect(screen.queryByText('Ada')).toBeNull()
  })

  it('shows an error with Retry when the profile cannot be loaded', async () => {
    getDashboard.mockRejectedValueOnce(new Error('Boom')).mockResolvedValueOnce(makeDashboard())
    await renderScreen(<ProfileScreen />)
    expect(await screen.findByTestId('profile-error')).toHaveTextContent(/Boom/)
    await fireEvent.press(screen.getByText('Retry'))
    expect(await screen.findByText('Ada Lovelace')).toBeTruthy()
  })

  it('profile editing is "coming soon"', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<ProfileScreen />)
    await fireEvent.press(await screen.findByTestId('edit-profile'))
    expect(await screen.findByText('Profile Editing Coming Soon')).toBeTruthy()
  })

  it('cycles the theme (system → light → dark) and remembers it in secure storage', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<ProfileScreen />)
    await screen.findByText('Ada Lovelace')
    expect(screen.getByLabelText('Theme: System')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('setting-theme'))
    expect(await screen.findByLabelText('Theme: Light')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('setting-theme'))
    expect(await screen.findByLabelText('Theme: Dark')).toBeTruthy()
    await waitFor(async () => expect(await secureGet(THEME_PREFERENCE_KEY)).toBe('dark'))
  })

  it('goes to notifications', async () => {
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<ProfileScreen />)
    await fireEvent.press(await screen.findByTestId('setting-notifications'))
    expect(mockRouter.push).toHaveBeenCalledWith('/notifications')
  })

  it('signs out only after confirmation', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined)
    getDashboard.mockResolvedValue(makeDashboard())
    await renderScreen(<ProfileScreen />)
    await fireEvent.press(await screen.findByTestId('setting-sign-out'))
    expect(authMock.current.logout).not.toHaveBeenCalled()

    const buttons = alert.mock.calls[0]![2]!
    buttons.find((b) => b.text === 'Cancel')!.onPress?.()
    expect(authMock.current.logout).not.toHaveBeenCalled()
    buttons.find((b) => b.text === 'Sign Out')!.onPress?.()
    expect(authMock.current.logout).toHaveBeenCalledTimes(1)
    alert.mockRestore()
  })
})
