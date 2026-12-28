import { authenticatedRequest } from './auth.js'
import { toEquipmentView } from './equipment.js'
import { mapBookingEquipment } from './bookingViewUtils.js'

const bookingStatusLabels = {
  pending: 'Pending Review',
  approved: 'Approved',
  rejected: 'Rejected',
  active: 'Active Rental',
  completed: 'Completed',
  cancellation_requested: 'Cancellation Requested',
  cancelled: 'Cancelled',
}

export function listBookings() {
  return authenticatedRequest('/bookings')
}

export function createBooking(details) {
  return authenticatedRequest('/bookings', {
    method: 'POST',
    body: JSON.stringify(details),
  })
}

export function confirmBooking(bookingId) {
  return authenticatedRequest(`/bookings/${encodeURIComponent(bookingId)}/confirm`, {
    method: 'POST',
  })
}

export function updateBookingStatus(bookingId, bookingStatus) {
  return authenticatedRequest(`/bookings/${encodeURIComponent(bookingId)}`, {
    method: 'PATCH',
    body: JSON.stringify({ booking_status: bookingStatus }),
  })
}

export function updateBookingDeliveryAddress(bookingId, deliveryAddress) {
  const cleanedAddress = String(deliveryAddress || '').trim()
  if (!cleanedAddress) {
    throw new Error('Enter a delivery or job site address before saving.')
  }
  if (cleanedAddress.length > 2000) {
    throw new Error('The delivery address must be 2000 characters or fewer.')
  }
  return authenticatedRequest(
    `/bookings/${encodeURIComponent(bookingId)}/delivery-address`,
    {
      method: 'PATCH',
      body: JSON.stringify({ delivery_address: cleanedAddress }),
    },
  )
}

export function isDeliveryAddressLockedError(error) {
  return /delivery address cannot be changed after mobilization creation|delivery address conflicts with an existing booking update/i
    .test(error?.message || String(error || ''))
}

export function cancelBooking(bookingId) {
  return authenticatedRequest(`/bookings/${encodeURIComponent(bookingId)}/cancel`, {
    method: 'POST',
  })
}

export function toBookingView(record) {
  const equipment = mapBookingEquipment(record, toEquipmentView)
  const status = record.booking_status
  const rentalDays = Math.max(0, Math.round((new Date(`${record.end_date}T12:00:00`) - new Date(`${record.start_date}T12:00:00`)) / 86400000))

  return {
    id: record.id,
    bookingCode: `BK-${record.id}`,
    customerName: record.customer_name,
    customerEmail: record.customer_email,
    contactPhone: record.customer_phone || '',
    equipmentId: record.equipment_id,
    equipment,
    status,
    statusLabel: bookingStatusLabels[status] || status,
    bookedOn: record.created_at.slice(0, 10),
    startDate: record.start_date,
    endDate: record.end_date,
    estimatedDeliveryDate: record.estimated_delivery_date || null,
    deliveryAddress: record.delivery_address || '',
    notes: record.notes || '',
    rentalRequestId: record.rental_request_id ?? null,
    customerConfirmationRequired: Boolean(record.customer_confirmation_required),
    customerConfirmedAt: record.customer_confirmed_at || null,
    rentalDays,
    site: record.equipment_location || 'Location not provided',
    totalPrice: Number(record.total_amount),
    paymentStatus: status === 'pending' ? 'Payment due after approval' : `Booking ${bookingStatusLabels[status]?.toLowerCase() || status}`,
    note: status === 'pending' ? 'Request is awaiting review.' : `Booking status: ${bookingStatusLabels[status] || status}.`,
  }
}

export function toAdminBookingView(record) {
  const booking = toBookingView(record)
  const statusLabels = {
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    active: 'Active',
    completed: 'Completed',
    cancellation_requested: 'Cancellation Requested',
    cancelled: 'Cancelled',
  }
  return {
    ...booking,
    site: String(booking.deliveryAddress || '').trim() || 'Location not provided',
    displayId: booking.bookingCode,
    customer: booking.customerName,
    equipmentName: booking.equipment.name,
    dailyRate: booking.equipment.price,
    bookingDate: booking.bookedOn,
    status: statusLabels[booking.status] || booking.status,
  }
}
