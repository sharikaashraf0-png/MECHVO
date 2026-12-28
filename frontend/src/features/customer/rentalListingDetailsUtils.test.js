import assert from 'node:assert/strict'
import test from 'node:test'
import {
  formatRentalListingDetailPrice,
  getRentalListingAvailability,
  getRentalListingSizeLabel,
} from './rentalListingDetailsUtils.js'

test('formats rental listing detail prices as INR with two decimal places', () => {
  assert.equal(formatRentalListingDetailPrice('1234.50'), '₹1,234.50')
  assert.equal(formatRentalListingDetailPrice(null), 'Price on Request')
})

test('uses only the supplied valid equipment size', () => {
  for (const size of ['Small', 'Medium', 'Large']) {
    assert.equal(getRentalListingSizeLabel(size), size)
  }
  assert.equal(getRentalListingSizeLabel(null), 'Size not provided')
})

test('reports bookability and stock from the rental listing response', () => {
  assert.deepEqual(getRentalListingAvailability({
    availability_state: 'available',
    can_book: true,
    physical_stock: 3,
    available_stock: 2,
  }), {
    label: 'Available today',
    detail: '2 of 3 linked physical units are available today.',
  })
  assert.deepEqual(getRentalListingAvailability({
    availability_state: 'request_only',
    can_book: false,
    physical_stock: 0,
    available_stock: 0,
  }), {
    label: 'Check availability',
    detail: 'No registered physical units are linked to this listing.',
  })
  assert.deepEqual(getRentalListingAvailability({
    availability_state: 'temporarily_unavailable',
    can_book: false,
    physical_stock: 1,
    available_stock: 0,
  }), {
    label: 'Currently unavailable',
    detail: '0 of 1 linked physical units are available today.',
  })
})
