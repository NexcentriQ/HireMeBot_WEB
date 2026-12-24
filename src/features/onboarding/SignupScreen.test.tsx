import { fireEvent, screen, waitFor } from '@testing-library/react-native'
import { SignupScreen } from './SignupScreen'
import { setRegistrationFeedback } from './registrationFeedback'
import { readOnboardingDraft, resetOnboardingDraftForTests } from '@/services/storage/onboardingDraft'
import { mockRouter } from '../../../tests/setup'
import { authMock, resetAuth, setAuth, TEST_USER } from '../../../tests/helpers/authMock'
import { renderScreen } from '../../../tests/helpers/render'

jest.mock('@/providers/AuthProvider', () => require('@/../tests/helpers/authMock').moduleMock)

function signInUnregistered() {
  setAuth({ user: TEST_USER, isAuthenticated: true, account: { status: 'unregistered' } })
}

async function fillValidForm() {
  await fireEvent.changeText(screen.getByTestId('signup-first-name'), 'Ada')
  await fireEvent.changeText(screen.getByTestId('signup-last-name'), 'Lovelace')
  await fireEvent.changeText(screen.getByTestId('signup-phone'), '(415) 555-2671')
  await fireEvent.press(screen.getByTestId('signup-terms'))
}

beforeEach(() => {
  resetAuth()
  resetOnboardingDraftForTests()
  signInUnregistered()
})

describe('SignupScreen', () => {
  it('keeps Continue disabled until the form is valid, including the terms', async () => {
    await renderScreen(<SignupScreen />)
    expect(screen.getByTestId('signup-continue')).toBeDisabled()
    await fireEvent.changeText(screen.getByTestId('signup-first-name'), 'Ada')
    await fireEvent.changeText(screen.getByTestId('signup-last-name'), 'Lovelace')
    await fireEvent.changeText(screen.getByTestId('signup-phone'), '(415) 555-2671')
    expect(screen.getByTestId('signup-continue')).toBeDisabled()
    await fireEvent.press(screen.getByTestId('signup-terms'))
    await waitFor(() => expect(screen.getByTestId('signup-continue')).toBeEnabled())
  })

  it('shows a field error for a bad name', async () => {
    await renderScreen(<SignupScreen />)
    await fireEvent.changeText(screen.getByTestId('signup-first-name'), '1234')
    expect(await screen.findByText(/starting with a letter/)).toBeTruthy()
  })

  it('shows a field error for an invalid US phone number', async () => {
    await renderScreen(<SignupScreen />)
    await fireEvent.changeText(screen.getByTestId('signup-first-name'), 'Ada')
    await fireEvent.changeText(screen.getByTestId('signup-last-name'), 'Lovelace')
    await fireEvent.changeText(screen.getByTestId('signup-phone'), '123')
    await fireEvent(screen.getByTestId('signup-phone'), 'blur')
    expect(await screen.findByText('Enter a valid phone number')).toBeTruthy()
    expect(screen.getByTestId('signup-continue')).toBeDisabled()
  })

  it('saves an owner-bound draft and moves on without sending anything to the backend', async () => {
    await renderScreen(<SignupScreen />)
    await fillValidForm()
    await waitFor(() => expect(screen.getByTestId('signup-continue')).toBeEnabled())
    await fireEvent.press(screen.getByTestId('signup-continue'))
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith('/verify-phone'))

    const draft = readOnboardingDraft(TEST_USER.userId)
    expect(draft).toMatchObject({ firstName: 'Ada', lastName: 'Lovelace', phoneE164: '+14155552671', acceptedTerms: true })
    expect(readOnboardingDraft('someone-else')).toBeNull()
    expect(authMock.current.registerStudent).not.toHaveBeenCalled()
  })

  it('shows who is signing up and offers a different Google account', async () => {
    await renderScreen(<SignupScreen />)
    expect(screen.getByText('ada@example.com')).toBeTruthy()
    await fireEvent.press(screen.getByText('Use a different Google account'))
    expect(authMock.current.logout).toHaveBeenCalled()
  })

  it('puts the backend\'s validation messages on the matching fields', async () => {
    setRegistrationFeedback({
      message: 'Validation failed',
      fieldErrors: [{ field: 'phoneNumber', message: 'Phone number is not accepted' }]
    })
    await renderScreen(<SignupScreen />)
    expect(await screen.findByText('Phone number is not accepted')).toBeTruthy()
    expect(screen.queryByTestId('signup-form-error')).toBeNull()
  })

  it('shows a message with no matching field above the button', async () => {
    setRegistrationFeedback({ message: 'This name is already registered.', fieldErrors: [] })
    await renderScreen(<SignupScreen />)
    expect(screen.getByTestId('signup-form-error')).toHaveTextContent(/already registered/)
  })

  it('is only for a Google identity the backend does not know yet', async () => {
    setAuth({ account: { status: 'pending', student: {} as never } })
    await renderScreen(<SignupScreen />)
    expect(screen.getByTestId('redirect')).toHaveTextContent('/account-status')
    expect(screen.queryByTestId('signup-first-name')).toBeNull()
  })

  it('restores what the student already typed', async () => {
    const { saveOnboardingDraft } = jest.requireActual('@/services/storage/onboardingDraft') as typeof import('@/services/storage/onboardingDraft')
    saveOnboardingDraft({ ownerSub: TEST_USER.userId, firstName: 'Grace', lastName: 'Hopper', phoneE164: '+14155552671', acceptedTerms: true })
    await renderScreen(<SignupScreen />)
    expect(screen.getByTestId('signup-first-name').props.value).toBe('Grace')
    expect(screen.getByTestId('signup-phone').props.value).toBe('(415) 555-2671')
    await waitFor(() => expect(screen.getByTestId('signup-continue')).toBeEnabled())
  })
})
