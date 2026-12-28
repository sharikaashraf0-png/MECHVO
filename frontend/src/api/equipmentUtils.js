import { sampleEquipment } from '../features/customer/equipmentData.js'

function findKnownEquipmentImage(record) {
  const searchable = `${record.brand || ''} ${record.model || ''} ${record.name || ''}`
    .toLowerCase()
    .replace(/\bcaterpillar\b/g, 'cat')
    .replace(/[^a-z0-9]/g, '')

  const match = sampleEquipment.find((sample) => {
    const sampleName = sample.name.toLowerCase().replace(/\bcaterpillar\b/g, 'cat')
    const brand = sampleName.match(/^[a-z]+/)?.[0]
    const model = sampleName.match(/\b[a-z]*\d+[a-z0-9-]*\b/i)?.[0]?.replace(/[^a-z0-9]/gi, '').toLowerCase()
    return brand && model && searchable.includes(brand) && searchable.includes(model)
  })

  return match?.image || ''
}

// API fields only: the backend does not store specifications,
// operating hours, condition, weekly rate, or monthly rate.
export function toEquipmentView(record, { useCatalogImageFallback = true } = {}) {
  const statusLabels = {
    available: 'Available',
    rented: 'Rented',
    maintenance: 'Under Maintenance',
    unavailable: 'Unavailable',
  }
  return {
    id: record.id,
    ownerId: record.owner_id,
    assetId: `EQ-${record.id}`,
    code: `EQ-${record.id}`,
    name: record.name,
    category: record.category,
    equipmentSize: record.equipment_size || '',
    brand: record.brand || '',
    model: record.model || '',
    description: record.description || '',
    location: record.location || '',
    price: Number(record.daily_rate),
    dailyPrice: Number(record.daily_rate),
    availability: statusLabels[record.availability_status] || record.availability_status,
    apiAvailability: record.availability_status,
    rentalListingId: record.rental_listing_id ?? null,
    image: record.image_url || record.image || (useCatalogImageFallback ? findKnownEquipmentImage(record) : ''),
    imageUrl: record.image_url || '',
    createdAt: record.created_at,
    gallery: [],
    specs: [],
    specifications: [],
    condition: '',
    operatingHours: null,
  }
}

export function toEquipmentPayload(form, ownerId) {
  const statusValues = {
    Available: 'available',
    Rented: 'rented',
    'Under Maintenance': 'maintenance',
    Unavailable: 'unavailable',
  }
  return {
    ...(ownerId ? { owner_id: Number(ownerId) } : {}),
    name: form.name.trim(),
    category: form.category.trim(),
    ...(form.equipmentSize !== undefined ? { equipment_size: form.equipmentSize.trim() || null } : {}),
    brand: form.brand.trim() || null,
    model: form.model.trim() || null,
    description: form.description.trim() || null,
    location: form.location?.trim() || null,
    image_url: form.imageUrl?.trim() || null,
    daily_rate: Number(form.dailyPrice),
    availability_status: statusValues[form.availability] || 'available',
  }
}

export function toEquipmentUnitUpdatePayload(form) {
  const statusValues = {
    Available: 'available',
    Rented: 'rented',
    'Under Maintenance': 'maintenance',
    Unavailable: 'unavailable',
  }
  return {
    brand: form.brand.trim() || null,
    model: form.model.trim() || null,
    description: form.description.trim() || null,
    location: form.location.trim() || null,
    availability_status: statusValues[form.availability] || 'available',
  }
}
