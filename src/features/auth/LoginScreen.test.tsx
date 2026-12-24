import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { LoginScreen } from './LoginScreen'
import { AuthServiceError } from './types'
import { mockRoute, mockRouter } from '../../../tests/setup'
import { activeAccount, authMock, resetAuth, setAuth, signInAsStudent } from '../../../tests/helpers/authMock'
import { renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)

beforeEach(() => resetAuth())

describe('LoginScreen', () => {
  it('offers Continue with Google and shows no other sign-in method', async () => {
    await renderScreen(<LoginScreen />)
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeTruthy()
    expect(screen.queryByText(/password/i)).toBeNull()
  })

  it('signs in with Google and routes by the backend account state', async () => {
    authMock.current.loginWithGoogle.mockResolvedValue({ user: {}, account: { status: 'unregistered' }, returnTo: null })
    await renderScreen(<LoginScreen />)
    await fireEvent.press(screen.getByTestId('continue-with-google'))
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/signup'))
    expect(authMock.current.loginWithGoogle).toHaveBeenCalledWith({ flow: 'login', returnTo: null })
  })

  it('goes to a validated deep link the student was heading to', async () => {
    mockRoute.params = { from: '/application/12' }
    authMock.current.loginWithGoogle.mockResolvedValue({ user: {}, account: activeAccount(), returnTo: '/application/12' })
    await renderScreen(<LoginScreen />)
    await fireEvent.press(screen.getByTestId('continue-with-google'))
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/application/12'))
    expect(authMock.current.loginWithGoogle).toHaveBeenCalledWith({ flow: 'login', returnTo: '/application/12' })
  })

  it.each(['https://evil.example/phish', '//evil.example', '/signup', '/application/abc', 'javascript:alert(1)'])(
    'ignores an unsafe return path %s',
    async (from) => {
      mockRoute.params = { from }
      authMock.current.loginWithGoogle.mockResolvedValue({ user: {}, account: activeAccount(), returnTo: null })
      await renderScreen(<LoginScreen />)
      await fireEvent.press(screen.getByTestId('continue-with-google'))
      await waitFor(() => expect(authMock.current.loginWithGoogle).toHaveBeenCalled())
      expect(authMock.current.loginWithGoogle).toHaveBeenCalledWith({ flow: 'login', returnTo: null })
    }
  )

  it('shows the cancellation message and stays on the screen', async () => {
    authMock.current.loginWithGoogle.mockRejectedValue(new AuthServiceError('GOOGLE_CANCELLED', 'Google sign-in was cancelled.'))
    await renderScreen(<LoginScreen />)
    await fireEvent.press(screen.getByTestId('continue-with-google'))
    expect(await screen.findByTestId('login-error')).toHaveTextContent(/Google sign-in was cancelled/)
    expect(mockRouter.replace).not.toHaveBeenCalled()
    // The button is usable again.
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeEnabled()
  })

  it('"Sign Up" starts the same Google flow', async () => {
    authMock.current.loginWithGoogle.mockResolvedValue({ user: {}, account: { status: 'unregistered' }, returnTo: null })
    await renderScreen(<LoginScreen />)
    await fireEvent.press(screen.getByText('Sign Up'))
    await waitFor(() => expect(authMock.current.loginWithGoogle).toHaveBeenCalledWith({ flow: 'signup', returnTo: null }))
  })

  it('ignores a second press while a sign-in is running', async () => {
    let resolve: (v: unknown) => void = () => undefined
    authMock.current.loginWithGoogle.mockReturnValue(new Promise((r) => (resolve = r)))
    await renderScreen(<LoginScreen />)
    await fireEvent.press(screen.getByTestId('continue-with-google'))
    await fireEvent.press(screen.getByTestId('continue-with-google'))
    await fireEvent.press(screen.getByText('Sign Up'))
    expect(authMock.current.loginWithGoogle).toHaveBeenCalledTimes(1)
    resolve({ user: {}, account: { status: 'unregistered' }, returnTo: null })
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalled())
  })

  it('explains why the student was signed out', async () => {
    setAuth({ notice: 'Your session has ended. Please continue with Google again.' })
    await renderScreen(<LoginScreen />)
    expect(screen.getByTestId('session-notice')).toHaveTextContent(/Your session has ended/)
    await fireEvent.press(screen.getByRole('button', { name: 'Dismiss' }))
    expect(authMock.current.dismissNotice).toHaveBeenCalled()
  })

  it('redirects a student who is already signed in', async () => {
    signInAsStudent()
    await renderScreen(<LoginScreen />)
    expect(screen.getByTestId('redirect')).toHaveTextContent('/home')
    expect(screen.queryByTestId('continue-with-google')).toBeNull()
  })

  it('waits while the stored session is being restored', async () => {
    setAuth({ isLoading: true })
    await renderScreen(<LoginScreen />)
    expect(screen.getByTestId('splash')).toBeTruthy()
    expect(screen.queryByTestId('continue-with-google')).toBeNull()
  })

  it('sends an offline cold start to the account screen instead of login', async () => {
    setAuth({ account: { status: 'error', message: 'offline', requestId: null } })
    await renderScreen(<LoginScreen />)
    expect(screen.getByTestId('redirect')).toHaveTextContent('/account-status')
  })
})
