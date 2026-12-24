/**
 * Has this app process ever let the student into the signed-in area?
 *
 * It decides whether a signed-out redirect remembers the requested path:
 * - cold start from a deep link while signed out: remember it, so the student
 *   lands there after signing in;
 * - after the student has been inside (explicit sign-out, expired session):
 *   don't, so the next sign-in starts at the home screen rather than on the
 *   screen they happened to sign out from.
 */
let entered = false

export function markStudentEntered(): void {
  entered = true
}

export function hasStudentEntered(): boolean {
  return entered
}

export function resetStudentEntryForTests(): void {
  entered = false
}
