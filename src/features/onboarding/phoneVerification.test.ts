import { getPhoneVerificationService, unavailablePhoneVerificationService } from './phoneVerification'

const PHONE = '+17135550123'

describe('phone verification service', () => {
  it('is the same "unavailable" service in every build (dev or release) — there is no simulated OTP', () => {
    const original = (globalThis as { __DEV__?: boolean }).__DEV__
    try {
      for (const dev of [true, false]) {
        ;(globalThis as { __DEV__?: boolean }).__DEV__ = dev
        expect(getPhoneVerificationService()).toBe(unavailablePhoneVerificationService)
      }
    } finally {
      ;(globalThis as { __DEV__?: boolean }).__DEV__ = original
    }
  })

  it('rejects every operation so no code can ever be "verified" without a real provider', async () => {
    const svc = getPhoneVerificationService()
    expect(svc.available).toBe(false)
    await expect(svc.sendCode(PHONE)).rejects.toMatchObject({ code: 'PHONE_VERIFICATION_UNAVAILABLE' })
    await expect(svc.resendCode(PHONE)).rejects.toMatchObject({ code: 'PHONE_VERIFICATION_UNAVAILABLE' })
    await expect(svc.verifyCode(PHONE, '123456')).rejects.toMatchObject({ code: 'PHONE_VERIFICATION_UNAVAILABLE' })
  })
})
