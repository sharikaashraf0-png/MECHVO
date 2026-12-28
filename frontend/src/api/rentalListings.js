import { authenticatedRequest } from './auth.js'
import { getEquipmentTypeDescription } from './equipmentCatalog.js'

export async function listRentalListings() {
  const records = await authenticatedRequest('/rental-listings')
  if (!Array.isArray(records)) return records

  return records.map((record) => {
    const description = typeof record.description === 'string' ? record.description.trim() : ''
    if (description) return record

    const catalogueDescription = getEquipmentTypeDescription(record.name)
    return catalogueDescription ? { ...record, description: catalogueDescription } : record
  })
}

export function listAdminRentalListings() {
  return authenticatedRequest('/rental-listings/admin')
}

export function updateRentalListing(listingId, details) {
  return authenticatedRequest(`/rental-listings/admin/${encodeURIComponent(listingId)}`, {
    method: 'PATCH',
    body: JSON.stringify(details),
  })
}

export function linkRentalListingUnit(listingId, equipmentId) {
  return authenticatedRequest(`/rental-listings/admin/${encodeURIComponent(listingId)}/physical-units`, {
    method: 'POST',
    body: JSON.stringify({ equipment_id: Number(equipmentId) }),
  })
}

export function unlinkRentalListingUnit(listingId, equipmentId) {
  return authenticatedRequest(`/rental-listings/admin/${encodeURIComponent(listingId)}/physical-units/${encodeURIComponent(equipmentId)}`, {
    method: 'DELETE',
  })
}

export function listRentalRequests() {
  return authenticatedRequest('/rental-listings/admin/requests')
}

export function listCustomerRentalRequests() {
  return authenticatedRequest('/rental-listings/my-requests')
}

export function confirmCustomerRentalRequest(requestId) {
  return authenticatedRequest(`/rental-listings/requests/${encodeURIComponent(requestId)}/confirm`, {
    method: 'POST',
  })
}

export function updateRentalRequest(requestId, status, reason = null) {
  return authenticatedRequest(`/rental-listings/admin/requests/${encodeURIComponent(requestId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, ...(reason ? { reason } : {}) }),
  })
}

export function submitRentalRequest(listingId, details) {
  return authenticatedRequest(`/rental-listings/${encodeURIComponent(listingId)}/requests`, {
    method: 'POST',
    body: JSON.stringify(details),
  })
}
