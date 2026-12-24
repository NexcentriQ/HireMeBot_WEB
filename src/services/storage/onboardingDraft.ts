import { secureDelete, secureGet, secureSet } from './secureStorage'

/**
 * Short-lived record of what the student typed on the signup form, so the
 * phone step can submit it and so it survives a session that has to be renewed
 * (or the app being killed) mid-signup.
 *
 * Rules:
 * - Held in memory for synchronous reads (route guards), mirrored to OS-backed
 *   secure storage (the draft contains a name and phone number), with a hard
 *   TTL so an abandoned signup does not linger.
 * - Cleared on registration success, conflict, restriction, and sign-out.
 *   Kept on UNAUTHORIZED so the student can resume after Continue with Google.
 * - Holds no credentials or tokens. `ownerSub` (the Cognito `sub`, not a
 *   secret) binds the draft to the identity that typed it: if the student comes
 *   back with a different Google account the draft is discarded.
 * - `phoneStep` tracks UI progress only. It is NOT a verification claim and is
 *   never sent to the backend.
 * - Storage failures are non-fatal: the draft simply is not restored later.
 */
const KEY = 'hmb.onboarding.draft'
export const ONBOARDING_DRAFT_TTL_MS = 30 * 60 * 1000

/**
 * - `pending`  — Create Account submitted; phone step not finished.
 * - `checked`  — a real provider accepted the code (UI progress only).
 * - `deferred` — SMS verification unavailable; the student continued without it.
 *                The phone remains unverified.
 */
export type PhoneStep = 'pending' | 'checked' | 'deferred'

export type OnboardingDraft = {
  version: 2
  /** Cognito `sub` of the identity that filled in the form. */
  ownerSub: string
  firstName: string
  lastName: string
  phoneE164: string
  acceptedTerms: true
  phoneStep: PhoneStep
  createdAt: number
}

export type OnboardingDraftInput = {
  ownerSub: string
  firstName: string
  lastName: string
  phoneE164: string
  acceptedTerms: boolean
}

const PHONE_STEPS: readonly PhoneStep[] = ['pending', 'checked', 'deferred']

function isDraft(value: unknown): value is OnboardingDraft {
  if (!value || typeof value !== 'object') return false
  const d = value as Record<string, unknown>
  return (
    d.version === 2 &&
    typeof d.ownerSub === 'string' &&
    d.ownerSub !== '' &&
    typeof d.firstName === 'string' &&
    typeof d.lastName === 'string' &&
    typeof d.phoneE164 === 'string' &&
    /^\+[1-9]\d{6,14}$/.test(d.phoneE164) &&
    d.acceptedTerms === true &&
    PHONE_STEPS.includes(d.phoneStep as PhoneStep) &&
    typeof d.createdAt === 'number'
  )
}

let cache: OnboardingDraft | null = null
// Serialises storage writes so a late `save` can never overwrite a newer `clear`.
let writes: Promise<unknown> = Promise.resolve()

function enqueue(task: () => Promise<void>): void {
  writes = writes.then(task, task).catch(() => {
    // Storage unavailable: the draft just isn't persisted.
  })
}

function persist(draft: OnboardingDraft): void {
  const payload = JSON.stringify(draft)
  enqueue(() => secureSet(KEY, payload))
}

/** App start: load a persisted draft into memory (invalid or expired drafts are dropped). */
export async function loadOnboardingDraft(): Promise<void> {
  await writes
  try {
    const raw = await secureGet(KEY)
    if (!raw) return
    const parsed: unknown = JSON.parse(raw)
    if (isDraft(parsed) && Date.now() - parsed.createdAt <= ONBOARDING_DRAFT_TTL_MS) {
      cache = parsed
    } else {
      clearOnboardingDraft()
    }
  } catch {
    clearOnboardingDraft()
  }
}

export function saveOnboardingDraft(input: OnboardingDraftInput): OnboardingDraft {
  if (!input.acceptedTerms) {
    throw new Error('Terms must be accepted before continuing.')
  }
  const draft: OnboardingDraft = {
    version: 2,
    ownerSub: input.ownerSub,
    firstName: input.firstName.trim(),
    lastName: input.lastName.trim(),
    phoneE164: input.phoneE164,
    acceptedTerms: true,
    // Any (re)submission of Create Account restarts the phone step.
    phoneStep: 'pending',
    createdAt: Date.now()
  }
  cache = draft
  persist(draft)
  return draft
}

/**
 * Returns the current draft. Pass the signed-in user's `sub` whenever it is
 * known: a draft written by a different identity is discarded.
 */
export function readOnboardingDraft(ownerSub?: string): OnboardingDraft | null {
  const current = cache
  if (!current) return null
  if (Date.now() - current.createdAt > ONBOARDING_DRAFT_TTL_MS || (ownerSub !== undefined && current.ownerSub !== ownerSub)) {
    clearOnboardingDraft()
    return null
  }
  return current
}

export function updateOnboardingPhoneStep(phoneStep: PhoneStep, ownerSub?: string): OnboardingDraft | null {
  const current = readOnboardingDraft(ownerSub)
  if (!current) return null
  const next: OnboardingDraft = { ...current, phoneStep }
  cache = next
  persist(next)
  return next
}

export function clearOnboardingDraft(): void {
  cache = null
  enqueue(() => secureDelete(KEY))
}

/** Test seam: forget in-memory state without touching storage. */
export function resetOnboardingDraftForTests(): void {
  cache = null
  writes = Promise.resolve()
}
