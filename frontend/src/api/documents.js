import { authenticatedFetch, authenticatedRequest, uploadAuthenticated } from './auth.js'

export function listCustomerDocuments() {
  return authenticatedRequest('/documents')
}

export function listAdminDocuments() {
  return authenticatedRequest('/documents/admin')
}

export function listAdminBookingDocuments(bookingId) {
  return authenticatedRequest(`/documents/admin/bookings/${encodeURIComponent(bookingId)}`, { cache: 'no-store' })
}

export function listAdminRentalRequestDocuments(rentalRequestId) {
  return authenticatedRequest(`/documents/admin/rental-requests/${encodeURIComponent(rentalRequestId)}`, { cache: 'no-store' })
}

export function uploadCustomerDocument({ bookingId, documentType, file }, onProgress) {
  const formData = new FormData()
  formData.append('booking_id', String(bookingId))
  formData.append('document_type', documentType)
  formData.append('file', file)
  return uploadAuthenticated('/documents', formData, onProgress)
}

export function uploadAdminDocument({ bookingId, documentType, file }, onProgress) {
  const formData = new FormData()
  formData.append('booking_id', String(bookingId))
  formData.append('document_type', documentType)
  formData.append('file', file)
  return uploadAuthenticated('/documents/admin', formData, onProgress)
}

export function uploadAdminRentalRequestDocument({ rentalRequestId, documentType, file }, onProgress) {
  const formData = new FormData()
  formData.append('document_type', documentType)
  formData.append('file', file)
  return uploadAuthenticated(
    `/documents/admin/rental-requests/${encodeURIComponent(rentalRequestId)}`,
    formData,
    onProgress,
  )
}

export function updateAdminDocument(documentId, update) {
  return authenticatedRequest(`/documents/admin/${encodeURIComponent(documentId)}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  })
}

export function deleteAdminDocument(documentId) {
  return authenticatedRequest(`/documents/admin/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  })
}

export function deleteCustomerDocument(documentId) {
  return authenticatedRequest(`/documents/${encodeURIComponent(documentId)}`, {
    method: 'DELETE',
  })
}

export async function fetchDocumentFile(documentId, { audience = 'customer', disposition = 'preview' } = {}) {
  const isAdmin = audience === 'admin'
  const path = isAdmin
    ? `/documents/admin/${encodeURIComponent(documentId)}/${disposition}`
    : `/documents/${encodeURIComponent(documentId)}/${disposition}`
  const response = await authenticatedFetch(path)
  return {
    blob: await response.blob(),
    contentType: response.headers.get('Content-Type') || 'application/octet-stream',
  }
}
