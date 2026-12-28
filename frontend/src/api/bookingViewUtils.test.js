import assert from 'node:assert/strict'
import test from 'node:test'
import { mapBookingEquipment } from './bookingViewUtils.js'
import { toEquipmentView } from './equipmentUtils.js'

test('preserves booking equipment image_url through the equipment view mapping', () => {
  const record = {
    equipment_id: 17,
    equipment_name: 'Mobile Crane',
    equipment_category: 'Cranes',
    equipment_location: 'North Yard',
    image_url: '/equipment/mobile-crane.jpg',
    daily_rate: '3500.00',
  }
  let receivedEquipmentRecord
  const toEquipmentView = (equipmentRecord) => {
    receivedEquipmentRecord = equipmentRecord
    return {
      id: equipmentRecord.id,
      name: equipmentRecord.name,
      image: equipmentRecord.image_url,
    }
  }

  const equipment = mapBookingEquipment(record, toEquipmentView)

  assert.equal(receivedEquipmentRecord.image_url, '/equipment/mobile-crane.jpg')
  assert.equal(equipment.image, '/equipment/mobile-crane.jpg')
})

test('maps only stored equipment brand, model, and size into booking specifications', () => {
  const equipment = mapBookingEquipment({
    equipment_id: 18,
    equipment_name: 'Tracked carrier',
    equipment_category: 'Transport',
    equipment_size: 'Medium',
    equipment_brand: 'Acme',
    equipment_model: 'TC-4',
    image_url: null,
    daily_rate: '250.00',
  }, toEquipmentView)

  assert.deepEqual(equipment.specs, [
    ['factory', 'Brand: Acme'],
    ['precision_manufacturing', 'Model: TC-4'],
    ['straighten', 'Size: Medium'],
  ])
})

test('leaves booking specifications empty when no supported values are stored', () => {
  const equipment = mapBookingEquipment({
    equipment_id: 18,
    equipment_name: 'Tracked carrier',
    equipment_category: 'Transport',
    image_url: null,
    daily_rate: '250.00',
  }, toEquipmentView)

  assert.deepEqual(equipment.specs, [])
})

test('uses the matching local photo when a booking has no usable saved image', () => {
  const equipment = mapBookingEquipment({
    equipment_id: 13,
    equipment_name: 'Demolition hammer',
    equipment_category: 'Small Equipment & Tools',
    equipment_location: 'North Yard',
    image_url: '/equipment-placeholder.svg',
    daily_rate: '450.00',
  }, toEquipmentView)

  assert.equal(equipment.image, '/equipment/demolition-hammer.jpg')
})

test('maps other booking equipment types to their matching local photos', () => {
  const equipment = mapBookingEquipment({
    equipment_id: 14,
    equipment_name: 'Rotary hammer drill',
    equipment_category: 'Small Equipment & Tools',
    equipment_location: 'North Yard',
    image_url: null,
    daily_rate: '250.00',
  }, toEquipmentView)

  assert.equal(equipment.image, '/equipment/rotary-hammer-drill.jpg')
})
