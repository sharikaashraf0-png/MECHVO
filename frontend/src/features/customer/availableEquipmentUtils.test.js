import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterCustomerEquipment,
  getCustomerEquipmentCategories,
  loadCustomerEquipment,
} from './availableEquipmentUtils.js'

const sampleApiRecords = [
  {
    id: 2,
    owner_id: 6,
    name: 'CAT 320 Hydraulic Excavator',
    category: 'Excavator',
    equipment_size: 'Large',
    brand: 'Caterpillar',
    model: '320',
    description: 'Hydraulic excavator for construction and earthmoving work.',
    location: 'North Yard',
    daily_rate: '1850.00',
    availability_status: 'available',
    image_url: '/equipment/cat-320.jpg',
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 21,
    owner_id: 9,
    name: 'Electric demolition hammer',
    category: 'Small construction tools',
    equipment_size: 'Small',
    brand: 'Bosch',
    model: 'GSH 11',
    description: 'Concrete breaker for light demolition.',
    location: 'South Yard',
    daily_rate: '45.00',
    availability_status: 'available',
    image_url: null,
    created_at: '2026-12-05T10:00:00Z',
  },
  {
    id: 22,
    owner_id: 9,
    name: 'High-head trash pump',
    category: 'Generators and pumps',
    equipment_size: 'Medium',
    brand: 'Honda',
    model: 'WT30',
    description: 'Dewatering pump for job sites.',
    location: 'North Yard',
    daily_rate: '120.00',
    availability_status: 'maintenance',
    image_url: '',
    created_at: '2026-12-06T10:00:00Z',
  },
]

test('loads customer equipment from API without sample catalog fallback images', async () => {
  const list = await loadCustomerEquipment(async () => sampleApiRecords)
  assert.equal(list.length, 3)
  assert.equal(list[0].image, '/equipment/cat-320.jpg')
  assert.equal(list[1].image, '')
  assert.equal(list[1].equipmentSize, 'Small')
})

test('derives categories solely from real records without altering multi-word names', async () => {
  const list = await loadCustomerEquipment(async () => sampleApiRecords)
  assert.deepEqual(getCustomerEquipmentCategories(list), [
    'Excavator',
    'Generators and pumps',
    'Small construction tools',
  ])
})

test('filters customer equipment by category, size, search, price, and availability', async () => {
  const list = await loadCustomerEquipment(async () => sampleApiRecords)

  assert.deepEqual(
    filterCustomerEquipment(list, { category: 'Generators and pumps' }).map((item) => item.id),
    [22],
  )
  assert.deepEqual(
    filterCustomerEquipment(list, { size: 'Small' }).map((item) => item.id),
    [21],
  )
  assert.deepEqual(
    filterCustomerEquipment(list, { search: 'demolition' }).map((item) => item.id),
    [21],
  )
  assert.deepEqual(
    filterCustomerEquipment(list, { price: 'under-400', availability: 'Available' }).map((item) => item.id),
    [21],
  )
  assert.deepEqual(
    filterCustomerEquipment(list, { price: 'sort-asc' }).map((item) => item.id),
    [21, 22, 2],
  )
})
