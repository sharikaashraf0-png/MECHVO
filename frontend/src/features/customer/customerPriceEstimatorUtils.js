export async function loadEstimatorListings(fetchListings, selectedId = '') {
  const records = await fetchListings()
  if (!Array.isArray(records)) {
    throw new Error('Rental listings returned an invalid response.')
  }

  const listings = records.filter((record) => record && record.id !== undefined && typeof record.name === 'string')
  const selectedListing = selectedId
    ? listings.find((listing) => String(listing.id) === String(selectedId))
    : listings.find((listing) => listing.can_book && hasValidDailyRate(listing.daily_rate)) || listings[0]

  return {
    listings,
    listingId: selectedListing ? String(selectedListing.id) : (selectedId ? String(selectedId) : ''),
  }
}

export function searchEstimatorListings(listings, searchTerm) {
  const query = String(searchTerm ?? '').trim().toLocaleLowerCase()
  if (!query || !Array.isArray(listings)) return []
  return listings.filter((listing) => listing.name.toLocaleLowerCase().includes(query))
}

export function findEstimatorListing(listings, listingId) {
  return listings.find((listing) => String(listing.id) === String(listingId)) || null
}

export function validateRentalDuration(value) {
  const duration = String(value ?? '').trim()
  if (!duration) return 'Enter the rental duration in whole days.'
  if (!/^\d+$/.test(duration) || Number(duration) <= 0) {
    return 'Rental duration must be a positive whole number of days.'
  }
  return ''
}

export function calculateEstimatorTotal(dailyRate, rentalDays) {
  const rate = Number(dailyRate)
  const days = Number(rentalDays)
  if (!hasValidDailyRate(rate) || !Number.isInteger(days) || days <= 0) return null
  return rate * days
}

export function getEstimatorAvailability(listing) {
  if (!listing || listing.is_active !== true) {
    return { label: 'Unavailable', tone: 'unavailable' }
  }
  if (listing.availability_state === 'available' && listing.can_book === true) {
    return { label: 'Available for booking', tone: 'available' }
  }
  if (['request_only', 'price_pending'].includes(listing.availability_state)) {
    return { label: 'Enquiry only', tone: 'enquiry' }
  }
  return { label: 'Unavailable', tone: 'unavailable' }
}

export function hasValidDailyRate(value) {
  const amount = Number(value)
  return value !== null && value !== undefined && value !== '' && Number.isFinite(amount) && amount > 0
}
