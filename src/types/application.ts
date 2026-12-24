/**
 * Shape matches the backend `GET /api/v1/student/applications` response per
 * contract in API.md. Fields that are UI-only (e.g. derived company slug for
 * logo rendering) are computed at the component layer, not stored here.
 *
 * `resumeUrl` and `coverLetterUrl` are not yet returned by the backend GET
 * (they are only accepted on the recruiter POST today). They are present on
 * this type so the student application-view can surface them as soon as the
 * backend starts returning them.
 */
export type Application = {
  applicationId: number
  companyName: string
  jobTitle: string
  jobLocation: string
  jobLink: string
  jobSource: string
  appliedAt: string // ISO UTC, e.g. "2026-10-25T15:30:00Z"
  resumeUrl?: string
  coverLetterUrl?: string
}
