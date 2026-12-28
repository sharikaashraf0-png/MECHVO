import { parsePositiveAdminDailyRate } from './adminRentalListingPrice.js'

function normalized(value) {
  return String(value ?? '').trim().toLowerCase()
}

export function getAdminRentalListingUpdatePayload(draft = {}) {
  return {
    daily_rate: parsePositiveAdminDailyRate(draft.daily_rate),
    image_url: String(draft.image_url || '').trim() || null,
    is_active: Boolean(draft.is_active),
  }
}

export function filterAdminRentalListings(listings, {
  search = '',
  category = 'All Categories',
  size = 'All Sizes',
  availability = 'All Availability',
} = {}) {
  const query = normalized(search)
  const categoryFilter = normalized(category)
  const sizeFilter = normalized(size)
  const availabilityFilter = normalized(availability)

  return listings.filter((listing) => {
    const matchesSearch = !query || [listing.name, listing.category, listing.equipment_size]
      .some((value) => normalized(value).includes(query))
    const matchesCategory = !categoryFilter || categoryFilter === 'all categories'
      || normalized(listing.category) === categoryFilter
    const matchesSize = !sizeFilter || sizeFilter === 'all sizes'
      || normalized(listing.equipment_size) === sizeFilter
    const matchesAvailability = !availabilityFilter || availabilityFilter === 'all availability'
      || normalized(listing.availability_state).replaceAll('_', ' ') === availabilityFilter
    return matchesSearch && matchesCategory && matchesSize && matchesAvailability
  })
}

export function getRentalListingCategories(listings) {
  return [...new Set(listings.map((listing) => listing.category).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
}

export function getRentalListingAvailabilityOptions(listings) {
  return [...new Set(listings.map((listing) => listing.availability_state).filter(Boolean))]
    .sort((left, right) => left.localeCompare(right))
}
