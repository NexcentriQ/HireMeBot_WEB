import type { DashboardResponse, StudentProfile } from '@/features/student/data/apiTypes'
import { DASHBOARD_FIXTURE } from './dashboardData'
import { setFakeCognitoUser } from './fakeAmplifyAuth'

export { DASHBOARD_FIXTURE }

/** A deep copy of the fixture dashboard with selected `student` fields overridden. */
export function dashboardFor(student: Partial<StudentProfile> = {}): DashboardResponse {
  return structuredClone({
    ...DASHBOARD_FIXTURE,
    student: { ...DASHBOARD_FIXTURE.student, ...student }
  })
}

/**
 * Seeds a fake Cognito session (route access only). Tests use an identity that
 * differs from every backend profile they assert on, which proves the UI
 * reads identity from `data.student` and never from the auth session.
 */
export function seedAuthUser(firstName = 'Zed', lastName = 'Auth') {
  setFakeCognitoUser({
    sub: 'u-auth',
    givenName: firstName,
    familyName: lastName,
    email: 'zed.auth@auth-session.test',
    emailVerified: true
  })
}
