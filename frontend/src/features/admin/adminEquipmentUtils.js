import { EQUIPMENT_TYPE_TEMPLATES, normalizeCategory } from '../../api/equipmentCatalog.js'
import { toEquipmentView } from '../../api/equipmentUtils.js'

export function getCatalogueEquipmentFormValues(entry) {
  const template = EQUIPMENT_TYPE_TEMPLATES.find(
    (item) => item.name.toLowerCase() === String(entry?.name || '').trim().toLowerCase(),
  )
  return {
    name: entry?.name || '',
    category: entry?.category || template?.category || '',
    equipmentSize: entry?.equipment_size ?? entry?.equipmentSize ?? template?.equipmentSize ?? '',
    description: String(entry?.description || '').trim() || template?.description || '',
  }
}

export async function loadAdminEquipment(fetchEquipment) {
  const records = await fetchEquipment()
  if (!Array.isArray(records)) {
    throw new Error('The equipment response was not in the expected format.')
  }
  return records.map((record) => toEquipmentView(record, { useCatalogImageFallback: false }))
}

function normalizedFilterValue(value) {
  return String(value ?? '').trim().toLowerCase()
}

function equipmentSearchValues(item) {
  const id = item.id ?? item.equipment_id
  return [
    item.name,
    item.assetId,
    item.code,
    id == null ? '' : `EQ-${id}`,
    id,
    item.category,
    item.equipmentSize ?? item.equipment_size,
    item.brand,
    item.model,
    item.location,
  ]
}

function normalizedAvailability(value) {
  const normalized = normalizedFilterValue(value)
  if (normalized === 'maintenance' || normalized === 'under maintenance') return 'maintenance'
  return normalized
}

export function filterAdminEquipment(equipment, { search = '', category = 'All Categories', size = 'All Sizes', availability = 'All Statuses' } = {}) {
  const query = normalizedFilterValue(search)
  const categoryFilter = normalizedFilterValue(category)
  const sizeFilter = normalizedFilterValue(size)
  const availabilityFilter = normalizedFilterValue(availability)
  const allCategories = !categoryFilter || categoryFilter === 'all categories'
  const allSizes = !sizeFilter || sizeFilter === 'all sizes'
  const allStatuses = !availabilityFilter || availabilityFilter === 'all statuses'
  const normalizedCategory = normalizedFilterValue(normalizeCategory(category))

  return equipment.filter((item) => {
    const matchesQuery = !query || equipmentSearchValues(item)
      .some((value) => normalizedFilterValue(value).includes(query))
    const itemCategory = normalizedFilterValue(normalizeCategory(item.category))
    const categoryMatch = allCategories || itemCategory === normalizedCategory
    const sizeMatch = allSizes || normalizedFilterValue(item.equipmentSize) === sizeFilter
    const availabilityMatch = allStatuses
      || normalizedAvailability(item.availability) === normalizedAvailability(availability)
    return matchesQuery
      && categoryMatch
      && sizeMatch
      && availabilityMatch
  })
}

export function getAdminEquipmentCategories(equipment) {
  return [...new Set(equipment.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b))
}

export function getAdminEquipmentCounts(equipment) {
  return {
    total: equipment.length,
    available: equipment.filter((item) => item.availability === 'Available').length,
    rented: equipment.filter((item) => item.availability === 'Rented').length,
    maintenance: equipment.filter((item) => item.availability === 'Under Maintenance').length,
  }
}
