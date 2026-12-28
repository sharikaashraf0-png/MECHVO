import { authenticatedRequest } from './auth.js'

export function listAdminQuotations(status) {
  const query = status
    ? `?${new URLSearchParams({ status }).toString()}`
    : ''

  return authenticatedRequest(`/admin/quotations${query}`)
}

export function createAdminQuotation(details) {
  return authenticatedRequest('/admin/quotations', {
    method: 'POST',
    body: JSON.stringify(details),
  })
}

export function getAdminBookingQuotation(bookingId) {
  return authenticatedRequest(`/admin/quotations/booking/${encodeURIComponent(bookingId)}`)
}

export function saveAdminBookingQuotationDraft(bookingId, details) {
  return authenticatedRequest(`/admin/quotations/booking/${encodeURIComponent(bookingId)}`, {
    method: 'POST',
    body: JSON.stringify(details),
  })
}

export function getAdminRentalRequestQuotation(requestId) {
  return authenticatedRequest(`/admin/quotations/rental-request/${encodeURIComponent(requestId)}`)
}

export function saveAdminRentalRequestQuotationDraft(requestId, details) {
  return authenticatedRequest(`/admin/quotations/rental-request/${encodeURIComponent(requestId)}`, {
    method: 'POST',
    body: JSON.stringify(details),
  })
}

export function respondToCustomerBookingQuotation(bookingId, status) {
  return authenticatedRequest(`/customer/bookings/${encodeURIComponent(bookingId)}/quotation/response`, {
    method: 'POST',
    body: JSON.stringify({ status }),
  })
}

export function getCustomerBookingQuotation(bookingId) {
  return authenticatedRequest(`/customer/bookings/${encodeURIComponent(bookingId)}/quotation`)
}

export function getCustomerRentalRequestQuotation(requestId) {
  return authenticatedRequest(`/customer/rental-requests/${encodeURIComponent(requestId)}/quotation`)
}

export function updateAdminQuotationStatus(quotationId, status) {
  return authenticatedRequest(
    `/admin/quotations/${encodeURIComponent(quotationId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  )
}

