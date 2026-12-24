import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { AccountStatusScreen } from './AccountStatusScreen'
import { mockRouter } from '../../../tests/setup'
import { activeAccount, authMock, resetAuth, setAuth, TEST_USER } from '../../../tests/helpers/authMock'
import { renderScreen } from '../../../tests/helpers/render'
import type { AccountState } from './account'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)

beforeEach(() => resetAuth())

function signedInWith(account: AccountState) {
  setAuth({ user: TEST_USER, isAuthenticated: true, account })
}

describe('AccountStatusScreen', () => {
  it('pending: explains and offers to check again', async () => {
    signedInWith({ status: 'pending', student: {} as never })
    authMock.current.refresh.mockResolvedValue({ user: TEST_USER, account: activeAccount() })
    await renderScreen(<AccountStatusScreen />)
    expect(screen.getByText('Account pending')).toBeTruthy()
    await fireEvent.press(screen.getByTestId('check-again'))
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/home'))
  })

  it('restricted: shows the backend message, hint and reference; never offers signup or retry', async () => {
    signedInWith({ status: 'restricted', code: 'ACCOUNT_TYPE_MISMATCH', message: 'Not a student.', requestId: 'req-1' })
    await renderScreen(<AccountStatusScreen />)
    expect(screen.getByText('Not a student account')).toBeTruthy()
    expect(screen.getByTestId('account-status-message')).toHaveTextContent(/Not a student\..*different Google account/)
    expect(screen.getByText('Reference: req-1')).toBeTruthy()
    expect(screen.queryByTestId('check-again')).toBeNull()
    await fireEvent.press(screen.getByText('Use a different Google account'))
    expect(authMock.current.logout).toHaveBeenCalled()
  })

  it('suspended accounts just offer sign out', async () => {
    signedInWith({ status: 'restricted', code: 'ACCOUNT_SUSPENDED', message: 'Suspended.', requestId: null })
    await renderScreen(<AccountStatusScreen />)
    expect(screen.getByText('Account suspended')).toBeTruthy()
    expect(screen.getByText('Sign out')).toBeTruthy()
  })

  it('error: "Try again" re-runs the lookup', async () => {
    signedInWith({ status: 'error', message: 'We could not reach the server.', requestId: null })
    authMock.current.refresh.mockResolvedValue({ user: TEST_USER, account: { status: 'error', message: 'x', requestId: null } })
    await renderScreen(<AccountStatusScreen />)
    expect(screen.getByText('We couldn’t load your account')).toBeTruthy()
    await fireEvent.press(screen.getByText('Try again'))
    await waitFor(() => expect(authMock.current.refresh).toHaveBeenCalledTimes(1))
  })

  it('works offline on a cold start, when there is no signed-in user yet', async () => {
    setAuth({ account: { status: 'error', message: 'You appear to be offline.', requestId: null } })
    await renderScreen(<AccountStatusScreen />)
    expect(screen.getByText('We couldn’t load your account')).toBeTruthy()
    expect(screen.getByTestId('check-again')).toBeTruthy()
  })

  it('sends active students to the dashboard', async () => {
    signedInWith(activeAccount())
    await renderScreen(<AccountStatusScreen />)
    expect(screen.getByTestId('redirect')).toHaveTextContent('/home')
  })
})
