import { authenticatedRequest } from './auth.js'

export function listActiveUsageBookings() {
  return authenticatedRequest('/equipment-usage/admin/bookings')
}

export function listEquipmentUsageRecords() {
  return authenticatedRequest('/equipment-usage/admin/records')
}

export function createEquipmentUsageRecord(payload) {
  return authenticatedRequest('/equipment-usage/admin/records', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}
