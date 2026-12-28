import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getRequestedMobilizationBookingId,
  isEligibleMobilizationBooking,
} from './adminMobilizationData.js'

test('reads only a positive integer booking id from a mobilization deep link', () => {
  assert.equal(getRequestedMobilizationBookingId('?bookingId=15'), 15)
  assert.equal(getRequestedMobilizationBookingId('?bookingId=1.5'), null)
  assert.equal(getRequestedMobilizationBookingId('?bookingId=-2'), null)
  assert.equal(getRequestedMobilizationBookingId('?bookingId=not-a-number'), null)
  assert.equal(getRequestedMobilizationBookingId(''), null)
})

const addressedBooking = (booking_status = 'approved') => ({
  id: 15,
  booking_status,
  delivery_address: 'kozhikode,kerala',
})

test('keeps approved bookings with an address and no mobilization eligible', () => {
  assert.equal(isEligibleMobilizationBooking(addressedBooking(), []), true)
})

test('allows the BK-15 Active recovery case when addressed and not yet mobilized', () => {
  assert.equal(isEligibleMobilizationBooking(addressedBooking('active'), []), true)
})

test('rejects bookings with missing or whitespace-only delivery addresses', () => {
  assert.equal(isEligibleMobilizationBooking({ ...addressedBooking(), delivery_address: null }, []), false)
  assert.equal(isEligibleMobilizationBooking({ ...addressedBooking(), delivery_address: '  ' }, []), false)
})

test('rejects bookings that already have a mobilization', () => {
  assert.equal(isEligibleMobilizationBooking(addressedBooking('active'), [{ booking_id: 15 }]), false)
})

test('does not make pending or completed bookings eligible', () => {
  assert.equal(isEligibleMobilizationBooking(addressedBooking('pending'), []), false)
  assert.equal(isEligibleMobilizationBooking(addressedBooking('completed'), []), false)
})
