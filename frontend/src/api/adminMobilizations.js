import { authenticatedRequest } from './auth.js'

function mobilizationPath(mobilizationId) {
  return `/admin/mobilizations/${encodeURIComponent(mobilizationId)}`
}

function jsonRequest(path, method, body, headers) {
  return authenticatedRequest(path, {
    method,
    body: JSON.stringify(body),
    headers,
  })
}

export function listAdminMobilizations() {
  return authenticatedRequest('/admin/mobilizations')
}

export function getAdminMobilization(mobilizationId) {
  return authenticatedRequest(mobilizationPath(mobilizationId))
}

export function createMobilizationFromBooking(bookingId, initialPlan = null) {
  return authenticatedRequest(
    `/admin/mobilizations/from-booking/${encodeURIComponent(bookingId)}`,
    {
      method: 'POST',
      ...(initialPlan ? { body: JSON.stringify(initialPlan) } : {}),
    },
  )
}

export function updateMobilizationPlan(mobilizationId, changes) {
  return jsonRequest(mobilizationPath(mobilizationId), 'PATCH', changes)
}

export function createMobilizationInspection(
  mobilizationId,
  inspectionType,
  details,
  idempotencyKey,
) {
  if (!['dispatch', 'delivery', 'return'].includes(inspectionType)) {
    throw new Error('Unsupported mobilization inspection type.')
  }
  if (typeof idempotencyKey !== 'string' || idempotencyKey.trim().length < 8) {
    throw new Error('A valid inspection idempotency key is required.')
  }
  return jsonRequest(
    `${mobilizationPath(mobilizationId)}/inspections/${inspectionType}`,
    'POST',
    details,
    { 'Idempotency-Key': idempotencyKey },
  )
}

export function listMobilizationInspections(mobilizationId) {
  return authenticatedRequest(`${mobilizationPath(mobilizationId)}/inspections`)
}

export function getMobilizationInspection(mobilizationId, inspectionId) {
  return authenticatedRequest(
    `${mobilizationPath(mobilizationId)}/inspections/${encodeURIComponent(inspectionId)}`,
  )
}

function mobilizationAction(mobilizationId, action, details = {}) {
  return jsonRequest(`${mobilizationPath(mobilizationId)}/${action}`, 'POST', details)
}

export function dispatchMobilization(mobilizationId, details = {}) {
  return mobilizationAction(mobilizationId, 'dispatch', details)
}

export function verifyMobilizationDelivery(mobilizationId, details = {}) {
  return mobilizationAction(mobilizationId, 'deliver', details)
}

export function scheduleMobilizationReturn(mobilizationId, details) {
  return mobilizationAction(mobilizationId, 'schedule-return', details)
}

export function collectMobilization(mobilizationId, details = {}) {
  return mobilizationAction(mobilizationId, 'collect', details)
}

export function completeMobilizationReturn(mobilizationId, details = {}) {
  return mobilizationAction(mobilizationId, 'complete-return', details)
}

export function cancelMobilization(mobilizationId, details = {}) {
  return mobilizationAction(mobilizationId, 'cancel', details)
}
