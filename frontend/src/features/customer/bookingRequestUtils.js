function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function shiftDate(value, days) {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day + days))
  return date.toISOString().slice(0, 10)
}

export function localDateOffset(days, now = new Date()) {
  const today = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')
  return shiftDate(today, days)
}

export function validateRentalDates(startDate, endDate, today = localDateOffset(0)) {
  if (!isValidDate(startDate) || !isValidDate(endDate)) {
    return 'Please choose valid start and end dates.'
  }
  if (startDate < today) {
    return 'The rental start date cannot be in the past.'
  }
  if (endDate <= startDate) {
    return 'The rental end date must be after the start date.'
  }
  return ''
}

export function getInitialRentalDates(
  requestedStart,
  requestedEnd,
  today = localDateOffset(0),
) {
  const defaultStart = shiftDate(today, 1)
  const defaultEnd = shiftDate(today, 6)
  const hasRequestedStart = Boolean(requestedStart)
  const hasRequestedEnd = Boolean(requestedEnd)

  if (!hasRequestedStart && !hasRequestedEnd) {
    return { startDate: defaultStart, endDate: defaultEnd, error: '' }
  }
  if (!hasRequestedStart || !hasRequestedEnd) {
    return {
      startDate: defaultStart,
      endDate: defaultEnd,
      error: 'The booking link must include both rental dates. Please choose your dates.',
    }
  }
  if (!isValidDate(requestedStart) || !isValidDate(requestedEnd)) {
    return {
      startDate: defaultStart,
      endDate: defaultEnd,
      error: 'The booking link contains invalid dates. Please choose valid dates.',
    }
  }

  return {
    startDate: requestedStart,
    endDate: requestedEnd,
    error: validateRentalDates(requestedStart, requestedEnd, today),
  }
}

export async function loadBookableRentalListings(
  listRentalListings,
  requestedListingId,
) {
  const records = await listRentalListings()
  if (!Array.isArray(records)) {
    throw new Error('Rental listings returned an invalid response.')
  }

  const requestableListings = records.filter((listing) => listing?.is_active !== false)
  const selectedListing = requestedListingId
    ? requestableListings.find((listing) => String(listing.id) === String(requestedListingId))
    : null

  return {
    listings: requestableListings,
    listingId: selectedListing ? String(selectedListing.id) : '',
    requestedListingUnavailable: Boolean(requestedListingId && !selectedListing),
  }
}

export function getRentalListingAction(listing) {
  return listing && listing.is_active !== false
    ? { type: 'request', label: 'Request Equipment' }
    : { type: 'unavailable', label: 'Unavailable' }
}

export function getRentalListingCardAction(listing) {
  return getRentalListingAction(listing)
}

export function getRentalListingAvailabilityMessage(listing) {
  if (listing?.can_book) {
    const stock = Number(listing.available_stock)
    const count = Number.isFinite(stock) && stock > 0
      ? `${stock} ${stock === 1 ? 'unit' : 'units'} available now. `
      : ''
    return `${count}Rental dates are rechecked before a Booking is created.`
  }
  if (listing?.availability_state === 'price_pending') {
    return 'Price and availability require Admin confirmation before you can confirm a Booking.'
  }
  if (listing?.availability_state === 'request_only') {
    return 'Request only. Admin will confirm stock and final pricing before you can confirm a Booking.'
  }
  if (listing?.availability_state === 'temporarily_unavailable') {
    return 'No units are currently shown as available. You can still ask Admin about your requested dates.'
  }
  return 'Admin will confirm stock and final pricing before you can confirm a Booking.'
}

export function getRentalListingBookingHref(listingId, dates = {}) {
  const params = [`listingId=${encodeURIComponent(listingId)}`]
  if (dates.startDate) params.push(`startDate=${encodeURIComponent(dates.startDate)}`)
  if (dates.endDate) params.push(`endDate=${encodeURIComponent(dates.endDate)}`)
  return `/customer/book-equipment?${params.join('&')}`
}

export function getRentalListingDetailsHref(listingId) {
  return `/customer/equipment/listing/${encodeURIComponent(listingId)}`
}

export function createRentalRequestPayload(startDate, endDate, deliveryAddress, notes = '', requestKey = '') {
  return {
    start_date: startDate,
    end_date: endDate,
    delivery_address: String(deliveryAddress || '').trim(),
    notes: String(notes || '').trim() || null,
    request_key: requestKey || null,
  }
}
