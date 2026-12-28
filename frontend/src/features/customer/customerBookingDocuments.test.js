import assert from 'node:assert/strict'
import test from 'node:test'

import { filterCustomerBookingDocuments } from './customerBookingDocuments.js'

test('shows only authenticated-customer documents for the selected booking', () => {
  const bookingDocument = { id: 1, booking_id: 27, original_filename: 'permit.pdf' }
  const otherBookingDocument = { id: 2, booking_id: 28, original_filename: 'insurance.pdf' }

  assert.deepEqual(
    filterCustomerBookingDocuments(
      [bookingDocument, otherBookingDocument],
      '27',
    ),
    [bookingDocument],
  )
})

test('shows rental-request documents and documents linked through its confirmed booking', () => {
  const requestDocument = { id: 11, rental_request_id: 63, booking_id: null }
  const confirmedDocument = { id: 12, rental_request_id: 63, booking_id: 27 }
  const unrelatedDocument = { id: 13, rental_request_id: 64, booking_id: null }

  assert.deepEqual(
    filterCustomerBookingDocuments(
      [requestDocument, confirmedDocument, unrelatedDocument],
      null,
      '63',
    ),
    [requestDocument, confirmedDocument],
  )
  assert.deepEqual(
    filterCustomerBookingDocuments(
      [requestDocument, confirmedDocument, unrelatedDocument],
      '27',
      '63',
    ),
    [requestDocument, confirmedDocument],
  )
})

test('rejects invalid booking identifiers and malformed document responses', () => {
  assert.throws(
    () => filterCustomerBookingDocuments([], 'invalid'),
    /valid booking or rental request is required/,
  )
  assert.throws(
    () => filterCustomerBookingDocuments(null, 27),
    /invalid response/,
  )
  assert.throws(
    () => filterCustomerBookingDocuments([], null, null),
    /valid booking or rental request is required/,
  )
})
