import type { FieldError } from '@/services/auth/studentAccountApi'

/**
 * Hand-off from the registration step back to the signup form when
 * `POST /students/register` rejected the details (VALIDATION_FAILED or
 * NAME_ALREADY_REGISTERED). Held in memory and read once: it is a one-time
 * message, not state worth persisting.
 */
export type RegistrationFeedback = { message: string; fieldErrors: FieldError[] }

let pending: RegistrationFeedback | null = null

export function setRegistrationFeedback(feedback: RegistrationFeedback): void {
  pending = feedback
}

export function takeRegistrationFeedback(): RegistrationFeedback | null {
  const value = pending
  pending = null
  return value
}
