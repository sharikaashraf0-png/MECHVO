const storageKey = 'mechvo-admin-sample-bookings'
const bookingAmountFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatAdminBookingAmount(value) {
  const amount = Number(value)
  if (!Number.isFinite(amount)) return bookingAmountFormatter.format(0)
  return bookingAmountFormatter.format(amount)
}

export const sampleAdminBookings = [
  { id: 'BK-8842', customer: 'Alex Mercer', company: 'Apex Contracting Ltd', equipment: 'Caterpillar 320 Hydraulic Excavator', equipmentId: 'cat-320-gh', dailyRate: 520, bookingDate: '2026-11-22', startDate: '2026-11-24', endDate: '2026-12-08', site: 'Pier 91 Terminal Expansion, Dock 4', status: 'Pending', assignedEquipment: '', rejectionReason: '', history: [{ date: '2026-11-22', action: 'Booking request submitted', note: 'Sample request entered for review.' }] },
  { id: 'BK-8837', customer: 'David Chen', company: 'Pacific Rim Builders', equipment: 'Liebherr LTM 1120 Mobile Crane', equipmentId: 'liebherr-ltm-1120', dailyRate: 1450, bookingDate: '2026-11-19', startDate: '2026-11-22', endDate: '2026-12-05', site: 'Bellevue Link Station Infrastructure', status: 'Approved', assignedEquipment: 'CR-109 · Liebherr LTM 1120', rejectionReason: '', history: [{ date: '2026-11-19', action: 'Booking request submitted', note: 'Sample request entered for review.' }, { date: '2026-11-20', action: 'Booking approved', note: 'Sample approval recorded.' }, { date: '2026-11-20', action: 'Equipment assigned', note: 'CR-109 · Liebherr LTM 1120' }] },
  { id: 'BK-8829', customer: 'Sonia Kowalski', company: 'Cascade Civil Works', equipment: 'CAT D6T Dozer (3D GPS)', equipmentId: 'cat-d6t-3d', dailyRate: 630, bookingDate: '2026-11-18', startDate: '2026-11-19', endDate: '2026-12-03', site: 'I-405 Corridor Realignment, Section 2', status: 'Active', assignedEquipment: 'DZ-308 · CAT D6T', rejectionReason: '', history: [{ date: '2026-11-18', action: 'Booking request submitted', note: 'Sample request entered for review.' }, { date: '2026-11-18', action: 'Booking approved', note: 'Sample approval recorded.' }, { date: '2026-11-19', action: 'Rental marked active', note: 'Equipment is shown as dispatched in sample data.' }] },
  { id: 'BK-8824', customer: 'Carlos Gutierrez', company: 'Northwest Grading LLC', equipment: 'Volvo L150H Wheel Loader', equipmentId: 'volvo-l150h', dailyRate: 455, bookingDate: '2026-11-17', startDate: '2026-11-28', endDate: '2026-12-12', site: 'Snohomish Industrial Park, Site B', status: 'Pending', assignedEquipment: '', rejectionReason: '', history: [{ date: '2026-11-17', action: 'Booking request submitted', note: 'Sample request entered for review.' }] },
  { id: 'BK-8819', customer: 'Robert Vance', company: 'Pioneer Excavation', equipment: 'Komatsu PC138US-11 Excavator', equipmentId: 'komatsu-pc138us', dailyRate: 450, bookingDate: '2026-11-16', startDate: '2026-11-20', endDate: '2026-11-27', site: 'Tacoma Port Logistics Center', status: 'Rejected', assignedEquipment: '', rejectionReason: 'Required insurance certificate could not be verified in this demo review.', history: [{ date: '2026-11-16', action: 'Booking request submitted', note: 'Sample request entered for review.' }, { date: '2026-11-17', action: 'Booking rejected', note: 'Required insurance certificate could not be verified in this demo review.' }] },
  { id: 'BK-8805', customer: 'Ethan Wright', company: 'Sound Transit Partners', equipment: 'Bomag BW211 D-5 Roller', equipmentId: 'bomag-bw211', dailyRate: 590, bookingDate: '2026-11-10', startDate: '2026-11-11', endDate: '2026-11-18', site: 'Federal Way Transit Overpass', status: 'Completed', assignedEquipment: 'RL-088 · Bomag BW211 D-5', rejectionReason: '', history: [{ date: '2026-11-10', action: 'Booking request submitted', note: 'Sample request entered for review.' }, { date: '2026-11-10', action: 'Booking approved', note: 'Sample approval recorded.' }, { date: '2026-11-11', action: 'Rental marked active', note: 'Sample equipment dispatch.' }, { date: '2026-11-18', action: 'Rental completed', note: 'Returned and inspected in sample data.' }] },
]

export const availableSampleEquipment = [
  { id: 'EX-442', name: 'Caterpillar 320 GC Excavator' },
  { id: 'CR-204', name: 'Tadano GR-1000XL Crane' },
  { id: 'WL-215', name: 'Volvo L150H Wheel Loader' },
  { id: 'DZ-412', name: 'John Deere 850L Dozer' },
  { id: 'SK-088', name: 'Bobcat T770 Track Loader' },
]

export function readAdminBookings() {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey) || 'null')
    return Array.isArray(value) ? value : sampleAdminBookings
  } catch {
    return sampleAdminBookings
  }
}

export function saveAdminBookings(bookings) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(bookings))
    return true
  } catch {
    return false
  }
}

export function rentalDays(booking) {
  if (!booking?.startDate || !booking?.endDate) return 0
  return Math.max(0, Math.round((new Date(`${booking.endDate}T12:00:00`) - new Date(`${booking.startDate}T12:00:00`)) / 86400000))
}

function isValidDateOnly(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year
    && date.getUTCMonth() === month - 1
    && date.getUTCDate() === day
}

export function getRentalRequestDecisionError(request, reason) {
  if (
    !request?.customer?.trim()
    || !request.customerEmail?.trim()
    || !request.equipmentName?.trim()
    || !request.category?.trim()
  ) {
    return 'Customer or equipment information is incomplete.'
  }
  if (
    !isValidDateOnly(request.startDate)
    || !isValidDateOnly(request.endDate)
    || request.endDate <= request.startDate
  ) {
    return 'The rental dates are missing or invalid.'
  }
  if (!reason?.trim()) return 'Enter an approval note or rejection reason.'
  return ''
}

export function getRentalRequestReviewPanel(requestStatus) {
  if (requestStatus === 'quotation_sent') {
    return {
      type: 'awaiting_customer_confirmation',
      message: 'Quotation sent — Awaiting customer confirmation.',
    }
  }
  if (['pending', 'in_review'].includes(requestStatus)) return { type: 'decision' }
  if (requestStatus === 'approved') {
    return {
      type: 'approved',
      message: 'Approved. Complete and review the quotation above, then send it to the customer. No booking has been created.',
    }
  }
  if (requestStatus === 'confirmed') {
    return {
      type: 'confirmed',
      message: 'The customer confirmed. The linked Booking is shown above for the existing booking workflow.',
    }
  }
  return {
    type: 'unavailable',
    message: 'No review actions are available for this request status.',
  }
}

export function getRentalRequestQuotationError({
  dailyRate,
  rentalDays: duration,
  estimatedDeliveryDate,
  endDate,
  transportationCharge,
  mobilizationCharge,
  otherCharges,
  discount,
  notes,
  requireEstimatedDeliveryDate = false,
}) {
  const rate = Number(dailyRate)
  if (!Number.isFinite(rate) || rate <= 0) return 'Enter a valid daily rental rate.'
  if (!Number.isInteger(Number(duration)) || Number(duration) <= 0) {
    return 'The rental duration must be greater than zero.'
  }
  const charges = [transportationCharge, mobilizationCharge, otherCharges, discount]
    .map((value) => Number(value || 0))
  if (charges.some((value) => !Number.isFinite(value) || value < 0)) {
    return 'Charges and discount must be valid non-negative amounts.'
  }
  if (charges[3] > rate * Number(duration) + charges[0] + charges[1] + charges[2]) {
    return 'Discount cannot exceed the quotation amount before discount.'
  }
  if (estimatedDeliveryDate && (
    !isValidDateOnly(estimatedDeliveryDate)
    || !isValidDateOnly(endDate)
    || estimatedDeliveryDate > endDate
  )) {
    return 'Estimated delivery must be a valid date no later than the rental end date.'
  }
  if (requireEstimatedDeliveryDate && !estimatedDeliveryDate) {
    return 'Add an estimated delivery date before sending the quotation.'
  }
  if (String(notes || '').length > 4000) return 'Quotation terms must be 4,000 characters or fewer.'
  return ''
}

export function getRentalRequestApprovalError(request, quotationSummary) {
  const requestError = getRentalRequestDecisionError(request, 'Approval review')
  if (requestError) return requestError
  if (!quotationSummary) return 'Save a valid draft quotation before approving this request.'

  return getRentalRequestQuotationError({
    dailyRate: quotationSummary.dailyRate,
    rentalDays: request.rentalDays ?? rentalDays(request),
    estimatedDeliveryDate: quotationSummary.estimatedDeliveryDate,
    endDate: request.endDate,
    transportationCharge: quotationSummary.transportationCharge,
    mobilizationCharge: quotationSummary.mobilizationCharge,
    otherCharges: quotationSummary.otherCharges,
    discount: quotationSummary.discount,
    notes: quotationSummary.notes,
    requireEstimatedDeliveryDate: true,
  })
}

const rentalRequestStatusLabels = {
  pending: 'Pending',
  in_review: 'In Review',
  approved: 'Approved',
  quotation_sent: 'Quotation Sent',
  rejected: 'Rejected',
  confirmed: 'Confirmed',
  closed: 'Closed',
  declined: 'Declined',
  cancelled: 'Cancelled',
}

export function toAdminRentalRequestView(request) {
  const duration = rentalDays({ startDate: request.start_date, endDate: request.end_date })
  const dailyRate = request.daily_rate_at_request == null
    ? null
    : Number(request.daily_rate_at_request)
  return {
    ...request,
    recordType: 'rental_request',
    displayId: `RR-${request.id}`,
    status: rentalRequestStatusLabels[request.status] || request.status,
    requestStatus: request.status,
    rentalDays: duration,
    customer: request.customer_name,
    customerEmail: request.customer_email,
    customerPhone: request.customer_phone || '',
    equipmentName: request.equipment_name,
    dailyRate,
    estimatedAmount: dailyRate == null ? null : dailyRate * duration,
    createdAt: request.created_at || null,
    bookingDate: typeof request.created_at === 'string' ? request.created_at.slice(0, 10) : '',
    startDate: request.start_date,
    endDate: request.end_date,
    site: request.delivery_address || 'Location not provided',
  }
}

export function getAdminBookingRecords(bookings, rentalRequests) {
  const activeRequests = rentalRequests.filter((request) => (
    (request.requestStatus || request.status) !== 'confirmed'
  ))
  return [
    ...bookings.map((booking) => ({ ...booking, recordType: 'booking' })),
    ...activeRequests.map(toAdminRentalRequestView),
  ].sort((left, right) => {
    const leftTime = Date.parse(left.createdAt || '')
    const rightTime = Date.parse(right.createdAt || '')
    const leftHasDate = Number.isFinite(leftTime)
    const rightHasDate = Number.isFinite(rightTime)
    if (leftHasDate !== rightHasDate) return leftHasDate ? -1 : 1
    if (leftHasDate && leftTime !== rightTime) return rightTime - leftTime
    return Number(right.id) - Number(left.id)
      || String(left.recordType).localeCompare(String(right.recordType))
  })
}

export const adminWorkflowSections = [
  'All',
  'New Requests',
  'Awaiting Customer Confirmation',
  'Awaiting Payment',
  'Confirmed / Paid',
  'Delivery & Active Rentals',
  'Returns & Completed',
  'Closed',
]

export function getAdminQuotationTotal(record, quotations) {
  const matches = quotations
    .filter((quotation) => record.recordType === 'booking'
      ? Number(quotation.booking_id) === Number(record.id)
      : Number(quotation.rental_request_id) === Number(record.id))
    .sort((left, right) => Date.parse(right.updated_at || '') - Date.parse(left.updated_at || ''))
  const quotationTotal = Number(matches[0]?.total_amount)
  if (Number.isFinite(quotationTotal)) return quotationTotal
  if (record.recordType === 'booking' && Number.isFinite(Number(record.totalPrice))) {
    return Number(record.totalPrice)
  }
  return null
}

export function getAdminPaymentSummary(record, payments, available = true, demoPaymentCompleted = false) {
  if (record.recordType === 'rental_request') return 'No Booking or payment yet'
  if (!available) {
    return demoPaymentCompleted
      ? 'DEMO COMPLETED · NOT VERIFIED; payment records unavailable'
      : 'Payment status unavailable'
  }

  const bookingPayments = payments.filter(
    (payment) => Number(payment.booking_id) === Number(record.id),
  )
  const paidTotal = bookingPayments
    .filter((payment) => payment.payment_status === 'paid')
    .reduce((total, payment) => total + Number(payment.amount || 0), 0)
  const pending = bookingPayments.some((payment) => payment.payment_status === 'pending')
  const failed = bookingPayments.some((payment) => payment.payment_status === 'failed')
  const total = Number(record.totalPrice)
  const balance = Number.isFinite(total) ? Math.max(total - paidTotal, 0) : null

  if (balance !== null && total > 0 && balance === 0) return 'PAID · RECORDED'
  if (demoPaymentCompleted) {
    return paidTotal > 0
      ? `DEMO COMPLETED · NOT VERIFIED; ${formatAdminBookingAmount(paidTotal)} recorded`
      : 'DEMO COMPLETED · NOT VERIFIED'
  }
  if (paidTotal > 0 && balance !== null) {
    return `Partially paid · ${formatAdminBookingAmount(balance)} due`
  }
  if (pending) return 'Pending verification'
  if (bookingPayments.some((payment) => payment.payment_status === 'refunded')) {
    return 'Refunded · balance not settled'
  }
  if (failed) return 'Payment failed'
  return 'PAYMENT PENDING'
}

export function getAdminWorkflowSection(record, payments, mobilizations, paymentDataAvailable = true) {
  const status = String(record.requestStatus || record.status || '').toLowerCase()
  if (status === 'cancellation requested') return 'New Requests'
  if (['rejected', 'declined', 'closed', 'cancelled'].includes(status)) {
    return 'Closed'
  }
  if (record.recordType === 'rental_request') {
    return status === 'quotation_sent'
      ? 'Awaiting Customer Confirmation'
      : 'New Requests'
  }

  if (status === 'completed') return 'Returns & Completed'
  if (status === 'active') return 'Delivery & Active Rentals'
  if (status === 'pending') return 'New Requests'

  const mobilization = mobilizations.find(
    (item) => Number(item.booking_id) === Number(record.id),
  )
  if (['return_scheduled', 'collected', 'returned'].includes(mobilization?.status)) {
    return 'Returns & Completed'
  }
  if (mobilization || ['dispatched', 'delivered'].includes(mobilization?.status)) {
    return 'Delivery & Active Rentals'
  }

  if (record.customerConfirmationRequired && !record.customerConfirmedAt) {
    return 'Awaiting Customer Confirmation'
  }
  if (!paymentDataAvailable) return 'All'

  const paidTotal = payments
    .filter((payment) => Number(payment.booking_id) === Number(record.id)
      && payment.payment_status === 'paid')
    .reduce((total, payment) => total + Number(payment.amount || 0), 0)
  const bookingTotal = Number(record.totalPrice)
  return bookingTotal > 0 && paidTotal >= bookingTotal
    ? 'Confirmed / Paid'
    : 'Awaiting Payment'
}

export function getAdminBookingStatusCounts(records) {
  return records.reduce((counts, record) => {
    counts.all += 1
    const statusKey = record.status.toLowerCase().replaceAll(' ', '_')
    if (Object.hasOwn(counts, statusKey)) counts[statusKey] += 1
    return counts
  }, {
    all: 0,
    pending: 0,
    in_review: 0,
    approved: 0,
    quotation_sent: 0,
    active: 0,
    cancellation_requested: 0,
    completed: 0,
    cancelled: 0,
    rejected: 0,
    confirmed: 0,
    closed: 0,
    declined: 0,
  })
}

export function getAdminWorkflowCounts(records, payments, mobilizations, paymentDataAvailable = true) {
  return adminWorkflowSections.slice(1).reduce((counts, section) => {
    counts[section] = records.filter((record) => (
      getAdminWorkflowSection(record, payments, mobilizations, paymentDataAvailable) === section
    )).length
    return counts
  }, {})
}

export function filterAdminBookingRecords(
  records,
  filter,
  query,
  payments = [],
  mobilizations = [],
  paymentDataAvailable = true,
) {
  const normalized = query.trim().toLowerCase()
  return records.filter((record) => {
    const matchesStatus = filter === 'All'
      || (adminWorkflowSections.includes(filter)
        ? getAdminWorkflowSection(record, payments, mobilizations, paymentDataAvailable) === filter
        : record.status === filter)
    const matchesSearch = !normalized || [
      record.displayId,
      record.recordType === 'rental_request' ? 'rental request' : 'booking',
      record.customer,
      record.customerEmail,
      record.equipmentName,
    ].some((value) => String(value || '').toLowerCase().includes(normalized))
    return matchesStatus && matchesSearch
  })
}

export function getLatestAdminBookingRecords(
  records,
  filter,
  query,
  payments = [],
  mobilizations = [],
  paymentDataAvailable = true,
) {
  return filterAdminBookingRecords(
    records,
    filter,
    query,
    payments,
    mobilizations,
    paymentDataAvailable,
  ).slice(0, 5)
}

export function getAdminRecordNavigation(record) {
  if (record.recordType === 'booking') {
    return { type: 'booking-details', bookingId: record.id }
  }
  return {
    type: 'rental-request-details',
    requestId: record.id,
  }
}

export function getRequestedAdminBookingId(search) {
  const value = new URLSearchParams(search).get('bookingId')
  const bookingId = Number(value)
  return Number.isInteger(bookingId) && bookingId > 0 ? bookingId : null
}

export function getRequestedAdminRentalRequestId(search) {
  const value = new URLSearchParams(search).get('requestId')
  const requestId = Number(value)
  return Number.isInteger(requestId) && requestId > 0 ? requestId : null
}

export function formatAdminBookingDate(value, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-US', options).format(new Date(`${value}T12:00:00`))
}

export function getAdminBookingApprovalPresentation(booking) {
  const confirmationDate = booking.customerConfirmedAt
    ? formatAdminBookingDate(booking.customerConfirmedAt.slice(0, 10))
    : null
  const confirmationLabel = confirmationDate
    ? `Confirmed ${confirmationDate}`
    : booking.customerConfirmationRequired
      ? 'Awaiting customer confirmation'
      : 'Not required'

  if (booking.status !== 'Approved') {
    return {
      heading: 'Booking Status / Approval',
      message: 'Review customer documents and the quotation response before approval.',
      confirmationLabel,
    }
  }

  if (confirmationDate) {
    return {
      heading: 'Booking Status',
      message: 'Booking approved. Customer confirmation received. Continue with delivery and return operations through Mobilization & Return.',
      confirmationLabel,
    }
  }

  return {
    heading: 'Booking Status',
    message: booking.customerConfirmationRequired
      ? 'Booking approved. Awaiting customer confirmation. Continue with delivery and return operations through Mobilization & Return.'
      : 'Booking approved. Customer confirmation is not required. Continue with delivery and return operations through Mobilization & Return.',
    confirmationLabel,
  }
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

export function toEstimatedDeliveryDateInput(value) {
  if (!value) return ''
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const date = new Date(value)
  if (!Number.isFinite(date.getTime())) return ''
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

export function estimatedDeliveryDateToIso(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null
  const date = new Date(`${value}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return null
  return date.toISOString()
}
