import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterAdminRentalListings,
  getAdminRentalListingUpdatePayload,
  getRentalListingAvailabilityOptions,
  getRentalListingCategories,
} from './adminRentalListingsUtils.js'

const listings = [
  { id: 1, name: 'Wheel Loader', category: 'Earthmoving', equipment_size: 'Large', availability_state: 'temporarily_unavailable' },
  { id: 2, name: 'Mini Excavator', category: 'Earthmoving', equipment_size: 'Small', availability_state: 'available' },
  { id: 3, name: 'Demolition hammer', category: 'Construction Tools', equipment_size: 'Small', availability_state: 'price_pending' },
]

test('rental listing search matches listing name, category and size case-insensitively', () => {
  assert.deepEqual(filterAdminRentalListings(listings, { search: ' wheel ' }).map(({ id }) => id), [1])
  assert.deepEqual(filterAdminRentalListings(listings, { search: 'earthmoving' }).map(({ id }) => id), [1, 2])
  assert.deepEqual(filterAdminRentalListings(listings, { search: 'large' }).map(({ id }) => id), [1])
})

test('rental listing search combines with category, size and availability filters', () => {
  assert.deepEqual(filterAdminRentalListings(listings, {
    search: 'excavator', category: 'earthmoving', size: 'small', availability: 'available',
  }).map(({ id }) => id), [2])
  assert.deepEqual(filterAdminRentalListings(listings, {
    category: 'Earthmoving', size: 'Small', availability: 'All Availability',
  }).map(({ id }) => id), [2])
  assert.deepEqual(filterAdminRentalListings(listings, {
    search: 'no match', category: 'Earthmoving', size: 'Small', availability: 'available',
  }), [])
})

test('filter options derive from current rental listing records', () => {
  assert.deepEqual(getRentalListingCategories(listings), ['Construction Tools', 'Earthmoving'])
  assert.deepEqual(getRentalListingAvailabilityOptions(listings), ['available', 'price_pending', 'temporarily_unavailable'])
})

test('listing editor saves only listing price, approved photo URL and booking-enabled state', () => {
  assert.deepEqual(getAdminRentalListingUpdatePayload({
    daily_rate: '1400.00',
    image_url: '  https://images.example.test/hammer.jpg  ',
    is_active: false,
  }), {
    daily_rate: 1400,
    image_url: 'https://images.example.test/hammer.jpg',
    is_active: false,
  })
  assert.deepEqual(getAdminRentalListingUpdatePayload({
    daily_rate: '1500', image_url: '', is_active: true,
  }), { daily_rate: 1500, image_url: null, is_active: true })
})
