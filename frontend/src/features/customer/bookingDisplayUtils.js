import { formatRentalAmount } from './rentalListingPrice.js'

export function formatMyBookingAmount(amount) {
  return formatRentalAmount(amount, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function getMyBookingDeliveryAddress(booking) {
  return String(booking?.deliveryAddress || '').trim() || 'Location not provided'
}

export function hasSavedBookingDeliveryAddress(booking) {
  return Boolean(String(booking?.deliveryAddress || '').trim())
}

export function formatEstimatedDeliveryDate(value) {
  if (!value) return 'Not scheduled yet'
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T12:00:00`)
    : new Date(value)
  if (!Number.isFinite(date.getTime())) return 'Not scheduled yet'
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}
