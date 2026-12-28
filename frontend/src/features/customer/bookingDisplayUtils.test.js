import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatMyBookingAmount,
  formatEstimatedDeliveryDate,
  hasSavedBookingDeliveryAddress,
  getMyBookingDeliveryAddress,
} from './bookingDisplayUtils.js'

test('formats daily rates and total booking prices as INR with two decimals', () => {
  assert.equal(formatMyBookingAmount(250), '₹250.00')
  assert.equal(formatMyBookingAmount(1234567.89), '₹12,34,567.89')
})

test('shows BK-13 recorded delivery address instead of the equipment depot', () => {
  const booking = {
    bookingCode: 'BK-13',
    deliveryAddress: 'ponnani,malappuram',
    site: 'Equipment depot',
  }

  assert.equal(getMyBookingDeliveryAddress(booking), 'ponnani,malappuram')
})

test('shows Location not provided only when the booking address is empty', () => {
  assert.equal(getMyBookingDeliveryAddress({ deliveryAddress: '' }), 'Location not provided')
  assert.equal(getMyBookingDeliveryAddress({ deliveryAddress: '  ' }), 'Location not provided')
})

test('only shows the delivery address form when a booking has no saved address', () => {
  assert.equal(hasSavedBookingDeliveryAddress({ deliveryAddress: 'ponnani,malappuram,kerala' }), true)
  assert.equal(hasSavedBookingDeliveryAddress({ deliveryAddress: '' }), false)
  assert.equal(hasSavedBookingDeliveryAddress({ deliveryAddress: '  ' }), false)
})

test('formats a scheduled delivery date and uses a clear fallback when unscheduled', () => {
  assert.equal(formatEstimatedDeliveryDate('2027-01-01T12:00:00Z'), 'January 1, 2027')
  assert.equal(formatEstimatedDeliveryDate('2027-01-02'), 'January 2, 2027')
  assert.equal(formatEstimatedDeliveryDate(null), 'Not scheduled yet')
  assert.equal(formatEstimatedDeliveryDate('invalid'), 'Not scheduled yet')
})
