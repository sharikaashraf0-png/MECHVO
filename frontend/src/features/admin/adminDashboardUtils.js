const paymentStatuses = [
  ['paid', 'Paid'],
  ['pending', 'Pending'],
  ['failed', 'Failed'],
  ['refunded', 'Refunded'],
]

const equipmentColors = ['#182337', '#ff962f', '#a95800', '#aebbd2', '#5274b4', '#278653']

export async function loadAdminDashboard(fetchDashboard, period) {
  const data = await fetchDashboard(period)
  if (
    !data
    || !data.equipment_counts
    || !data.booking_counts
    || !Number.isFinite(Number(data.booking_value_total))
    || !Number.isInteger(Number(data.completed_transaction_count))
    || !data.payment_statuses
    || !Array.isArray(data.recent_bookings)
    || !Array.isArray(data.recent_rental_requests)
    || !Array.isArray(data.revenue_buckets)
    || !Array.isArray(data.equipment_revenue)
    || !Array.isArray(data.maintenance_alerts)
    || !Array.isArray(data.admin_notifications)
  ) {
    throw new Error('The dashboard response was not in the expected format.')
  }
  return data
}

export function formatDashboardMoney(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0))
}

export function getDashboardMetricCards(data) {
  const equipment = data.equipment_counts
  const bookings = data.booking_counts
  return [
    { label: 'Total Equipment', value: Object.values(equipment).reduce((sum, count) => sum + Number(count), 0), icon: 'precision_manufacturing' },
    { label: 'Customers', value: data.customer_count, icon: 'groups' },
    { label: 'Pending Bookings', value: bookings.pending || 0, icon: 'pending_actions' },
    { label: 'Active Rentals', value: bookings.active || 0, icon: 'contract' },
    { label: 'Available Equipment', value: equipment.available || 0, icon: 'task_alt' },
    {
      label: 'Completed Transactions',
      value: data.completed_transaction_count,
      detail: 'Unique bookings with recorded payments · DEMO excluded',
      icon: 'receipt_long',
    },
    {
      label: 'Total Booking Value',
      value: Number(data.booking_value_total || 0),
      detail: 'Approved, active and completed bookings',
      format: 'currency',
      icon: 'request_quote',
    },
    {
      label: 'Recorded Revenue',
      value: Number(data.payment_statuses.paid?.amount || 0),
      detail: 'Server-side paid payment records only',
      format: 'currency',
      icon: 'payments',
    },
  ]
}

export function getDashboardEquipmentStatuses(equipment) {
  return [
    { key: 'available', label: 'Available', count: Number(equipment.available || 0), icon: 'task_alt' },
    { key: 'rented', label: 'Rented', count: Number(equipment.rented || 0), icon: 'local_shipping' },
    { key: 'maintenance', label: 'Under maintenance', count: Number(equipment.maintenance || 0), icon: 'build' },
  ]
}

export function getDashboardRevenueOverview(data) {
  return {
    thisMonth: Number(data.collected_total || 0),
    paidRecords: Number(data.payment_statuses.paid?.count || 0),
    allTimePaidAmount: Number(data.payment_statuses.paid?.amount || 0),
  }
}

export function getDashboardRevenueChart(buckets) {
  const amounts = buckets.map((bucket) => Number(bucket.amount || 0))
  const maximum = Math.max(...amounts, 0)
  return {
    maximum,
    bars: buckets.map((bucket, index) => ({
      label: bucket.label,
      amount: amounts[index],
      height: maximum > 0 ? (amounts[index] / maximum) * 100 : 0,
    })),
    axis: [1, 0.75, 0.5, 0.25, 0].map((fraction) => formatCompactMoney(maximum * fraction)),
  }
}

function formatCompactMoney(value) {
  const amount = Number(value || 0)
  if (amount >= 1000000) return `₹${(amount / 1000000).toFixed(1)}m`
  if (amount >= 1000) return `₹${(amount / 1000).toFixed(amount >= 10000 ? 0 : 1)}k`
  return formatDashboardMoney(amount)
}

export function getDashboardEquipmentMix(records) {
  const total = records.reduce((sum, item) => sum + Number(item.amount || 0), 0)
  const categories = records.map((item, index) => ({
    category: item.category,
    amount: Number(item.amount || 0),
    share: total > 0 ? (Number(item.amount || 0) / total) * 100 : 0,
    color: equipmentColors[index % equipmentColors.length],
  }))
  let end = 0
  const stops = categories.map((item) => {
    const start = end
    end += item.share
    return `${item.color} ${start}% ${end}%`
  })
  return {
    total,
    categories,
    background: total > 0
      ? `conic-gradient(${stops.join(', ')})`
      : 'conic-gradient(#e7ebf1 0% 100%)',
  }
}

export function getDashboardPaymentRows(statuses) {
  return paymentStatuses.map(([key, label]) => ({
    key,
    label,
    count: Number(statuses[key]?.count || 0),
    amount: Number(statuses[key]?.amount || 0),
  }))
}

export function toDashboardBooking(record) {
  const labels = {
    pending: 'Pending',
    approved: 'Approved',
    rejected: 'Rejected',
    active: 'Active',
    completed: 'Completed',
    cancellation_requested: 'Cancellation Requested',
    cancelled: 'Cancelled',
  }
  const tones = {
    pending: 'pending',
    approved: 'active',
    active: 'active',
    cancellation_requested: 'transit',
    rejected: 'complete',
    completed: 'complete',
    cancelled: 'complete',
  }
  return {
    ...record,
    recordType: 'booking',
    recordTypeLabel: 'Booking',
    relatedRequestId: record.rental_request_id || null,
    relatedRequestHref: record.rental_request_id
      ? `/admin/bookings?requestId=${encodeURIComponent(record.rental_request_id)}`
      : null,
    bookingCode: `BK-${record.id}`,
    displayId: `BK-${record.id}`,
    href: '/admin/bookings',
    statusLabel: labels[record.booking_status] || record.booking_status,
    tone: tones[record.booking_status] || 'complete',
    dates: `${formatDate(record.start_date)} – ${formatDate(record.end_date)}`,
  }
}

export function toDashboardRentalRequest(record) {
  const labels = {
    pending: 'Pending',
    in_review: 'In Review',
    approved: 'Approved',
    quotation_sent: 'Awaiting Customer Confirmation',
    rejected: 'Rejected',
    confirmed: 'Confirmed',
    closed: 'Closed',
    declined: 'Declined',
    cancelled: 'Cancelled',
  }
  const tones = {
    pending: 'pending',
    in_review: 'pending',
    approved: 'active',
    quotation_sent: 'pending',
    rejected: 'complete',
    confirmed: 'complete',
    closed: 'complete',
    declined: 'complete',
    cancelled: 'complete',
  }
  return {
    ...record,
    recordType: 'rental_request',
    recordTypeLabel: 'Rental Request',
    displayId: `RR-${record.id}`,
    href: '/admin/rental-listings',
    statusLabel: labels[record.status] || record.status,
    tone: tones[record.status] || 'complete',
    dates: `${formatDate(record.start_date)} – ${formatDate(record.end_date)}`,
  }
}

export function getDashboardRecentRequests(bookings, rentalRequests) {
  const linkedRequestIds = new Set(
    bookings
      .map((booking) => Number(booking.rental_request_id))
      .filter((requestId) => Number.isInteger(requestId) && requestId > 0),
  )
  return [
    ...bookings.map(toDashboardBooking),
    ...rentalRequests
      .filter((request) => !linkedRequestIds.has(Number(request.id)))
      .map(toDashboardRentalRequest),
  ]
    .sort((left, right) => (
      new Date(right.created_at).getTime() - new Date(left.created_at).getTime()
      || right.id - left.id
    ))
    .slice(0, 5)
}

export function formatDate(value) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${value}T12:00:00Z`))
}

export function formatNotificationTime(value) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(value))
}
