import { EQUIPMENT_SIZES, normalizeCategory } from '../../api/equipmentCatalog.js'

export function groupRentalListings(listings, { category = 'All Categories', search = '', size = 'All Sizes' } = {}) {
  const query = String(search ?? '').trim().toLocaleLowerCase()
  const normalizedSize = (value) => String(value ?? '').trim().toLocaleLowerCase()
  const normalizedCategory = (value) => normalizeCategory(value).toLocaleLowerCase()
  const filtered = listings.filter((item) =>
    (!query || String(item.name ?? '').toLocaleLowerCase().includes(query))
    && (category === 'All Categories' || normalizedCategory(item.category) === normalizedCategory(category))
    && (size === 'All Sizes' || normalizedSize(item.equipment_size) === normalizedSize(size)),
  )

  return EQUIPMENT_SIZES
    .filter((equipmentSize) => size === 'All Sizes' || equipmentSize === size)
    .map((equipmentSize) => {
      const matchingListings = filtered.filter((item) => normalizedSize(item.equipment_size) === normalizedSize(equipmentSize))
      return { size: equipmentSize, count: matchingListings.length, listings: matchingListings }
    })
    .filter((group) => group.count > 0)
}
