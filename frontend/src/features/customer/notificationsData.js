const notificationStorageKey = 'mechvo-customer-notification-read-state'
export const notificationChangeEvent = 'mechvo-notifications-changed'

export const sampleNotifications = [
  {
    id: 'booking-submitted-7904',
    category: 'bookings',
    kind: 'Request Submitted',
    icon: 'assignment_turned_in',
    title: 'Booking Request Submitted: Tadano GR-1000XL Crane',
    message: 'Your request MCV-BK-7904 was sent for review. The rental dates and delivery details are available in My Bookings.',
    occurredAt: '2026-11-22T09:10:00',
    read: false,
    actionLabel: 'View Booking',
    actionHref: '/customer/my-bookings',
  },
  {
    id: 'booking-approved-7891',
    category: 'bookings',
    kind: 'Booking Approved',
    icon: 'task_alt',
    title: 'Booking Approved: Caterpillar 320 Excavator',
    message: 'Booking MCV-BK-7891 has been approved. Your rental schedule is ready to review.',
    occurredAt: '2026-11-21T14:30:00',
    read: false,
    actionLabel: 'View Booking',
    actionHref: '/customer/my-bookings',
  },
  {
    id: 'booking-rejected-8117',
    category: 'bookings',
    kind: 'Booking Update',
    icon: 'event_busy',
    title: 'Booking Rejected: Volvo L150H dates unavailable',
    message: 'The requested Volvo L150H dates could not be confirmed. Review the booking details to choose another date range.',
    occurredAt: '2026-11-20T10:15:00',
    read: true,
    actionLabel: 'Review Booking',
    actionHref: '/customer/my-bookings',
  },
  {
    id: 'delivery-reminder-cat-d6t',
    category: 'reminders',
    kind: 'Delivery Reminder',
    icon: 'local_shipping',
    title: 'Equipment Delivery Scheduled: CAT D6T Dozer',
    message: 'Delivery is planned for tomorrow morning at West Industrial Park, Gate 4. Please make sure the staging area is clear.',
    occurredAt: '2026-11-22T08:15:00',
    read: false,
    actionLabel: 'View Booking',
    actionHref: '/customer/my-bookings',
  },
  {
    id: 'return-reminder-bobcat',
    category: 'reminders',
    kind: 'Return Reminder',
    icon: 'update',
    title: 'Upcoming Return Date: Bobcat T770 Compact Track Loader',
    message: 'Your rental is scheduled to end tomorrow at 5:00 PM. Prepare the machine for pickup or review your booking if you need more time.',
    occurredAt: '2026-11-22T07:00:00',
    read: false,
    actionLabel: 'View Booking',
    actionHref: '/customer/my-bookings',
  },
  {
    id: 'payment-due-invoice-089',
    category: 'payments',
    kind: 'Payment Due',
    icon: 'request_quote',
    title: 'Payment Reminder: Invoice #INV-2025-089 Due Soon',
    message: 'A sample payment of $1,450.00 is due November 28. Open Payments to review your invoice information.',
    occurredAt: '2026-11-21T16:45:00',
    read: false,
    actionLabel: 'View Payments',
    actionHref: '/customer/payments',
  },
  {
    id: 'rental-update-driver',
    category: 'bookings',
    kind: 'Rental Update',
    icon: 'edit_note',
    title: 'Rental Update: Delivery driver assigned',
    message: 'A sample dispatch update is available for your Komatsu excavator rental. Check your booking for the latest details.',
    occurredAt: '2026-11-20T11:20:00',
    read: true,
    actionLabel: 'View Booking',
    actionHref: '/customer/my-bookings',
  },
  {
    id: 'payment-receipt-084',
    category: 'payments',
    kind: 'Payment Update',
    icon: 'payments',
    title: 'Payment Received: Sample invoice settled',
    message: 'A sample payment confirmation is ready to view. This notification is demonstration data only.',
    occurredAt: '2026-11-18T11:20:00',
    read: true,
    actionLabel: 'View Payments',
    actionHref: '/customer/payments',
  },
]

function readStoredState() {
  try {
    const stored = JSON.parse(window.localStorage.getItem(notificationStorageKey) || '{}')
    return stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}
  } catch {
    return {}
  }
}

export function readNotifications() {
  const readState = readStoredState()
  return sampleNotifications.map((notification) => ({
    ...notification,
    read: typeof readState[notification.id] === 'boolean' ? readState[notification.id] : notification.read,
  }))
}

export function saveNotificationReadState(notifications) {
  const readState = Object.fromEntries(notifications.map(({ id, read }) => [id, read]))
  try {
    window.localStorage.setItem(notificationStorageKey, JSON.stringify(readState))
  } catch {
    // State still works for the current page if browser storage is unavailable.
  }
  window.dispatchEvent(new Event(notificationChangeEvent))
}

export function getUnreadNotificationCount() {
  return readNotifications().filter((notification) => !notification.read).length
}
