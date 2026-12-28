import assert from 'node:assert/strict'
import test from 'node:test'
import { formatRentalAmount, formatRentalDailyRate } from './rentalListingPrice.js'

test('formats currency amounts as Indian Rupees without changing paise', () => {
  assert.equal(formatRentalAmount(1234567.89, { minimumFractionDigits: 2, maximumFractionDigits: 2 }), '₹12,34,567.89')
  assert.equal(formatRentalAmount(15000), '₹15,000')
})

test('formats rental daily rates as Indian Rupees per day', () => {
  assert.equal(formatRentalDailyRate(15000), '₹15,000 / day')
})

test('uses Price on Request for missing or invalid rental rates', () => {
  for (const value of [null, undefined, '', 'not-a-price', Number.NaN, Number.POSITIVE_INFINITY, 0, -1]) {
    assert.equal(formatRentalDailyRate(value), 'Price on Request')
  }
})
