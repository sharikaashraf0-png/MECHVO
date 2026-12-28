import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterNotifications,
  getNotificationFilterCounts,
  notificationFilters,
  runNotificationReadOnce,
  toNotificationView,
} from './notificationUtils.js'

test('shares a pending read request for repeated notification clicks', async () => {
  const requests = new Map()
  let resolveRead
  let requestCount = 0
  const request = () => {
    requestCount += 1
    return new Promise((resolve) => { resolveRead = resolve })
  }

  const firstClick = runNotificationReadOnce(42, requests, request)
  const secondClick = runNotificationReadOnce(42, requests, request)
  assert.equal(secondClick, firstClick)
  assert.equal(requestCount, 0)

  await Promise.resolve()
  assert.equal(requestCount, 1)
  resolveRead({ id: 42, is_read: true })
  await Promise.all([firstClick, secondClick])
  assert.equal(requests.has(42), false)
})

test('maps each backend notification status to a booking update', () => {
  const statuses = [
    ['approved', 'Booking Approved'],
    ['rejected', 'Booking Rejected'],
    ['completed', 'Booking Completed'],
    ['cancellation_approved', 'Cancellation Approved'],
    ['cancellation_rejected', 'Cancellation Request Declined'],
  ]

  for (const [booking_status, kind] of statuses) {
    const view = toNotificationView({
      id: 1,
      booking_id: 12,
      booking_status,
      title: 'Status changed',
      message: 'A booking status changed.',
      created_at: '2026-12-01T00:00:00Z',
      is_read: false,
    })

    assert.equal(view.category, 'bookings')
    assert.equal(view.kind, kind)
    assert.equal(view.actionHref, '/customer/my-bookings/12')
  }
})

test('rental request approval notifications link to the request details route', () => {
  const view = toNotificationView({
    id: 5,
    booking_id: null,
    rental_request_id: 23,
    booking_status: 'rental_request_approved',
    title: 'Equipment request approved',
    message: 'Request approved.',
    created_at: '2026-12-20T00:00:00Z',
    is_read: false,
  })
  assert.equal(view.kind, 'Request Approved')
  assert.equal(view.actionHref, '/customer/my-bookings/request-23')
})

test('rental request quotation notifications link to request details with Book Now', () => {
  const view = toNotificationView({
    id: 6,
    booking_id: null,
    rental_request_id: 24,
    booking_status: 'rental_request_quotation_sent',
    title: 'Your Rental Request quotation is ready',
    message: 'Review the quotation and confirm with Book Now.',
    created_at: '2026-12-20T00:00:00Z',
    is_read: false,
  })

  assert.equal(view.kind, 'Quotation Ready')
  assert.equal(view.actionLabel, 'View Request')
  assert.equal(view.actionHref, '/customer/my-bookings/request-24')
})

test('estimated delivery changes notify the customer on the linked booking', () => {
  const view = toNotificationView({
    id: 7,
    booking_id: 38,
    rental_request_id: null,
    booking_status: 'estimated_delivery_changed',
    title: 'Estimated delivery date changed',
    message: 'Delivery is now scheduled for January 12, 2027.',
    created_at: '2027-01-10T00:00:00Z',
    is_read: false,
  })

  assert.equal(view.kind, 'Estimated Delivery Changed')
  assert.equal(view.actionLabel, 'View Booking')
  assert.equal(view.actionHref, '/customer/my-bookings/38')
})

test('maps each smart rental reminder into the existing booking notification feed', () => {
  const reminders = [
    ['delivery_reminder', 'Upcoming Delivery'],
    ['rental_start_reminder', 'Rental Starting'],
    ['return_tomorrow_reminder', 'Upcoming Return'],
    ['return_due_today_reminder', 'Return Due Today'],
    ['return_overdue_reminder', 'Overdue Return'],
  ]

  for (const [booking_status, kind] of reminders) {
    const view = toNotificationView({
      id: 2,
      booking_id: 19,
      booking_status,
      title: kind,
      message: 'Date based booking reminder.',
      created_at: '2027-02-09T00:00:00Z',
      is_read: false,
    })
    assert.equal(view.category, 'reminders')
    assert.equal(view.kind, kind)
    assert.equal(view.read, false)
    assert.equal(view.actionHref, '/customer/my-bookings/19')
  }
})

test('exposes only notification categories supported by the backend', () => {
  assert.deepEqual(notificationFilters, [
    { value: 'all', label: 'All' },
    { value: 'bookings', label: 'Bookings' },
    { value: 'reminders', label: 'Reminders' },
  ])
})

test('counts and filters booking statuses and reminder types from the API type field', () => {
  const bookingTypes = [
    'approved',
    'rejected',
    'completed',
    'cancellation_approved',
    'cancellation_rejected',
    'approved',
  ]
  const reminderTypes = [
    'delivery_reminder',
    'rental_start_reminder',
    'return_tomorrow_reminder',
    'return_due_today_reminder',
    'return_overdue_reminder',
  ]
  const notifications = [...bookingTypes, ...reminderTypes].map((booking_status, id) => (
    toNotificationView({
      id,
      booking_id: id + 1,
      booking_status,
      title: 'Same unrelated title',
      message: 'Same unrelated message',
      created_at: '2026-12-01T00:00:00Z',
      is_read: id % 2 === 0,
    })
  ))

  assert.deepEqual(getNotificationFilterCounts(notifications), {
    all: 11,
    bookings: 6,
    reminders: 5,
  })
  assert.equal(filterNotifications(notifications, 'all').length, 11)
  assert.deepEqual(
    filterNotifications(notifications, 'bookings').map((item) => item.notificationType),
    bookingTypes,
  )
  assert.deepEqual(
    filterNotifications(notifications, 'reminders').map((item) => item.notificationType),
    reminderTypes,
  )
  assert.equal(notifications.filter((item) => !item.read).length, 5)
})
