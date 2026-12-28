import { authenticatedFetch, authenticatedRequest, uploadAuthenticated } from './auth.js'

export const equipmentDocumentTypes = [
  { value: 'insurance_certificate', label: 'Insurance Certificate' },
  { value: 'safety_inspection_certificate', label: 'Safety Inspection Certificate' },
  { value: 'registration_certificate', label: 'Registration Certificate' },
  { value: 'purchase_invoice', label: 'Purchase Invoice' },
  { value: 'ownership_document', label: 'Ownership Document' },
  { value: 'maintenance_service_record', label: 'Maintenance / Service Record' },
  { value: 'other_supporting_document', label: 'Other Supporting Document' },
]

export function listAdminEquipmentDocuments(equipmentId) {
  return authenticatedRequest(`/equipment-documents/admin/${encodeURIComponent(equipmentId)}`)
}

export function uploadEquipmentDocument(equipmentId, { documentType, customerVisibility, file, isDemo }, onProgress) {
  const body = new FormData()
  body.append('document_type', documentType)
  body.append('customer_visibility', customerVisibility)
  body.append('is_demo', String(Boolean(isDemo)))
  body.append('file', file)
  return uploadAuthenticated(`/equipment-documents/admin/${encodeURIComponent(equipmentId)}`, body, onProgress)
}

export function updateEquipmentDocument(documentId, update) {
  return authenticatedRequest(`/equipment-documents/admin/documents/${encodeURIComponent(documentId)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  })
}

export function deleteEquipmentDocument(documentId) {
  return authenticatedRequest(`/equipment-documents/admin/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  })
}

export function listApprovedEquipmentDocuments(listingId) {
  return authenticatedRequest(`/equipment-documents/listings/${encodeURIComponent(listingId)}`)
}

export function filterEquipmentDocumentsForUnit(records, equipmentId) {
  if (!Array.isArray(records) || equipmentId == null) return []
  return records.filter((record) => String(record.equipment_id) === String(equipmentId))
}

export async function fetchEquipmentDocumentFile(documentId, { audience = 'admin', disposition = 'preview' } = {}) {
  const path = audience === 'admin'
    ? `/equipment-documents/admin/documents/${encodeURIComponent(documentId)}/${disposition}`
    : `/equipment-documents/customer/documents/${encodeURIComponent(documentId)}/${disposition}`
  const response = await authenticatedFetch(path)
  return { blob: await response.blob(), contentType: response.headers.get('Content-Type') || 'application/octet-stream' }
}
