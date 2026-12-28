import { getRentalListingImage } from './rentalListingImages.js'

export function mapBookingEquipment(record, toEquipmentView) {
  const equipment = toEquipmentView({
    id: record.equipment_id,
    name: record.equipment_name,
    category: record.equipment_category,
    equipment_size: record.equipment_size,
    brand: record.equipment_brand,
    model: record.equipment_model,
    location: record.equipment_location,
    image_url: getRentalListingImage({
      name: record.equipment_name,
      image_url: record.image_url,
    }) || record.image_url,
    daily_rate: record.daily_rate,
    availability_status: 'available',
  })
  const specs = [
    record.equipment_brand && ['factory', `Brand: ${record.equipment_brand}`],
    record.equipment_model && ['precision_manufacturing', `Model: ${record.equipment_model}`],
    record.equipment_size && ['straighten', `Size: ${record.equipment_size}`],
  ].filter(Boolean)
  return { ...equipment, specs }
}
