import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getCustomerRentalDetailsHref,
  mergeCustomerRentalRequests,
  toCustomerRentalRequestView,
} from './customerRentalRequests.js'

const request = {
  id: 8,
  equipment_name: 'Motor Grader',
  category: 'Graders',
  image_url: null,
  start_date: '2027-01-01',
  end_date: '2027-01-06',
  delivery_address: 'Site A',
  notes: 'Need ripper attachment',
  daily_rate_at_request: '2800.00',
  status: 'approved',
  created_at: '2026-12-20T10:00:00Z',
}

test('customer bookings merge saved booking rows and pending rental requests', () => {
  const merged = mergeCustomerRentalRequests([{ id: 3 }], [request], (booking) => ({ id: booking.id, recordType: 'booking' }))
  assert.deepEqual(merged.map((item) => item.id), [3, 'request-8'])
  assert.equal(merged[1].status, 'approved')
  assert.equal(merged[1].totalPrice, 14000)
  assert.equal(merged[1].notes, 'Need ripper attachment')
})

test('confirmed Rental Requests are represented only by their linked Booking', () => {
  const confirmedRequest = { ...request, status: 'confirmed' }
  const merged = mergeCustomerRentalRequests(
    [{ id: 8, rental_request_id: 8 }],
    [confirmedRequest],
    (booking) => ({ id: booking.id, recordType: 'booking' }),
  )

  assert.deepEqual(merged.map((item) => item.id), [8])
})

test('rental request details preserve quotation-sent status for customer confirmation', () => {
  assert.equal(toCustomerRentalRequestView(request).status, 'approved')
  assert.equal(toCustomerRentalRequestView({ ...request, status: 'pending' }).status, 'pending')
  const quotationSent = toCustomerRentalRequestView({ ...request, status: 'quotation_sent' })
  assert.equal(quotationSent.status, 'quotation_sent')
  assert.equal(quotationSent.statusLabel, 'Quotation Sent')
  assert.equal(getCustomerRentalDetailsHref(quotationSent), '/customer/my-bookings/request-8')
})

test('builds detail links for normal bookings and rental requests', () => {
  assert.equal(getCustomerRentalDetailsHref({ id: 12 }), '/customer/my-bookings/12')
  assert.equal(
    getCustomerRentalDetailsHref({ recordType: 'request', requestId: 23 }),
    '/customer/my-bookings/request-23',
  )
})
