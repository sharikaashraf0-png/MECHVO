import { authenticatedRequest } from './auth.js'

const maintenanceBasePath = '/admin/maintenance'

function queryString(filters = {}) {
  const search = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })
  const serialized = search.toString()
  return serialized ? `?${serialized}` : ''
}

function sendJson(path, method, body) {
  return authenticatedRequest(path, {
    method,
    body: JSON.stringify(body),
  })
}

export function listAdminMaintenance(filters = {}) {
  return authenticatedRequest(`${maintenanceBasePath}${queryString(filters)}`)
}

export function getAdminMaintenance(recordId) {
  return authenticatedRequest(
    `${maintenanceBasePath}/${encodeURIComponent(recordId)}`,
  )
}

export function createAdminMaintenance(details) {
  return sendJson(maintenanceBasePath, 'POST', details)
}

export function updateAdminMaintenance(recordId, details) {
  return sendJson(
    `${maintenanceBasePath}/${encodeURIComponent(recordId)}`,
    'PUT',
    details,
  )
}

export function updateAdminMaintenanceStatus(recordId, status) {
  return sendJson(
    `${maintenanceBasePath}/${encodeURIComponent(recordId)}/status`,
    'PATCH',
    { status },
  )
}

export function listAdminBreakdownReports(filters = {}) {
  return authenticatedRequest(
    `${maintenanceBasePath}/breakdown-reports${queryString(filters)}`,
  )
}

export function getAdminBreakdownReport(reportId) {
  return authenticatedRequest(
    `${maintenanceBasePath}/breakdown-reports/${encodeURIComponent(reportId)}`,
  )
}

export function createAdminBreakdownReport(details) {
  return sendJson(
    `${maintenanceBasePath}/breakdown-reports`,
    'POST',
    details,
  )
}

export function updateAdminBreakdownReport(reportId, details) {
  return sendJson(
    `${maintenanceBasePath}/breakdown-reports/${encodeURIComponent(reportId)}`,
    'PATCH',
    details,
  )
}
