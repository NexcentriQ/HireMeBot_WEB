import {
  clearOnboardingDraft,
  loadOnboardingDraft,
  ONBOARDING_DRAFT_TTL_MS,
  readOnboardingDraft,
  resetOnboardingDraftForTests,
  saveOnboardingDraft,
  updateOnboardingPhoneStep
} from './onboardingDraft'
import { secureGet, secureSet } from './secureStorage'

const KEY = 'hmb.onboarding.draft'
const input = { ownerSub: 'sub-1', firstName: '  Ada ', lastName: 'Lovelace', phoneE164: '+17135551234', acceptedTerms: true }

/** Lets the serialised write queue finish. */
const flush = () => new Promise((resolve) => setImmediate(resolve))

beforeEach(() => {
  resetOnboardingDraftForTests()
})

describe('onboarding draft', () => {
  it('stores trimmed form data with a pending phone step, readable synchronously', () => {
    const draft = saveOnboardingDraft(input)
    expect(draft).toMatchObject({
      firstName: 'Ada',
      lastName: 'Lovelace',
      phoneE164: '+17135551234',
      acceptedTerms: true,
      phoneStep: 'pending'
    })
    expect(readOnboardingDraft()).toEqual(draft)
  })

  it('persists to secure storage only, and holds no tokens, credentials, or verification claims', async () => {
    saveOnboardingDraft(input)
    await flush()
    const raw = (await secureGet(KEY)) ?? ''
    expect(raw).not.toBe('')
    expect(raw).not.toMatch(/token|password|secret|verified|otp/i)
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(
      ['acceptedTerms', 'createdAt', 'firstName', 'lastName', 'ownerSub', 'phoneE164', 'phoneStep', 'version'].sort()
    )
  })

  it('is restored after the app restarts (load from secure storage)', async () => {
    const draft = saveOnboardingDraft(input)
    await flush()
    resetOnboardingDraftForTests() // simulate a fresh process: memory gone, storage kept
    expect(readOnboardingDraft()).toBeNull()
    await loadOnboardingDraft()
    expect(readOnboardingDraft()).toEqual(draft)
  })

  it('is bound to the Google identity that wrote it (account switching discards it)', () => {
    saveOnboardingDraft(input)
    expect(readOnboardingDraft('sub-1')?.firstName).toBe('Ada')
    expect(readOnboardingDraft('someone-else')).toBeNull()
    // Discarded for good, not just hidden.
    expect(readOnboardingDraft()).toBeNull()
  })

  it('requires accepted terms', () => {
    expect(() => saveOnboardingDraft({ ...input, acceptedTerms: false })).toThrow()
    expect(readOnboardingDraft()).toBeNull()
  })

  it('expires abandoned drafts, in memory and in storage', async () => {
    jest.useFakeTimers({ doNotFake: ['setImmediate'] })
    try {
      saveOnboardingDraft(input)
      jest.advanceTimersByTime(ONBOARDING_DRAFT_TTL_MS + 1)
      expect(readOnboardingDraft()).toBeNull()
    } finally {
      jest.useRealTimers()
    }
    await flush()
    expect(await secureGet(KEY)).toBeNull()
  })

  it('discards malformed or tampered stored data on load', async () => {
    await secureSet(KEY, JSON.stringify({ version: 2, ownerSub: 'x', phoneStep: 'verified' }))
    await loadOnboardingDraft()
    expect(readOnboardingDraft()).toBeNull()

    await secureSet(KEY, '{not json')
    await loadOnboardingDraft()
    expect(readOnboardingDraft()).toBeNull()
  })

  it('discards a stored draft older than the TTL on load', async () => {
    const draft = saveOnboardingDraft(input)
    await flush()
    resetOnboardingDraftForTests()
    await secureSet(KEY, JSON.stringify({ ...draft, createdAt: Date.now() - ONBOARDING_DRAFT_TTL_MS - 1000 }))
    await loadOnboardingDraft()
    expect(readOnboardingDraft()).toBeNull()
  })

  it('updates only the phone step and resets it when Create Account is resubmitted', () => {
    saveOnboardingDraft(input)
    expect(updateOnboardingPhoneStep('checked')?.phoneStep).toBe('checked')
    expect(saveOnboardingDraft(input).phoneStep).toBe('pending')
    clearOnboardingDraft()
    expect(updateOnboardingPhoneStep('deferred')).toBeNull()
  })

  it('clearing removes the draft from storage as well', async () => {
    saveOnboardingDraft(input)
    await flush()
    clearOnboardingDraft()
    await flush()
    expect(await secureGet(KEY)).toBeNull()
  })
})
