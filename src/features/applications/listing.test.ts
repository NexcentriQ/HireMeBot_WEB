import { filterApplications, findApplication, flattenApplications, paginate, parseApplicationId } from './listing'
import type { DashboardResponse } from '@/types/api'
import type { Application } from '@/types/application'

function app(id: number, company: string, title: string): Application {
  return {
    applicationId: id,
    companyName: company,
    jobTitle: title,
    jobLocation: 'Remote',
    jobLink: 'https://example.com/job',
    jobSource: 'LinkedIn',
    appliedAt: '2026-10-25T15:30:00Z'
  }
}

const data = {
  pageSize: 2,
  pages: {
    '2': [app(3, 'Stripe', 'Backend Engineer'), app(4, 'Google', 'Data Analyst')],
    '1': [app(1, 'Amazon', 'SDE II'), app(2, 'Microsoft', 'Support Engineer')]
  }
} as unknown as DashboardResponse

describe('flattenApplications', () => {
  it('orders pages numerically, not by object key order', () => {
    expect(flattenApplications(data).map((a) => a.applicationId)).toEqual([1, 2, 3, 4])
  })

  it('is empty without data', () => {
    expect(flattenApplications(undefined)).toEqual([])
  })

  it('orders page "10" after page "9"', () => {
    const many = { pages: { '10': [app(10, 'J', 'j')], '9': [app(9, 'I', 'i')], '1': [app(1, 'A', 'a')] } } as unknown as DashboardResponse
    expect(flattenApplications(many).map((a) => a.applicationId)).toEqual([1, 9, 10])
  })
})

describe('filterApplications', () => {
  const all = flattenApplications(data)

  it('returns everything for a blank query', () => {
    expect(filterApplications(all, '   ')).toHaveLength(4)
  })

  it('matches company or role, case-insensitively, across all pages', () => {
    expect(filterApplications(all, 'ENGINEER').map((a) => a.applicationId)).toEqual([2, 3])
    expect(filterApplications(all, 'goog').map((a) => a.applicationId)).toEqual([4])
  })

  it('does not match other fields', () => {
    expect(filterApplications(all, 'linkedin')).toEqual([])
  })
})

describe('paginate', () => {
  it('slices the filtered list and reports the page count', () => {
    const all = flattenApplications(data)
    expect(paginate(all, 1, 3).items.map((a) => a.applicationId)).toEqual([1, 2, 3])
    expect(paginate(all, 2, 3)).toMatchObject({ totalPages: 2 })
    expect(paginate(all, 2, 3).items.map((a) => a.applicationId)).toEqual([4])
  })

  it('has zero pages for an empty list', () => {
    expect(paginate([], 1, 20)).toEqual({ totalPages: 0, items: [] })
  })
})

describe('findApplication / parseApplicationId', () => {
  it('finds an application on any page', () => {
    expect(findApplication(data, 4)?.companyName).toBe('Google')
    expect(findApplication(data, 99)).toBeUndefined()
    expect(findApplication(undefined, 1)).toBeUndefined()
  })

  it.each([
    ['12', 12],
    ['1', 1]
  ])('accepts %s', (raw, expected) => {
    expect(parseApplicationId(raw)).toBe(expected)
  })

  it.each(['0', '-1', '1.5', '1e3', 'abc', '', '012', ' 5', '12345678901234567890'])('rejects %j', (raw) => {
    expect(parseApplicationId(raw)).toBeNull()
  })

  it('rejects a missing value and uses the first of an array', () => {
    expect(parseApplicationId(undefined)).toBeNull()
    expect(parseApplicationId(['7', '8'])).toBe(7)
  })
})
