import { sampleEquipment } from '../customer/equipmentData.js'

import { listEquipment } from '../../api/equipment.js'
import { toEquipmentView } from '../../api/equipmentUtils.js'

const storageKey = 'mechvo-admin-sample-equipment'
const sampleConditions = ['Good', 'Good', 'Good', 'Good', 'Needs service', 'Good', 'Good', 'Good']
const sampleHours = [412, 890, 615, 328, 760, 615, 520, 935]

export const initialAdminEquipment = sampleEquipment.map((item, index) => {
  const [brand = 'Equipment', ...modelParts] = item.name.split(' ')
  const availability = item.availability === 'Ready in Yard'
    ? 'Available'
    : index === 1 || index === 5 ? 'Rented' : index === 4 ? 'Under Maintenance' : 'Available'
  return {
    ...item,
    assetId: item.code,
    brand,
    model: modelParts.join(' '),
    weeklyPrice: item.price * 6,
    monthlyPrice: item.price * 24,
    condition: sampleConditions[index] || 'Good',
    availability,
    operatingHours: sampleHours[index] || 350,
    specifications: item.specs.map(([, specification]) => specification),
  }
})

export function readAdminEquipment() {
  // Try API first, fall back to localStorage if unavailable
  try {
    const records = listEquipment()
    if (Array.isArray(records)) {
      return records.map((record) => toEquipmentView(record, { useCatalogImageFallback: false }))
    }
  } catch {
    // API unavailable (e.g. no authentication); fall back to localStorage
  }
  // Check localStorage if API failed
  try {
    const stored = JSON.parse(window.localStorage.getItem(storageKey) || 'null')
    if (Array.isArray(stored)) {
      return stored
    }
  } catch {
    // fall through to initial sample data
  }
  return initialAdminEquipment
}

export function saveAdminEquipment(items) {
  try {
    const payload = items.map((item) => ({
      name: item.name,
      category: item.category,
      equipment_size: item.equipmentSize || null,
      brand: item.brand || null,
      model: item.model || null,
      description: item.description || null,
      location: item.location || null,
      daily_rate: Number(item.dailyPrice || 0),
      availability_status: item.availability || 'available',
      image_url: item.imageUrl || null,
    }))
    listEquipment({ method: 'POST', body: JSON.stringify(payload) }) // simplified; real save would need proper endpoint
    window.localStorage.setItem(storageKey, JSON.stringify(items))
    return true
  } catch {
    // Fall back to localStorage if API save fails (e.g. no authentication)
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(items))
      return true
    } catch {
      return false
    }
  }
}
