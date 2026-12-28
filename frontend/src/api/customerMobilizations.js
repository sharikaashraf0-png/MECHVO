import { authenticatedRequest } from './auth.js'

export function listCustomerMobilizations() {
  return authenticatedRequest('/customer/mobilizations')
}

export function getCustomerMobilization(mobilizationId) {
  return authenticatedRequest(
    `/customer/mobilizations/${encodeURIComponent(mobilizationId)}`,
  )
}

export function acknowledgeCustomerDelivery(mobilizationId, acknowledgment) {
  return authenticatedRequest(
    `/customer/mobilizations/${encodeURIComponent(mobilizationId)}/delivery-acknowledgment`,
    {
      method: 'POST',
      body: JSON.stringify(acknowledgment),
    },
  )
}
