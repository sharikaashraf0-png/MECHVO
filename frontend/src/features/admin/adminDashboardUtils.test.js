import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatDashboardMoney,
  getDashboardEquipmentMix,
  getDashboardEquipmentStatuses,
  getDashboardMetricCards,
  getDashboardPaymentRows,
  getDashboardRecentRequests,
  getDashboardRevenueOverview,
  getDashboardRevenueChart,
  loadAdminDashboard,
  toDashboardBooking,
  toDashboardRentalRequest,
} from './adminDashboardUtils.js'

const dashboardData = {
  equipment_counts: { available: 2, rented: 1, maintenance: 1, unavailable: 0 },
  customer_count: 7,
  booking_counts: { pending: 3, approved: 1, active: 2, completed: 4 },
  booking_value_total: '400.00',
  completed_transaction_count: 2,
  payment_statuses: {
    paid: { count: 2, amount: '320.00' },
    pending: { count: 1, amount: '50.00' },
    failed: { count: 1, amount: '20.00' },
    refunded: { count: 1, amount: '30.00' },
  },
  recent_bookings: [
    {
      id: 8,
      customer_name: 'Customer One',
      equipment_name: 'Excavator',
      start_date: '2026-12-03',
      end_date: '2026-12-06',
      total_amount: '375.00',
      booking_status: 'pending',
      created_at: '2026-12-02T10:00:00Z',
    },
  ],
  recent_rental_requests: [],
  revenue_buckets: [
    { label: '1-5', amount: '120.00' },
    { label: '6-10', amount: '0.00' },
  ],
  equipment_revenue: [{ category: 'Excavator', amount: '120.00' }],
  maintenance_alerts: [],
  admin_notifications: [],
}

test('loads dashboard data and reports API failures without sample fallback', async () => {
  assert.equal(await loadAdminDashboard(async () => dashboardData, 'this_month'), dashboardData)
  await assert.rejects(
    loadAdminDashboard(async () => { throw new Error('Dashboard API unavailable.') }, 'today'),
    /Dashboard API unavailable/,
  )
  await assert.rejects(
    loadAdminDashboard(async () => ({ recent_bookings: [] }), 'today'),
    /expected format/,
  )
})

test('summary cards separate booking value, recorded revenue and completed transactions', () => {
  const cards = getDashboardMetricCards(dashboardData)
  assert.deepEqual(cards.map((card) => card.label), [
    'Total Equipment',
    'Customers',
    'Pending Bookings',
    'Active Rentals',
    'Available Equipment',
    'Completed Transactions',
    'Total Booking Value',
    'Recorded Revenue',
  ])
  assert.deepEqual(cards.map((card) => card.value), [4, 7, 3, 2, 2, 2, 400, 320])
  assert.equal(cards[5].detail, 'Unique bookings with recorded payments · DEMO excluded')
  assert.equal(cards[6].format, 'currency')
  assert.equal(cards[7].format, 'currency')
})

test('equipment section uses live availability, rented and maintenance counts', () => {
  assert.deepEqual(getDashboardEquipmentStatuses(dashboardData.equipment_counts).map(({ label, count }) => ({ label, count })), [
    { label: 'Available', count: 2 },
    { label: 'Rented', count: 1 },
    { label: 'Under maintenance', count: 1 },
  ])
})

test('payment status counts and amounts remain distinct', () => {
  assert.deepEqual(getDashboardPaymentRows(dashboardData.payment_statuses), [
    { key: 'paid', label: 'Paid', count: 2, amount: 320 },
    { key: 'pending', label: 'Pending', count: 1, amount: 50 },
    { key: 'failed', label: 'Failed', count: 1, amount: 20 },
    { key: 'refunded', label: 'Refunded', count: 1, amount: 30 },
  ])
  assert.equal(formatDashboardMoney(320), '₹320.00')
})

test('revenue overview keeps this-month collections separate from all-time paid amount', () => {
  assert.deepEqual(getDashboardRevenueOverview(dashboardData), {
    thisMonth: 0,
    paidRecords: 2,
    allTimePaidAmount: 320,
  })
  assert.deepEqual(getDashboardRevenueOverview({ ...dashboardData, collected_total: '120.00' }), {
    thisMonth: 120,
    paidRecords: 2,
    allTimePaidAmount: 320,
  })
})

test('revenue chart uses selected-period amounts and an actual dataset scale', () => {
  assert.deepEqual(getDashboardRevenueChart(dashboardData.revenue_buckets).bars, [
    { label: '1-5', amount: 120, height: 100 },
    { label: '6-10', amount: 0, height: 0 },
  ])
  assert.equal(getDashboardRevenueChart([{ label: 'Mon', amount: '0.00' }]).bars[0].height, 0)
  assert.equal(getDashboardRevenueChart([{ label: 'Mon', amount: '10000.00' }]).axis[0], '₹10k')
})

test('equipment revenue mix is calculated from returned paid-payment totals', () => {
  const mix = getDashboardEquipmentMix([
    { category: 'Excavator', amount: '120.00' },
    { category: 'Loader', amount: '80.00' },
  ])
  assert.equal(mix.total, 200)
  assert.deepEqual(mix.categories.map(({ category, share }) => ({ category, share })), [
    { category: 'Excavator', share: 60 },
    { category: 'Loader', share: 40 },
  ])
  assert.match(mix.background, /^conic-gradient\(/)
})

test('recent booking rows use backend identity, names, dates, status and amount', () => {
  const booking = toDashboardBooking(dashboardData.recent_bookings[0])
  assert.equal(booking.bookingCode, 'BK-8')
  assert.equal(booking.customer_name, 'Customer One')
  assert.equal(booking.equipment_name, 'Excavator')
  assert.equal(booking.dates, 'Dec 3, 2026 – Dec 6, 2026')
  assert.equal(booking.statusLabel, 'Pending')
  assert.equal(booking.total_amount, '375.00')
  assert.equal(booking.recordTypeLabel, 'Booking')
})

test('quotation-sent rental requests show that customer confirmation is pending', () => {
  const request = toDashboardRentalRequest({
    id: 25,
    customer_name: 'Request Customer',
    equipment_name: 'Motor Grader',
    start_date: '2026-12-05',
    end_date: '2026-12-08',
    status: 'quotation_sent',
    created_at: '2026-12-20T15:00:00Z',
  })

  assert.equal(request.statusLabel, 'Awaiting Customer Confirmation')
  assert.equal(request.tone, 'pending')
})

test('recent dashboard requests merge records by creation time and link to existing workflows', () => {
  const recent = getDashboardRecentRequests(
    [
      { id: 8, customer_name: 'Booking Customer', equipment_name: 'Excavator', start_date: '2026-12-03', end_date: '2026-12-06', booking_status: 'pending', created_at: '2026-12-20T14:00:00Z' },
      { id: 9, customer_name: 'Another Customer', equipment_name: 'Loader', start_date: '2026-12-04', end_date: '2026-12-07', booking_status: 'approved', created_at: '2026-12-20T10:00:00Z' },
    ],
    [
      { id: 23, customer_name: 'Request Customer', equipment_name: 'Motor Grader', start_date: '2026-12-05', end_date: '2026-12-08', status: 'in_review', created_at: '2026-12-20T15:00:00Z' },
      { id: 24, customer_name: 'Older Customer', equipment_name: 'Bulldozer', start_date: '2026-12-06', end_date: '2026-12-09', status: 'approved', created_at: '2026-12-19T15:00:00Z' },
    ],
  )

  assert.deepEqual(recent.map(({ displayId }) => displayId), ['RR-23', 'BK-8', 'BK-9', 'RR-24'])
  assert.equal(recent[0].customer_name, 'Request Customer')
  assert.equal(recent[0].equipment_name, 'Motor Grader')
  assert.equal(recent[0].dates, 'Dec 5, 2026 – Dec 8, 2026')
  assert.equal(recent[0].statusLabel, 'In Review')
  assert.equal(recent[0].recordTypeLabel, 'Rental Request')
  assert.equal(recent[0].href, '/admin/rental-listings')
  assert.equal(recent[1].statusLabel, 'Pending')
  assert.equal(recent[1].href, '/admin/bookings')
})

test('linked rental requests are represented once through their booking relationship', () => {
  const recent = getDashboardRecentRequests(
    [
      {
        id: 19,
        rental_request_id: 7,
        customer_name: 'Customer',
        equipment_name: 'Concrete cut-off saw',
        start_date: '2026-12-21',
        end_date: '2026-12-26',
        booking_status: 'approved',
        created_at: '2026-12-20T22:38:20Z',
      },
    ],
    [
      {
        id: 7,
        customer_name: 'Customer',
        equipment_name: 'Concrete cut-off saw',
        start_date: '2026-12-21',
        end_date: '2026-12-26',
        status: 'confirmed',
        created_at: '2026-12-20T22:33:36Z',
      },
    ],
  )

  assert.equal(recent.length, 1)
  assert.equal(recent[0].displayId, 'BK-19')
  assert.equal(recent[0].relatedRequestId, 7)
  assert.equal(recent[0].relatedRequestHref, '/admin/bookings?requestId=7')
})

test('recent dashboard requests show at most five records and handle empty results', () => {
  const bookings = Array.from({ length: 4 }, (_, index) => ({
    id: index + 1,
    customer_name: 'Customer',
    equipment_name: 'Excavator',
    start_date: '2026-12-03',
    end_date: '2026-12-06',
    booking_status: 'pending',
    created_at: `2026-12-${String(20 - index).padStart(2, '0')}T10:00:00Z`,
  }))
  const rentalRequests = [
    { id: 23, customer_name: 'Request Customer', equipment_name: 'Motor Grader', start_date: '2026-12-05', end_date: '2026-12-08', status: 'pending', created_at: '2026-12-21T10:00:00Z' },
    { id: 24, customer_name: 'Older Customer', equipment_name: 'Bulldozer', start_date: '2026-12-06', end_date: '2026-12-09', status: 'approved', created_at: '2026-12-16T10:00:00Z' },
  ]

  assert.deepEqual(
    getDashboardRecentRequests(bookings, rentalRequests).map(({ displayId }) => displayId),
    ['RR-23', 'BK-1', 'BK-2', 'BK-3', 'BK-4'],
  )
  assert.deepEqual(getDashboardRecentRequests([], []), [])
})
