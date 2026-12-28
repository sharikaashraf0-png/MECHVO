import { getCustomerRentalDetailsHref } from './customerRentalRequests.js'

export const notificationFilters = [
  { value: 'all', label: 'All' },
  { value: 'bookings', label: 'Bookings' },
  { value: 'reminders', label: 'Reminders' },
]

const reminderTypes = new Set([
  'delivery_reminder',
  'rental_start_reminder',
  'return_tomorrow_reminder',
  'return_due_today_reminder',
  'return_overdue_reminder',
])

export function getNotificationCategory(notificationType) {
  return reminderTypes.has(notificationType) ? 'reminders' : 'bookings'
}

export function filterNotifications(notifications, filter) {
  if (filter === 'all') return notifications
  return notifications.filter((notification) => (
    getNotificationCategory(notification.notificationType) === filter
  ))
}

export function getNotificationFilterCounts(notifications) {
  return Object.fromEntries(notificationFilters.map(({ value }) => [
    value,
    filterNotifications(notifications, value).length,
  ]))
}

export function runNotificationReadOnce(notificationId, requests, request) {
  const existingRequest = requests.get(notificationId)
  if (existingRequest) return existingRequest

  const pendingRequest = Promise.resolve()
    .then(request)
    .finally(() => requests.delete(notificationId))
  requests.set(notificationId, pendingRequest)
  return pendingRequest
}

const notificationStatusPresentation = {
  approved: { category: 'bookings', kind: 'Booking Approved', icon: 'task_alt' },
  rejected: { category: 'bookings', kind: 'Booking Rejected', icon: 'event_busy' },
  rental_request_approved: { category: 'bookings', kind: 'Request Approved', icon: 'task_alt' },
  rental_request_rejected: { category: 'bookings', kind: 'Request Rejected', icon: 'event_busy' },
  rental_request_quotation_sent: { category: 'bookings', kind: 'Quotation Ready', icon: 'request_quote' },
  estimated_delivery_changed: { category: 'bookings', kind: 'Estimated Delivery Changed', icon: 'event_upcoming' },
  completed: { category: 'bookings', kind: 'Booking Completed', icon: 'task_alt' },
  cancellation_approved: { category: 'bookings', kind: 'Cancellation Approved', icon: 'event_available' },
  cancellation_rejected: { category: 'bookings', kind: 'Cancellation Request Declined', icon: 'event_busy' },
  delivery_reminder: { category: 'reminders', kind: 'Upcoming Delivery', icon: 'local_shipping' },
  rental_start_reminder: { category: 'reminders', kind: 'Rental Starting', icon: 'event_upcoming' },
  return_tomorrow_reminder: { category: 'reminders', kind: 'Upcoming Return', icon: 'assignment_return' },
  return_due_today_reminder: { category: 'reminders', kind: 'Return Due Today', icon: 'assignment_return' },
  return_overdue_reminder: { category: 'reminders', kind: 'Overdue Return', icon: 'warning' },
}

export function toNotificationView(record) {
  const presentation = notificationStatusPresentation[record.booking_status]
  if (!presentation) {
    throw new Error(`Unsupported booking notification status: ${record.booking_status}`)
  }

  return {
    id: record.id,
    bookingId: record.booking_id,
    rentalRequestId: record.rental_request_id,
    notificationType: record.booking_status,
    category: getNotificationCategory(record.booking_status),
    kind: presentation.kind,
    icon: presentation.icon,
    title: record.title,
    message: record.message,
    occurredAt: record.created_at,
    read: record.is_read,
    actionLabel: record.rental_request_id ? 'View Request' : 'View Booking',
    actionHref: record.rental_request_id
      ? getCustomerRentalDetailsHref({ recordType: 'request', requestId: record.rental_request_id })
      : record.booking_id ? getCustomerRentalDetailsHref({ id: record.booking_id }) : '/customer/my-bookings',
  }
}
