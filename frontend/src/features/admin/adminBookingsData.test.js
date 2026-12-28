import assert from 'node:assert/strict'
import test from 'node:test'

import {
  estimatedDeliveryDateToIso,
  formatAdminBookingAmount,
  formatEstimatedDeliveryDate,
  filterAdminBookingRecords,
  getAdminPaymentSummary,
  getAdminQuotationTotal,
  getAdminBookingApprovalPresentation,
  getRentalRequestApprovalError,
  getRentalRequestDecisionError,
  getRentalRequestReviewPanel,
  getRentalRequestQuotationError,
  getAdminBookingRecords,
  getAdminBookingStatusCounts,
  getAdminWorkflowCounts,
  getAdminWorkflowSection,
  getLatestAdminBookingRecords,
  getAdminRecordNavigation,
  getRequestedAdminBookingId,
  getRequestedAdminRentalRequestId,
  toAdminRentalRequestView,
  toEstimatedDeliveryDateInput,
} from './adminBookingsData.js'

test('formats Admin booking rates and estimates as INR with two decimal places', () => {
  assert.equal(formatAdminBookingAmount(1500), '₹1,500.00')
  assert.equal(formatAdminBookingAmount(9000), '₹9,000.00')
})

test('approved bookings show read-only confirmation details while pending bookings retain review instructions', () => {
  const approved = getAdminBookingApprovalPresentation({
    status: 'Approved',
    customerConfirmationRequired: true,
    customerConfirmedAt: '2026-12-20T22:33:36+05:30',
  })
  assert.equal(approved.heading, 'Booking Status')
  assert.equal(
    approved.message,
    'Booking approved. Customer confirmation received. Continue with delivery and return operations through Mobilization & Return.',
  )
  assert.equal(approved.confirmationLabel, 'Confirmed Dec 20, 2026')

  const pending = getAdminBookingApprovalPresentation({
    status: 'Pending',
    customerConfirmationRequired: true,
    customerConfirmedAt: null,
  })
  assert.equal(pending.heading, 'Booking Status / Approval')
  assert.equal(
    pending.message,
    'Review customer documents and the quotation response before approval.',
  )
  assert.equal(pending.confirmationLabel, 'Awaiting customer confirmation')
})

test('approved bookings awaiting confirmation do not claim customer confirmation', () => {
  const presentation = getAdminBookingApprovalPresentation({
    status: 'Approved',
    customerConfirmationRequired: true,
    customerConfirmedAt: null,
  })
  assert.match(presentation.message, /Awaiting customer confirmation/)
  assert.doesNotMatch(presentation.message, /Customer confirmation received/)
})

test('uses a safe INR zero for invalid booking amounts', () => {
  assert.equal(formatAdminBookingAmount('not-a-number'), '₹0.00')
})

test('requires complete request details and a review reason before a decision', () => {
  const request = {
    customer: 'Aryan',
    customerEmail: 'aryan@example.com',
    equipmentName: 'Motor Grader',
    category: 'Earthmoving',
    startDate: '2027-01-10',
    endDate: '2027-01-15',
  }
  assert.equal(getRentalRequestDecisionError(request, 'Approved after review.'), '')
  assert.match(getRentalRequestDecisionError(request, ''), /reason/)
  assert.match(
    getRentalRequestDecisionError({ ...request, endDate: '2027-01-10' }, 'Reviewed'),
    /rental dates/,
  )
  assert.match(
    getRentalRequestDecisionError({ ...request, customerEmail: '' }, 'Reviewed'),
    /information is incomplete/,
  )
})

test('makes quotation-sent requests read-only while preserving other review states', () => {
  assert.deepEqual(getRentalRequestReviewPanel('quotation_sent'), {
    type: 'awaiting_customer_confirmation',
    message: 'Quotation sent — Awaiting customer confirmation.',
  })
  assert.equal(getRentalRequestReviewPanel('pending').type, 'decision')
  assert.equal(getRentalRequestReviewPanel('in_review').type, 'decision')
  assert.equal(getRentalRequestReviewPanel('approved').type, 'approved')
  assert.equal(getRentalRequestReviewPanel('rejected').type, 'unavailable')
})

test('validates rental-request quotation amounts and estimated delivery before sending', () => {
  const draft = {
    dailyRate: '150',
    rentalDays: 5,
    estimatedDeliveryDate: '',
    endDate: '2027-01-15',
    transportationCharge: '100',
    mobilizationCharge: '50',
    otherCharges: '25',
    discount: '20',
    notes: 'Standard rental terms',
  }
  assert.equal(getRentalRequestQuotationError(draft), '')
  assert.match(
    getRentalRequestQuotationError({ ...draft, requireEstimatedDeliveryDate: true }),
    /delivery date/,
  )
  assert.match(
    getRentalRequestQuotationError({ ...draft, estimatedDeliveryDate: '2027-01-16' }),
    /no later than the rental end date/,
  )
  assert.match(
    getRentalRequestQuotationError({ ...draft, discount: '1000' }),
    /Discount cannot exceed/,
  )
  assert.match(
    getRentalRequestQuotationError({ ...draft, dailyRate: '0' }),
    /valid daily rental rate/,
  )
})

test('requires a valid complete quotation before approving a rental request', () => {
  const request = {
    customer: 'Aryan',
    customerEmail: 'aryan@example.com',
    equipmentName: 'Motor Grader',
    category: 'Earthmoving',
    startDate: '2027-01-10',
    endDate: '2027-01-15',
    rentalDays: 5,
  }
  const quotation = {
    dailyRate: 150,
    estimatedDeliveryDate: '2027-01-12',
    transportationCharge: 100,
    mobilizationCharge: 50,
    otherCharges: 25,
    discount: 20,
    notes: 'Standard rental terms',
  }
  assert.match(getRentalRequestApprovalError(request, null), /Save a valid draft/)
  assert.equal(getRentalRequestApprovalError(request, quotation), '')
  assert.match(
    getRentalRequestApprovalError(request, { ...quotation, estimatedDeliveryDate: '2027-01-16' }),
    /no later than the rental end date/,
  )
})

test('formats and converts estimated delivery dates without a rental-date fallback', () => {
  const scheduledAt = '2027-01-01T12:00:00Z'
  assert.equal(formatEstimatedDeliveryDate(scheduledAt), 'January 1, 2027')
  assert.equal(formatEstimatedDeliveryDate('2027-01-02'), 'January 2, 2027')
  assert.equal(formatEstimatedDeliveryDate(null), 'Not scheduled yet')
  assert.equal(toEstimatedDeliveryDateInput(scheduledAt), '2027-01-01')
  assert.equal(toEstimatedDeliveryDateInput('2027-01-02'), '2027-01-02')
  assert.equal(estimatedDeliveryDateToIso('2027-01-01'), new Date('2027-01-01T12:00:00').toISOString())
  assert.equal(estimatedDeliveryDateToIso(''), null)
})

test('combines bookings and rental requests in actual creation-date order', () => {
  const bookings = [
    { id: 8, displayId: 'BK-8', createdAt: '2026-12-20T14:00:00Z', status: 'Pending', customer: 'Booking Customer' },
    { id: 9, displayId: 'BK-9', createdAt: '2026-12-20T11:00:00Z', status: 'Approved', customer: 'Another Customer' },
  ]
  const requests = [
    { id: 3, created_at: '2026-12-20T15:00:00Z', status: 'in_review', customer_name: 'Aryan', customer_email: 'aryan@example.com', customer_phone: '+1 555 0100', equipment_name: 'Motor Grader', start_date: '2026-12-22', end_date: '2026-12-25', daily_rate_at_request: '250.00' },
    { id: 4, created_at: '2026-12-19T15:00:00Z', status: 'approved', customer_name: 'Request Customer', customer_email: 'request@example.com', equipment_name: 'Bulldozer', start_date: '2026-12-23', end_date: '2026-12-26', daily_rate_at_request: null },
  ]

  const records = getAdminBookingRecords(bookings, requests)
  assert.deepEqual(records.map(({ displayId }) => displayId), [
    'RR-3', 'BK-8', 'BK-9', 'RR-4',
  ])
  assert.equal(records[0].customer, 'Aryan')
  assert.equal(records[0].customerPhone, '+1 555 0100')
  assert.equal(records[0].equipmentName, 'Motor Grader')
  assert.equal(records[0].estimatedAmount, 750)
  assert.equal(records[0].status, 'In Review')
  assert.equal(records[1].recordType, 'booking')
  assert.equal(records[3].estimatedAmount, null)
})

test('sorts records without creation dates after dated records and handles empty data', () => {
  const records = getAdminBookingRecords(
    [
      { id: 1, recordType: 'booking', createdAt: null },
      { id: 2, recordType: 'booking', createdAt: '2026-12-01T10:00:00Z' },
    ],
    [
      { id: 3, created_at: null, status: 'pending', start_date: null, end_date: null },
    ],
  )

  assert.deepEqual(records.map((record) => record.id), [2, 3, 1])
  assert.equal(getAdminBookingRecords([], []).length, 0)
})

test('hides confirmed Rental Requests when their linked Booking is in the management list', () => {
  const records = getAdminBookingRecords(
    [{ id: 8, displayId: 'BK-8', status: 'Approved', createdAt: '2027-01-03T10:00:00Z' }],
    [
      { id: 8, status: 'confirmed', created_at: '2027-01-02T10:00:00Z' },
      { id: 9, status: 'quotation_sent', created_at: '2027-01-01T10:00:00Z' },
    ],
  )

  assert.deepEqual(records.map(({ displayId }) => displayId), ['BK-8', 'RR-9'])
})

test('groups records by actionable workflow stage and uses recorded payment and mobilization data', () => {
  const bookings = [
    { id: 1, displayId: 'BK-1', status: 'Pending', totalPrice: 100 },
    { id: 2, displayId: 'BK-2', status: 'Approved', totalPrice: 100, customerConfirmationRequired: true },
    { id: 3, displayId: 'BK-3', status: 'Approved', totalPrice: 100, customerConfirmationRequired: true, customerConfirmedAt: '2027-01-01T10:00:00Z' },
    { id: 4, displayId: 'BK-4', status: 'Active', totalPrice: 100 },
    { id: 5, displayId: 'BK-5', status: 'Completed', totalPrice: 100 },
    { id: 6, displayId: 'BK-6', status: 'Cancelled', totalPrice: 100 },
    { id: 7, displayId: 'BK-7', status: 'Approved', totalPrice: 100 },
  ]
  const requests = [
    { id: 1, status: 'pending', created_at: '2027-01-01T10:00:00Z' },
    { id: 2, status: 'quotation_sent', created_at: '2027-01-01T10:00:00Z' },
    { id: 3, status: 'approved', created_at: '2027-01-01T10:00:00Z' },
  ]
  const records = getAdminBookingRecords(bookings, requests)
  const payments = [{ booking_id: 3, amount: '100.00', payment_status: 'paid' }]
  const mobilizations = [
    { booking_id: 4, status: 'delivered' },
    { booking_id: 5, status: 'returned' },
  ]

  const sectionFor = (displayId) => getAdminWorkflowSection(
    records.find((record) => record.displayId === displayId),
    payments,
    mobilizations,
  )
  assert.equal(sectionFor('BK-1'), 'New Requests')
  assert.equal(sectionFor('BK-2'), 'Awaiting Customer Confirmation')
  assert.equal(sectionFor('BK-3'), 'Confirmed / Paid')
  assert.equal(sectionFor('BK-4'), 'Delivery & Active Rentals')
  assert.equal(sectionFor('BK-5'), 'Returns & Completed')
  assert.equal(sectionFor('BK-6'), 'Closed')
  assert.equal(sectionFor('BK-7'), 'Awaiting Payment')
  assert.equal(getAdminWorkflowCounts(records, payments, mobilizations)['Awaiting Payment'], 1)
  assert.equal(filterAdminBookingRecords(records, 'Awaiting Payment', '', payments, mobilizations).length, 1)
})

test('admin payment and quotation summaries never infer payment from a demo result', () => {
  const booking = { id: 12, recordType: 'booking', totalPrice: 300 }
  const bookingDetail = { id: 12, totalPrice: 300 }
  const request = { id: 7, recordType: 'rental_request', estimatedAmount: 200 }
  const payments = [
    { booking_id: 12, amount: '100.00', payment_status: 'paid' },
    { booking_id: 12, amount: '50.00', payment_status: 'pending' },
  ]

  assert.match(getAdminPaymentSummary(booking, payments), /Partially paid/)
  assert.equal(getAdminPaymentSummary(booking, []), 'PAYMENT PENDING')
  assert.equal(getAdminPaymentSummary(bookingDetail, [], true, true), 'DEMO COMPLETED · NOT VERIFIED')
  assert.equal(getAdminPaymentSummary(booking, [], false, true), 'DEMO COMPLETED · NOT VERIFIED; payment records unavailable')
  assert.equal(getAdminPaymentSummary(booking, [
    { booking_id: 12, amount: '300.00', payment_status: 'paid' },
  ], true, true), 'PAID · RECORDED')
  assert.equal(getAdminPaymentSummary(booking, [], false), 'Payment status unavailable')
  assert.equal(getAdminPaymentSummary(request, []), 'No Booking or payment yet')
  assert.equal(getAdminQuotationTotal(request, [
    { rental_request_id: 7, total_amount: '245.50', updated_at: '2027-01-01T10:00:00Z' },
  ]), 245.5)
})

test('limits the combined table to the latest five matching records', () => {
  const bookings = Array.from({ length: 4 }, (_, index) => ({
    id: index + 1,
    displayId: `BK-${index + 1}`,
    createdAt: `2026-12-${String(20 - index).padStart(2, '0')}T10:00:00Z`,
    status: 'Pending',
    customer: 'Customer',
  }))
  const requests = [
    { id: 3, created_at: '2026-12-21T10:00:00Z', status: 'pending', customer_name: 'Aryan' },
    { id: 4, created_at: '2026-12-16T10:00:00Z', status: 'approved', customer_name: 'Request Customer' },
  ]
  const records = getAdminBookingRecords(bookings, requests)

  assert.deepEqual(
    getLatestAdminBookingRecords(records, 'All', '').map(({ displayId }) => displayId),
    ['RR-3', 'BK-1', 'BK-2', 'BK-3', 'BK-4'],
  )
  assert.deepEqual(
    getLatestAdminBookingRecords(records, 'Pending', '').map(({ displayId }) => displayId),
    ['RR-3', 'BK-1', 'BK-2', 'BK-3', 'BK-4'],
  )
})

test('filters and counts statuses across booking and rental-request records', () => {
  const records = getAdminBookingRecords(
    [{ id: 1, displayId: 'BK-1', createdAt: '2026-12-20T10:00:00Z', status: 'Pending', customer: 'Customer' }],
    [{ id: 3, created_at: '2026-12-20T11:00:00Z', status: 'pending', customer_name: 'Aryan', equipment_name: 'Motor Grader' }],
  )

  assert.equal(getAdminBookingStatusCounts(records).all, 2)
  assert.equal(getAdminBookingStatusCounts(records).pending, 2)
  assert.deepEqual(filterAdminBookingRecords(records, 'Pending', '').map(({ displayId }) => displayId), ['RR-3', 'BK-1'])
  assert.deepEqual(filterAdminBookingRecords(records, 'All', 'aryan').map(({ displayId }) => displayId), ['RR-3'])
})

test('View opens the exact booking or rental request in its matching details modal', () => {
  assert.deepEqual(
    getAdminRecordNavigation({ recordType: 'booking', id: 8 }),
    { type: 'booking-details', bookingId: 8 },
  )
  assert.deepEqual(
    getAdminRecordNavigation({ recordType: 'rental_request', id: 3 }),
    { type: 'rental-request-details', requestId: 3 },
  )
  assert.equal(toAdminRentalRequestView({ id: 3, status: 'closed' }).status, 'Closed')
  assert.equal(getRequestedAdminBookingId('?bookingId=8'), 8)
  assert.equal(getRequestedAdminBookingId('?bookingId=invalid'), null)
  assert.equal(getRequestedAdminRentalRequestId('?requestId=23'), 23)
  assert.equal(getRequestedAdminRentalRequestId('?requestId=invalid'), null)
})
