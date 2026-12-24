import { AuthServiceError, type PhoneVerificationService } from '@/features/auth/types'

/**
 * Phone verification stand-in while no SMS provider exists (AWS End User
 * Messaging SMS is unavailable on the current AWS plan). Every call is
 * rejected, and `available: false` lets the Verify Phone screen explain the
 * step is deferred instead of rendering an OTP form that can never succeed.
 *
 * The same implementation is used in every environment (LOCAL, DEV, PROD):
 * there is no simulated OTP. The backend stores the phone as unverified.
 */
export const unavailablePhoneVerificationService: PhoneVerificationService = {
  available: false,
  async sendCode() {
    throw unavailable()
  },
  async resendCode() {
    throw unavailable()
  },
  async verifyCode() {
    throw unavailable()
  }
}

function unavailable() {
  return new AuthServiceError('PHONE_VERIFICATION_UNAVAILABLE', 'Phone verification isn’t available yet.')
}

/**
 * Returns the phone verification implementation for this build.
 *
 * To add real SMS later, return the real provider here; the screen only
 * depends on the `PhoneVerificationService` interface.
 */
export function getPhoneVerificationService(): PhoneVerificationService {
  return unavailablePhoneVerificationService
}
