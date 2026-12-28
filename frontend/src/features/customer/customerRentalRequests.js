export function getCustomerRentalDetailsHref(record) {
  const detailId = record.recordType === 'request'
    ? `request-${record.requestId}`
    : record.id
  return `/customer/my-bookings/${encodeURIComponent(detailId)}`
}

export function toCustomerRentalRequestView(request) {
  const status = request.status === 'in_review' ? 'pending'
    : ['declined', 'closed'].includes(request.status) ? 'rejected'
      : request.status
  const statusLabel = {
    pending: 'Pending Review',
    approved: 'Approved',
    quotation_sent: 'Quotation Sent',
    rejected: 'Rejected',
    cancelled: 'Cancelled',
  }[status] || status
  const rentalDays = Math.max(0, Math.round((new Date(`${request.end_date}T12:00:00`) - new Date(`${request.start_date}T12:00:00`)) / 86400000))
  const dailyRate = request.daily_rate_at_request == null ? null : Number(request.daily_rate_at_request)
  return {
    id: `request-${request.id}`,
    requestId: request.id,
    recordType: 'request',
    bookingCode: `RR-${request.id}`,
    status,
    statusLabel,
    bookedOn: request.created_at.slice(0, 10),
    startDate: request.start_date,
    endDate: request.end_date,
    deliveryAddress: request.delivery_address || '',
    notes: request.notes || '',
    rentalDays,
    totalPrice: dailyRate == null ? null : dailyRate * rentalDays,
    paymentStatus: 'No booking or payment until you confirm',
    note: request.notes || `Request status: ${statusLabel}.`,
    equipment: {
      name: request.equipment_name,
      category: request.category,
      code: 'Rental request',
      image: request.image_url,
      price: dailyRate,
    },
  }
}

export function mergeCustomerRentalRequests(bookingRecords, requests, toBookingView) {
  return [
    ...bookingRecords.map(toBookingView),
    ...requests
      .filter((request) => request.status !== 'confirmed')
      .map(toCustomerRentalRequestView),
  ]
}
