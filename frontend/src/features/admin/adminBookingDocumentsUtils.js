import {
  uploadAdminDocument,
  uploadAdminRentalRequestDocument,
} from '../../api/documents.js'

export function isCurrentBookingDocumentListRequest(requestId, latestRequestId) {
  return requestId === latestRequestId
}

export async function uploadAndAppendBookingDocument({
  bookingId,
  rentalRequestId,
  documentType,
  file,
  onProgress,
  requestIdRef,
  setDocuments,
}) {
  const created = rentalRequestId
    ? await uploadAdminRentalRequestDocument({ rentalRequestId, documentType, file }, onProgress)
    : await uploadAdminDocument({ bookingId, documentType, file }, onProgress)
  requestIdRef.current += 1
  setDocuments((current) => [created, ...current.filter((item) => item.id !== created.id)])
  return created
}

export function removeBookingDocument(documents, documentId) {
  return documents.filter((item) => item.id !== documentId)
}
