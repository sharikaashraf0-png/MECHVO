import { authenticatedRequest } from './auth.js'

export function fetchPayments() {
  return authenticatedRequest('/payments')
}

export function fetchPaymentBookings() {
  return authenticatedRequest('/bookings')
}

export function createPendingPayment(payment) {
  return authenticatedRequest('/payments', {
    method: 'POST',
    body: JSON.stringify(payment),
  })
}

export function createCustomerPaymentRequest(request) {
  return authenticatedRequest('/payments/requests', {
    method: 'POST',
    body: JSON.stringify(request),
  })
}

export function updatePayment(paymentId, update) {
  return authenticatedRequest(`/payments/${paymentId}`, {
    method: 'PATCH',
    body: JSON.stringify(update),
  })
}
