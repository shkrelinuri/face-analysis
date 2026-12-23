import type { SavedReport } from '../types'

// Reports stay in this browser, separately for each account. Photos are never stored.
const LIMIT = 20
const keyFor = (userId: string) => `facescore-reports:${userId}`

export function loadReports(userId: string): SavedReport[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) ?? '[]')
    return Array.isArray(saved) ? saved as SavedReport[] : []
  } catch {
    return []
  }
}

/** Returns false when the browser refuses to store data, for example in private mode. */
export function storeReports(userId: string, reports: SavedReport[]) {
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(reports.slice(0, LIMIT)))
    return true
  } catch {
    return false
  }
}
