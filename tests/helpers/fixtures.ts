import type { DashboardResponse } from '@/types/api'
import type { Application } from '@/types/application'

export function makeApplication(id: number, company: string, title: string, over: Partial<Application> = {}): Application {
  return {
    applicationId: id,
    companyName: company,
    jobTitle: title,
    jobLocation: 'Austin, TX',
    jobLink: `https://jobs.example.com/${id}`,
    jobSource: 'LinkedIn',
    appliedAt: '2026-10-25T15:30:00Z',
    ...over
  }
}

export function makeDashboard(over: Partial<DashboardResponse> = {}): DashboardResponse {
  const page1 = [
    makeApplication(1, 'Amazon', 'Software Engineer'),
    makeApplication(2, 'Google', 'Data Analyst'),
    makeApplication(3, 'Stripe', 'Backend Engineer')
  ]
  return {
    studentId: 7,
    date: '2026-10-25',
    student: { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com', phoneE164: '+14155550123', phoneVerified: false },
    totalApplications: page1.length,
    pageSize: 20,
    totalPages: 1,
    pages: { '1': page1 },
    statistics: {
      asOfDate: '2026-10-25',
      timezone: 'America/Chicago',
      monthlyProgress: { month: '2026-10', applied: 575, target: 1150, remaining: 575, percentage: 50 },
      todayProgress: { date: '2026-10-25', applied: 60, target: 50, remaining: 0, percentage: 120 },
      weeklyActivity: {
        weekStartDate: '2026-10-19',
        targetPerWeekday: 50,
        days: [
          { day: 'Mon', date: '2026-10-19', applications: 50 },
          { day: 'Tue', date: '2026-10-20', applications: 42 },
          { day: 'Wed', date: '2026-10-21', applications: 55 },
          { day: 'Thu', date: '2026-10-22', applications: 0 },
          { day: 'Fri', date: '2026-10-23', applications: 10 }
        ]
      }
    },
    ...over
  }
}
