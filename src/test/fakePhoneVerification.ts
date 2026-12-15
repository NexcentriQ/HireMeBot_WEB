import { AuthServiceError, type PhoneVerificationService } from '@/features/auth/types'

/**
 * TEST-ONLY stand-in for a future real phone verification provider (SMS OTP).
 * No such provider exists in any environment today; the app uses
 * `unavailablePhoneVerificationService` everywhere. This double lets the
 * OTP-entry branch of the Verify Phone screen stay covered. It is never
 * imported by application code, so it is not part of any bundle.
 */
export const FAKE_OTP_CODE = '123456'

export function createFakePhoneVerification(): PhoneVerificationService {
  return {
    available: true,
    async sendCode() {
      return { nextResendInSeconds: 60 }
    },
    async resendCode() {
      return { nextResendInSeconds: 60 }
    },
    async verifyCode(_phoneE164, code) {
      if (!/^\d{6}$/.test(code)) throw new AuthServiceError('INVALID_OTP_FORMAT', 'Enter the 6-digit code.')
      if (code !== FAKE_OTP_CODE) throw new AuthServiceError('INVALID_OTP', 'Incorrect code. Please try again.')
      return { outcome: 'checked' }
    }
  }
}
