import type { Application } from '@/types/application'
import type { DashboardResponse } from '@/types/api'

/**
 * Flattens every cached page into one ordered list. The server already ordered
 * pages 1..N newest-first with deterministic tie-breaking, so sorting the page
 * keys numerically yields the global order.
 */
export function flattenApplications(data: DashboardResponse | undefined): Application[] {
  if (!data) return []
  return Object.keys(data.pages)
    .map((key) => ({ key: Number(key), items: data.pages[key] ?? [] }))
    .sort((a, b) => a.key - b.key)
    .flatMap((page) => page.items)
}

/**
 * Search spans every cached application, not just the active page (no extra
 * backend call: all of today's rows are in the one dashboard query).
 */
export function filterApplications(applications: readonly Application[], query: string): Application[] {
  const q = query.trim().toLowerCase()
  if (!q) return [...applications]
  return applications.filter(
    (app) => app.companyName.toLowerCase().includes(q) || app.jobTitle.toLowerCase().includes(q)
  )
}

export type Page<T> = { totalPages: number; items: T[] }

/** Paginates the FILTERED list (not the server's pages) so Prev/Next walks the search result set. */
export function paginate<T>(items: readonly T[], pageNum: number, pageSize: number): Page<T> {
  const size = Math.max(1, pageSize)
  const totalPages = Math.max(0, Math.ceil(items.length / size))
  const start = (pageNum - 1) * size
  return { totalPages, items: items.slice(start, start + size) }
}

/** Finds one application in any cached page. */
export function findApplication(data: DashboardResponse | undefined, applicationId: number): Application | undefined {
  if (!data) return undefined
  for (const key of Object.keys(data.pages)) {
    const hit = data.pages[key]?.find((app) => app.applicationId === applicationId)
    if (hit) return hit
  }
  return undefined
}

/** `/application/<id>`: a positive integer, nothing else. */
export function parseApplicationId(raw: string | string[] | undefined): number | null {
  const value = Array.isArray(raw) ? raw[0] : raw
  if (!value || !/^[1-9]\d{0,14}$/.test(value)) return null
  return Number(value)
}
