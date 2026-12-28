import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createRentalRequestPayload,
  getInitialRentalDates,
  getRentalListingAction,
  getRentalListingCardAction,
  getRentalListingBookingHref,
  getRentalListingDetailsHref,
  getRentalListingAvailabilityMessage,
  loadBookableRentalListings,
  validateRentalDates,
} from './bookingRequestUtils.js'

const today = '2026-11-30'

test('selects the exact requested bookable rental listing and retains its customer rate', async () => {
  const listings = [
    { id: 23, name: 'Road roller', daily_rate: '12000.00', can_book: true, availability_state: 'available' },
    { id: 24, name: 'Forklift', daily_rate: '7000.00', can_book: true, availability_state: 'available' },
    { id: 25, name: 'Excavator', daily_rate: '18000.00', can_book: false, availability_state: 'temporarily_unavailable', is_active: false },
  ]
  const selected = await loadBookableRentalListings(async () => listings, '24')

  assert.deepEqual(selected.listings, listings.slice(0, 2))
  assert.equal(selected.listingId, '24')
  assert.equal(selected.listings.find((item) => String(item.id) === selected.listingId).daily_rate, '7000.00')
  assert.equal(selected.requestedListingUnavailable, false)
})

test('does not substitute another listing when a requested listing is unbookable or missing', async () => {
  const listings = [
    { id: 23, name: 'Road roller', daily_rate: '12000.00', can_book: true },
    { id: 24, name: 'Unavailable forklift', daily_rate: '7000.00', can_book: false, is_active: false },
  ]
  const unavailable = await loadBookableRentalListings(async () => listings, '24')
  const missing = await loadBookableRentalListings(async () => listings, '99')

  assert.equal(unavailable.listingId, '')
  assert.equal(unavailable.requestedListingUnavailable, true)
  assert.equal(missing.listingId, '')
  assert.equal(missing.requestedListingUnavailable, true)
})

test('direct booking page leaves selection empty and offers real bookable listings', async () => {
  const result = await loadBookableRentalListings(async () => [
    { id: 18, name: 'Request only', can_book: false },
    { id: 19, name: 'Available roller', daily_rate: '8000', can_book: true },
  ])

  assert.equal(result.listingId, '')
  assert.equal(result.requestedListingUnavailable, false)
  assert.equal(result.listings.some((listing) => String(listing.id) === '19'), true)
})

test('rejects malformed rental listing responses and propagates API errors', async () => {
  await assert.rejects(loadBookableRentalListings(async () => null), /invalid response/)
  await assert.rejects(
    loadBookableRentalListings(async () => { throw new Error('Temporary request failure.') }),
    /Temporary request failure/,
  )
})

test('active listings offer a request before booking, regardless of current stock', () => {
  assert.deepEqual(getRentalListingAction({ availability_state: 'available', can_book: true, is_active: true }), { type: 'request', label: 'Request Equipment' })
  assert.deepEqual(getRentalListingAction({ availability_state: 'request_only', can_book: false, is_active: true }), { type: 'request', label: 'Request Equipment' })
  assert.deepEqual(getRentalListingAction({ availability_state: 'price_pending', can_book: false, is_active: true }), { type: 'request', label: 'Request Equipment' })
  assert.deepEqual(getRentalListingAction({ availability_state: 'temporarily_unavailable', can_book: false, is_active: true }), { type: 'request', label: 'Request Equipment' })
  assert.deepEqual(getRentalListingAction({ availability_state: 'temporarily_unavailable', can_book: false, is_active: false }), { type: 'unavailable', label: 'Unavailable' })
})

test('equipment cards link to the request stage for active listings', () => {
  assert.deepEqual(getRentalListingCardAction({ availability_state: 'available', can_book: true, is_active: true }), { type: 'request', label: 'Request Equipment' })
  assert.deepEqual(getRentalListingCardAction({ availability_state: 'request_only', can_book: false, is_active: true }), { type: 'request', label: 'Request Equipment' })
  assert.deepEqual(getRentalListingCardAction({ availability_state: 'temporarily_unavailable', can_book: false, is_active: false }), { type: 'unavailable', label: 'Unavailable' })
})

test('describes current stock and request-only availability without claiming date certainty', () => {
  assert.match(
    getRentalListingAvailabilityMessage({ can_book: true, available_stock: 2 }),
    /2 units available now.*rechecked before a Booking is created/,
  )
  assert.match(
    getRentalListingAvailabilityMessage({ can_book: false, availability_state: 'request_only' }),
    /Request only.*confirm stock and final pricing/,
  )
  assert.match(
    getRentalListingAvailabilityMessage({ can_book: false, availability_state: 'price_pending' }),
    /Price and availability require Admin confirmation/,
  )
  assert.match(
    getRentalListingAvailabilityMessage({ can_book: false, availability_state: 'temporarily_unavailable' }),
    /No units are currently shown as available/,
  )
})

test('Book Now link carries the selected rental listing ID', () => {
  assert.equal(getRentalListingBookingHref(23), '/customer/book-equipment?listingId=23')
  assert.equal(getRentalListingBookingHref(23, { startDate: '2027-02-01', endDate: '2027-02-04' }), '/customer/book-equipment?listingId=23&startDate=2027-02-01&endDate=2027-02-04')
  assert.equal(getRentalListingBookingHref('listing 23'), '/customer/book-equipment?listingId=listing%2023')
})

test('rental listing details link carries the selected listing ID', () => {
  assert.equal(getRentalListingDetailsHref(23), '/customer/equipment/listing/23')
  assert.equal(getRentalListingDetailsHref('listing 23'), '/customer/equipment/listing/listing%2023')
})

test('rental request payload contains the entered dates and trimmed required location', () => {
  assert.deepEqual(createRentalRequestPayload('2026-12-02', '2026-12-05', '  12 Main Street  '), {
    start_date: '2026-12-02',
    end_date: '2026-12-05',
    delivery_address: '12 Main Street',
    notes: null,
    request_key: null,
  })
})

test('validates dates and URL-provided rental dates', () => {
  const pastStart = getInitialRentalDates('2026-11-29', '2026-12-02', today)
  assert.equal(pastStart.error, 'The rental start date cannot be in the past.')

  const sameDate = getInitialRentalDates('2026-12-02', '2026-12-02', today)
  assert.equal(sameDate.error, 'The rental end date must be after the start date.')

  assert.equal(validateRentalDates('2026-12-01', '2026-12-02', today), '')
})
