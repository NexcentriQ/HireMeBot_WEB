import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { VerifyPhoneScreen } from './VerifyPhoneScreen'
import { takeRegistrationFeedback } from './registrationFeedback'
import { AccountApiError } from '@/services/auth/studentAccountApi'
import { readOnboardingDraft, resetOnboardingDraftForTests, saveOnboardingDraft } from '@/services/storage/onboardingDraft'
import { mockRouter } from '../../../tests/setup'
import { activeAccount, authMock, resetAuth, setAuth, TEST_USER } from '../../../tests/helpers/authMock'
import { renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)

beforeEach(() => {
  resetAuth()
  resetOnboardingDraftForTests()
  setAuth({ user: TEST_USER, isAuthenticated: true, account: { status: 'unregistered' } })
  saveOnboardingDraft({ ownerSub: TEST_USER.userId, firstName: 'Ada', lastName: 'Lovelace', phoneE164: '+14155552671', acceptedTerms: true })
})

describe('VerifyPhoneScreen', () => {
  it('explains that SMS verification is unavailable and offers no code entry', async () => {
    await renderScreen(<VerifyPhoneScreen />)
    expect(screen.getByText(/SMS verification isn’t available yet/)).toBeTruthy()
    expect(screen.getByText(/has not been\s+verified/)).toBeTruthy()
    // No fake OTP: no code field, no Verify / Resend controls.
    expect(screen.queryByLabelText(/code/i)).toBeNull()
    expect(screen.queryByText('Verify')).toBeNull()
    expect(screen.queryByText(/Resend/)).toBeNull()
    // The phone number is masked.
    expect(screen.queryByText(/4155552671/)).toBeNull()
  })

  it('registers with the stored details, accepted terms, and no verification data', async () => {
    authMock.current.registerStudent.mockResolvedValue(activeAccount())
    await renderScreen(<VerifyPhoneScreen />)
    await fireEvent.press(screen.getByTestId('continue-unverified'))
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/home'))

    expect(authMock.current.registerStudent).toHaveBeenCalledTimes(1)
    expect(authMock.current.registerStudent).toHaveBeenCalledWith({
      firstName: 'Ada',
      lastName: 'Lovelace',
      phoneNumber: '+14155552671',
      acceptedTerms: true
    })
    // The step is recorded as deferred, never as verified.
    expect(readOnboardingDraft(TEST_USER.userId)?.phoneStep).toBe('deferred')
  })

  it('sends a pending account to the account-status screen', async () => {
    authMock.current.registerStudent.mockResolvedValue({ status: 'pending', student: {} })
    await renderScreen(<VerifyPhoneScreen />)
    await fireEvent.press(screen.getByTestId('continue-unverified'))
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/account-status'))
  })

  it('returns to the form with the backend messages when the details are rejected', async () => {
    authMock.current.registerStudent.mockRejectedValue(
      new AccountApiError({
        status: 400,
        code: 'VALIDATION_FAILED',
        message: 'Invalid details',
        fieldErrors: [{ field: 'firstName', message: 'First name is invalid' }]
      })
    )
    await renderScreen(<VerifyPhoneScreen />)
    await fireEvent.press(screen.getByTestId('continue-unverified'))
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/signup'))
    expect(takeRegistrationFeedback()).toEqual({
      message: 'Invalid details',
      fieldErrors: [{ field: 'firstName', message: 'First name is invalid' }]
    })
    // Never auto-retried.
    expect(authMock.current.registerStudent).toHaveBeenCalledTimes(1)
  })

  it('offers "Try again" after a failure and never retries on its own', async () => {
    authMock.current.registerStudent
      .mockRejectedValueOnce(new AccountApiError({ status: 503, code: 'SERVICE_UNAVAILABLE', requestId: 'req-9' }))
      .mockResolvedValueOnce(activeAccount())
    await renderScreen(<VerifyPhoneScreen />)
    await fireEvent.press(screen.getByTestId('continue-unverified'))
    expect(await screen.findByTestId('register-failure')).toHaveTextContent(/req-9/)
    expect(authMock.current.registerStudent).toHaveBeenCalledTimes(1)

    await fireEvent.press(screen.getByTestId('create-account'))
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith('/home'))
    expect(authMock.current.registerStudent).toHaveBeenCalledTimes(2)
  })

  it('goes back to signup when there is no draft for this identity', async () => {
    resetOnboardingDraftForTests()
    await renderScreen(<VerifyPhoneScreen />)
    expect(screen.getByTestId('redirect')).toHaveTextContent('/signup')
  })

  it('lets the student change the phone number', async () => {
    await renderScreen(<VerifyPhoneScreen />)
    await fireEvent.press(screen.getByText('Change Phone Number'))
    expect(mockRouter.replace).toHaveBeenCalledWith('/signup')
  })
})
