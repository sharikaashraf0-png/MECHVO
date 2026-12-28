const trackingMilestones = [
  { key: 'scheduled_dispatch_at', label: 'Scheduled dispatch', planned: true },
  { key: 'dispatched_at', label: 'Dispatched' },
  { key: 'scheduled_delivery_at', label: 'Estimated delivery', planned: true },
  { key: 'delivered_at', label: 'Delivered' },
  { key: 'scheduled_collection_at', label: 'Pickup scheduled', planned: true },
  { key: 'collected_at', label: 'Equipment collected' },
  { key: 'returned_at', label: 'Return verified' },
]

const mobilizationStatusLabels = {
  pending_dispatch: 'Pending dispatch',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  return_scheduled: 'Return scheduled',
  collected: 'Collected',
  returned: 'Returned',
  cancelled: 'Cancelled',
}

function lifecycleStages(bookingStatus, mobilization, booking) {
  const confirmed = ['approved', 'active', 'completed'].includes(bookingStatus)
  const deliveredAt = mobilization?.delivered_at || null
  const returnInspection = mobilization?.return_inspection || null
  const collectedAt = mobilization?.collected_at || null
  const scheduledCollectionAt = mobilization?.scheduled_collection_at || null
  const completed = bookingStatus === 'completed' && mobilization?.status === 'returned'
  const active = bookingStatus === 'active'

  return [
    {
      key: 'booking-confirmed',
      label: 'Booking Confirmed',
      state: confirmed ? 'complete' : 'upcoming',
      date: mobilization?.booking?.customer_confirmed_at || null,
      detail: confirmed && !mobilization?.booking?.customer_confirmed_at
        ? 'Confirmed; confirmation time not separately recorded.'
        : '',
    },
    {
      key: 'order-processing',
      label: 'Order Processing',
      state: mobilization ? 'complete' : 'upcoming',
      date: mobilization?.created_at || null,
    },
    {
      key: 'dispatched',
      label: 'Dispatched',
      state: mobilization?.dispatched_at ? 'complete' : 'upcoming',
      date: mobilization?.dispatched_at || null,
    },
    {
      key: 'out-for-delivery',
      label: 'Out for Delivery',
      state: 'unrecorded',
      detail: 'This step is not separately recorded by the current system.',
    },
    {
      key: 'delivered',
      label: 'Delivered',
      state: deliveredAt ? 'complete' : 'upcoming',
      date: deliveredAt,
    },
    {
      key: 'rental-started',
      label: 'Rental Started',
      state: deliveredAt && ['active', 'completed'].includes(bookingStatus)
        ? 'complete'
        : 'upcoming',
      date: deliveredAt && ['active', 'completed'].includes(bookingStatus)
        ? deliveredAt
        : null,
      detail: deliveredAt && ['active', 'completed'].includes(bookingStatus)
        ? 'Uses the recorded delivery verification time; no separate start timestamp is stored.'
        : '',
    },
    {
      key: 'rental-active',
      label: 'Rental Active',
      state: completed ? 'complete' : active ? 'current' : 'upcoming',
      detail: active ? 'Rental is active.' : '',
    },
    {
      key: 'return-scheduled',
      label: 'Return Scheduled',
      state: scheduledCollectionAt ? 'scheduled' : 'upcoming',
      date: scheduledCollectionAt || booking?.endDate || null,
      planned: true,
      detail: scheduledCollectionAt
        ? 'Admin scheduled pickup.'
        : booking?.endDate
          ? 'Rental end date (planned); pickup is not yet scheduled.'
          : 'No return date is scheduled.',
    },
    {
      key: 'pickup-scheduled',
      label: 'Pickup Scheduled',
      state: scheduledCollectionAt ? 'scheduled' : 'upcoming',
      date: scheduledCollectionAt,
      planned: true,
      detail: scheduledCollectionAt ? 'Admin scheduled pickup.' : 'Pickup has not been scheduled.',
    },
    {
      key: 'equipment-collected',
      label: 'Equipment Collected',
      state: collectedAt ? 'complete' : 'upcoming',
      date: collectedAt,
    },
    {
      key: 'inspection',
      label: 'Inspection',
      state: returnInspection?.result === 'pass'
        ? 'complete'
        : collectedAt
          ? 'current'
          : 'upcoming',
      date: returnInspection?.inspected_at || null,
      detail: returnInspection
        ? returnInspection.result === 'pass'
          ? 'Inspection passed.'
          : 'Issues found; rental completion is not yet allowed.'
        : collectedAt
          ? 'Inspection is required before rental completion.'
          : 'Inspection follows equipment collection.',
    },
    {
      key: 'rental-completed',
      label: 'Rental Completed',
      state: completed ? 'complete' : 'upcoming',
      date: completed ? mobilization.returned_at : null,
      detail: completed ? 'Equipment return and inspection are complete.' : '',
    },
  ]
}

export function getBookingTrackingTimeline(bookingStatus, mobilization, booking = null) {
  const updates = trackingMilestones
    .filter(({ key }) => mobilization?.[key])
    .map(({ key, label, planned }) => ({
      key,
      label,
      date: mobilization[key],
      planned: Boolean(planned),
    }))

  return {
    statusLabel: mobilization
      ? mobilizationStatusLabels[mobilization.status] || mobilization.status
      : null,
    updates,
    stages: lifecycleStages(bookingStatus, mobilization, booking),
    message: mobilization
      ? ''
      : 'Operational updates will appear after Admin creates a mobilization record.',
  }
}

export function shouldShowBookingTracking(booking, paymentAction, demoPaymentCompleted) {
  const statusAllowsPayment = ['approved', 'active', 'completed'].includes(booking?.status)
    && (!booking.customerConfirmationRequired || Boolean(booking.customerConfirmedAt))
  return statusAllowsPayment
    && (Boolean(demoPaymentCompleted) || Boolean(paymentAction?.paymentComplete))
}
