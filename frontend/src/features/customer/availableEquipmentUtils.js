import { toEquipmentView } from '../../api/equipmentUtils.js'
import { normalizeCategory } from '../../api/equipmentCatalog.js'

export async function loadCustomerEquipment(fetchEquipment) {
  const records = await fetchEquipment()
  if (!Array.isArray(records)) {
    throw new Error('The equipment response was not in the expected format.')
  }
  return records.map((record) => toEquipmentView(record, { useCatalogImageFallback: false }))
}

export function getCustomerEquipmentCategories(equipment) {
  return [...new Set(equipment.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
}

export function filterCustomerEquipment(
  equipmentList,
  {
    search = '',
    category = 'All Categories',
    size = 'All Sizes',
    price = 'all',
    availability = 'all',
  } = {},
) {
  const query = search.trim().toLowerCase()
  const results = equipmentList.filter((equipment) => {
    const matchesSearch = !query || [
      equipment.name,
      equipment.category,
      equipment.equipmentSize,
      equipment.code,
      equipment.description,
      equipment.brand,
      equipment.model,
      equipment.location,
    ].some((value) => String(value || '').toLowerCase().includes(query))

    const matchesCategory = category === 'All Categories'
      || normalizeCategory(equipment.category) === normalizeCategory(category)
    const matchesSize = size === 'All Sizes' || equipment.equipmentSize === size
    const matchesAvailability = availability === 'all' || equipment.availability === availability
    const matchesPrice = price === 'all' || price === 'sort-asc' || price === 'sort-desc'
      || (price === 'under-400' && equipment.price < 400)
      || (price === '400-800' && equipment.price >= 400 && equipment.price <= 800)
      || (price === 'over-800' && equipment.price > 800)

    return matchesSearch && matchesCategory && matchesSize && matchesAvailability && matchesPrice
  })

  if (price === 'sort-asc') results.sort((a, b) => a.price - b.price)
  if (price === 'sort-desc') results.sort((a, b) => b.price - a.price)
  return results
}
