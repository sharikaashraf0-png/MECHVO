import { authenticatedRequest } from './auth.js'

export function listSupportRequests() {
  return authenticatedRequest('/support/requests')
}

export function getSupportRequest(requestId) {
  return authenticatedRequest(`/support/requests/${encodeURIComponent(requestId)}`)
}

export function createSupportRequest(details) {
  return authenticatedRequest('/support/requests', {
    method: 'POST',
    body: JSON.stringify(details),
  })
}

export function listAdminSupportRequests(filters = {}) {
  const query = new URLSearchParams()
  if (filters.status) query.set('status', filters.status)
  if (filters.category) query.set('category', filters.category)
  const suffix = query.toString()
  return authenticatedRequest(`/admin/support/requests${suffix ? `?${suffix}` : ''}`)
}

export function getAdminSupportRequest(requestId) {
  return authenticatedRequest(`/admin/support/requests/${encodeURIComponent(requestId)}`)
}

export function updateAdminSupportRequest(requestId, updates) {
  return authenticatedRequest(`/admin/support/requests/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  })
}
