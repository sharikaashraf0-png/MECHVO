import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateEstimatorTotal,
  findEstimatorListing,
  getEstimatorAvailability,
  hasValidDailyRate,
  loadEstimatorListings,
  searchEstimatorListings,
  validateRentalDuration,
} from './customerPriceEstimatorUtils.js'
import { formatRentalAmount, formatRentalDailyRate } from './rentalListingPrice.js'

const listingRecords = [
  { id: 41, name: 'Hydraulic Excavator', category: 'Excavators', equipment_size: 'Large', daily_rate: '22000.00', is_active: true, availability_state: 'available', available_stock: 2, can_book: true },
  { id: 42, name: 'Wheel Loader', daily_rate: '16000.00', is_active: true, availability_state: 'request_only', available_stock: 0, can_book: false },
  { id: 43, name: 'Mobile Crane', daily_rate: '25000.00', is_active: true, availability_state: 'temporarily_unavailable', available_stock: 0, can_book: false },
  { id: 44, name: 'Brush cutter', daily_rate: null, is_active: true, availability_state: 'price_pending', available_stock: 0, can_book: false },
]

test('loads actual rental listing fields and defaults to a currently bookable priced listing', async () => {
  let calls = 0
  const result = await loadEstimatorListings(async () => {
    calls += 1
    return listingRecords
  })

  assert.equal(calls, 1)
  assert.equal(result.listingId, '41')
  assert.equal(result.listings[0].daily_rate, '22000.00')
  assert.equal(result.listings[1].daily_rate, '16000.00')
})

test('keeps a selected listing and its authoritative daily_rate', async () => {
  const result = await loadEstimatorListings(async () => listingRecords, '42')
  const selected = result.listings.find((listing) => String(listing.id) === result.listingId)

  assert.equal(result.listingId, '42')
  assert.equal(selected.daily_rate, '16000.00')
  assert.equal(calculateEstimatorTotal(selected.daily_rate, 3), 48000)
})

test('searches listings by full equipment name', () => {
  assert.deepEqual(searchEstimatorListings(listingRecords, 'Hydraulic Excavator'), [listingRecords[0]])
})

test('searches listings by a partial name', () => {
  assert.deepEqual(searchEstimatorListings(listingRecords, 'excava'), [listingRecords[0]])
})

test('search is case-insensitive', () => {
  assert.deepEqual(searchEstimatorListings(listingRecords, 'wHeEl LoAdEr'), [listingRecords[1]])
})

test('returns no search results for unmatched or empty queries', () => {
  assert.deepEqual(searchEstimatorListings(listingRecords, 'airplane'), [])
  assert.deepEqual(searchEstimatorListings(listingRecords, ''), [])
})

test('selecting a search result updates selected listing, rate, status, and estimate', () => {
  const result = searchEstimatorListings(listingRecords, 'wheel')
  const selectedListing = findEstimatorListing(listingRecords, result[0].id)

  assert.equal(selectedListing.name, 'Wheel Loader')
  assert.equal(selectedListing.daily_rate, '16000.00')
  assert.deepEqual(getEstimatorAvailability(selectedListing), { label: 'Enquiry only', tone: 'enquiry' })
  assert.equal(calculateEstimatorTotal(selectedListing.daily_rate, 3), 48000)
})

test('clearing search hides results and allows a new search', () => {
  assert.deepEqual(searchEstimatorListings(listingRecords, 'wheel'), [listingRecords[1]])
  assert.deepEqual(searchEstimatorListings(listingRecords, ''), [])
  assert.deepEqual(searchEstimatorListings(listingRecords, 'crane'), [listingRecords[2]])
})

test('handles empty, invalid, and failed listing responses without sample fallback', async () => {
  assert.deepEqual(await loadEstimatorListings(async () => []), { listings: [], listingId: '' })
  await assert.rejects(loadEstimatorListings(async () => ({})), /invalid response/)
  await assert.rejects(loadEstimatorListings(async () => { throw new Error('API unavailable') }), /API unavailable/)
})

test('calculates daily_rate multiplied by positive whole rental days', () => {
  assert.equal(calculateEstimatorTotal('125.50', 3), 376.5)
  assert.equal(calculateEstimatorTotal(null, 3), null)
  assert.equal(calculateEstimatorTotal('Price on Request', 3), null)
  assert.equal(calculateEstimatorTotal(125.5, 0), null)
})

test('validates rental duration as a positive whole number', () => {
  assert.equal(validateRentalDuration('1'), '')
  assert.equal(validateRentalDuration('14'), '')
  assert.match(validateRentalDuration(''), /Enter the rental duration/)
  for (const value of ['0', '-1', '2.5', '1e2', 'abc']) {
    assert.match(validateRentalDuration(value), /positive whole number/)
  }
})

test('formats the actual listing rate and estimate with the existing INR formatter', () => {
  assert.equal(formatRentalDailyRate(15000), '₹15,000 / day')
  assert.equal(formatRentalAmount(48000), '₹48,000')
  assert.equal(formatRentalDailyRate(null), 'Price on Request')
  assert.equal(hasValidDailyRate(null), false)
  assert.equal(hasValidDailyRate(''), false)
})

test('distinguishes bookable, enquiry-only, and unavailable listings from API fields', () => {
  assert.deepEqual(getEstimatorAvailability(listingRecords[0]), {
    label: 'Available for booking', tone: 'available',
  })
  assert.deepEqual(getEstimatorAvailability(listingRecords[1]), {
    label: 'Enquiry only', tone: 'enquiry',
  })
  assert.deepEqual(getEstimatorAvailability(listingRecords[2]), {
    label: 'Unavailable', tone: 'unavailable',
  })
  assert.deepEqual(getEstimatorAvailability(listingRecords[3]), {
    label: 'Enquiry only', tone: 'enquiry',
  })
  assert.deepEqual(getEstimatorAvailability({ ...listingRecords[0], is_active: false }), {
    label: 'Unavailable', tone: 'unavailable',
  })
})
