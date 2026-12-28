import { authenticatedRequest } from './auth.js'

export function getAdminDashboard(period) {
  const query = new URLSearchParams({ period })
  return authenticatedRequest(`/admin/dashboard?${query}`)
}
