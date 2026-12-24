import type { SessionEvent } from '@/services/auth/sessionManager'

/**
 * A controllable stand-in for the app-wide `session` singleton (the real
 * `SessionManager` has its own tests). Use with:
 *
 *   jest.mock('@/services/auth/session', () => require('@/../tests/helpers/fakeSession'))
 */
type Listener = (event: SessionEvent) => void
const listeners = new Set<Listener>()

export const session = {
  restore: jest.fn(),
  signIn: jest.fn(),
  signOut: jest.fn(async () => undefined),
  getAccessToken: jest.fn(),
  isSigningIn: jest.fn(() => false),
  subscribe: jest.fn((listener: Listener) => {
    listeners.add(listener)
    return () => {
      listeners.delete(listener)
    }
  }),
  /** Test helpers (not part of the real API). */
  __emit: (event: SessionEvent) => listeners.forEach((l) => l(event)),
  __listeners: listeners
}
