import { authenticatedRequest } from './auth.js'

export function getAdminReports(period = 'last_30_days') {
  const query = new URLSearchParams({ period })
  return authenticatedRequest(`/admin/reports?${query}`)
}
