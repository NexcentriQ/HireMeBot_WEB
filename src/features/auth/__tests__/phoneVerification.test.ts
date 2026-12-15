import { describe, expect, it, vi } from 'vitest'
import { getPhoneVerificationService, unavailablePhoneVerificationService } from '../services/phoneVerification'

const PHONE = '+17135550123'

describe('phone verification service', () => {
  it('is the same "unavailable" service in every environment — there is no simulated OTP', () => {
    for (const dev of [true, false]) {
      vi.stubEnv('DEV', dev)
      expect(getPhoneVerificationService()).toBe(unavailablePhoneVerificationService)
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
