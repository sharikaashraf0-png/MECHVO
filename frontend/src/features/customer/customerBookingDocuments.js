export function filterCustomerBookingDocuments(documents, bookingId, rentalRequestId) {
  const bookingRecordId = Number(bookingId)
  const requestRecordId = Number(rentalRequestId)
  const hasBookingId = Number.isInteger(bookingRecordId) && bookingRecordId > 0
  const hasRequestId = Number.isInteger(requestRecordId) && requestRecordId > 0
  if (!Array.isArray(documents)) {
    throw new Error('The customer documents API returned an invalid response.')
  }
  if (!hasBookingId && !hasRequestId) {
    throw new Error('A valid booking or rental request is required to load documents.')
  }

  return documents.filter((document) => (
    (hasBookingId && Number(document?.booking_id) === bookingRecordId)
    || (hasRequestId && Number(document?.rental_request_id) === requestRecordId)
  ))
}
