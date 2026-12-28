import assert from 'node:assert/strict'
import test from 'node:test'
import { getMergedCategoryOptions } from '../../api/equipmentCatalog.js'
import { toEquipmentPayload, toEquipmentUnitUpdatePayload, toEquipmentView } from '../../api/equipmentUtils.js'
import {
  filterAdminEquipment,
  getAdminEquipmentCategories,
  getAdminEquipmentCounts,
  getCatalogueEquipmentFormValues,
  loadAdminEquipment,
} from './adminEquipmentUtils.js'
import { CANONICAL_EQUIPMENT_CATEGORIES, EQUIPMENT_TYPE_TEMPLATES } from '../../api/equipmentCatalog.js'

test('all catalogue types have descriptions and retain approved names, categories, and sizes', () => {
  assert.equal(EQUIPMENT_TYPE_TEMPLATES.length, 85)
  assert.deepEqual([...new Set(EQUIPMENT_TYPE_TEMPLATES.map(({ category }) => category))].sort(), [...CANONICAL_EQUIPMENT_CATEGORIES].sort())
  assert.ok(EQUIPMENT_TYPE_TEMPLATES.every(({ name, category, equipmentSize, description }) =>
    Boolean(name && CANONICAL_EQUIPMENT_CATEGORIES.includes(category)
      && ['Small', 'Medium', 'Large'].includes(equipmentSize)
      && typeof description === 'string' && description.trim().length > 0),
  ))
})

test('Concrete Mixer Truck has its approved listing details', () => {
  assert.deepEqual(EQUIPMENT_TYPE_TEMPLATES.find(({ name }) => name === 'Concrete Mixer Truck'), {
    name: 'Concrete Mixer Truck',
    category: 'Transport & Material Handling',
    equipmentSize: 'Large',
    description: 'Truck-mounted rotating-drum mixer used to transport and agitate concrete between a batching plant and a worksite.',
  })
})

test('catalogue form values use catalogue fields and fall back to the local description', () => {
  assert.deepEqual(getCatalogueEquipmentFormValues({
    name: 'Forklift (heavy duty)', category: 'Cranes & Lifting Equipment', equipment_size: 'Large', description: null,
  }), {
    name: 'Forklift (heavy duty)', category: 'Cranes & Lifting Equipment', equipmentSize: 'Large',
    description: 'High-capacity forklift for lifting and moving heavier industrial loads.',
  })
  assert.equal(getCatalogueEquipmentFormValues({
    name: 'Forklift (heavy duty)', category: 'Cranes & Lifting Equipment', equipment_size: 'Large', description: 'Saved description',
  }).description, 'Saved description')
})

const apiEquipment = [
  {
    id: 21,
    owner_id: 7,
    name: 'Hydraulic Excavator',
    category: 'Excavator',
    equipment_size: 'Large',
    brand: 'MECHVO',
    model: 'HX-2',
    description: 'Tracked machine',
    location: 'North Yard',
    daily_rate: '250.50',
    availability_status: 'available',
    image_url: '/equipment/hx-2.jpg',
    created_at: '2026-12-01T10:00:00Z',
  },
  {
    id: 22,
    owner_id: 8,
    name: 'Loader',
    category: 'Wheel Loader',
    equipment_size: null,
    brand: null,
    model: null,
    description: null,
    location: null,
    daily_rate: '100.00',
    availability_status: 'maintenance',
    image_url: null,
    created_at: '2026-12-02T10:00:00Z',
  },
]

test('maps backend equipment fields without using sample catalog fallback images', () => {
  const [machine, noImage] = apiEquipment.map((record) => toEquipmentView(record, {
    useCatalogImageFallback: false,
  }))

  assert.equal(machine.id, 21)
  assert.equal(machine.name, 'Hydraulic Excavator')
  assert.equal(machine.category, 'Excavator')
  assert.equal(machine.equipmentSize, 'Large')
  assert.equal(machine.price, 250.5)
  assert.equal(machine.availability, 'Available')
  assert.equal(machine.image, '/equipment/hx-2.jpg')
  assert.equal(noImage.id, 22)
  assert.equal(noImage.equipmentSize, '')
  assert.equal(noImage.price, 100)
  assert.equal(noImage.availability, 'Under Maintenance')
  assert.equal(noImage.image, '')
})

test('loads equipment through the API and propagates errors without fallback records', async () => {
  const records = await loadAdminEquipment(async () => apiEquipment)
  assert.deepEqual(records.map((item) => item.id), [21, 22])
  assert.equal(records[1].image, '')

  await assert.rejects(
    loadAdminEquipment(async () => { throw new Error('Backend is unavailable.') }),
    /Backend is unavailable/,
  )
  await assert.rejects(
    loadAdminEquipment(async () => null),
    /expected format/,
  )
})

test('search and filters operate on actual equipment values', () => {
  const equipment = apiEquipment.map((record) => toEquipmentView(record, {
    useCatalogImageFallback: false,
  }))

  assert.deepEqual(filterAdminEquipment(equipment).map((item) => item.id), [21, 22])
  assert.deepEqual(filterAdminEquipment(equipment, {
    category: ' All Categories ', size: ' ALL SIZES ', availability: 'All Statuses ',
  }).map((item) => item.id), [21, 22])
  assert.deepEqual(filterAdminEquipment(equipment, { search: 'north yard' }).map((item) => item.id), [21])
  assert.deepEqual(filterAdminEquipment(equipment, { category: 'Wheel Loader' }).map((item) => item.id), [22])
  assert.deepEqual(filterAdminEquipment(equipment, { category: ' wheel loader ' }).map((item) => item.id), [22])
  assert.deepEqual(filterAdminEquipment(equipment, { size: 'Large' }).map((item) => item.id), [21])
  assert.deepEqual(filterAdminEquipment(equipment, { size: ' large ' }).map((item) => item.id), [21])
  assert.deepEqual(filterAdminEquipment(equipment, { availability: 'Available' }).map((item) => item.id), [21])
  assert.deepEqual(filterAdminEquipment(equipment, { availability: 'Under Maintenance' }).map((item) => item.id), [22])
  assert.deepEqual(filterAdminEquipment(equipment, { availability: ' maintenance ' }).map((item) => item.id), [22])
})

test('search matches all six fields, equipment IDs, partial text, case and surrounding spaces', () => {
  const wheelLoader = toEquipmentView({
    id: 5,
    owner_id: 8,
    name: 'Wheel Loader',
    category: 'Earthmoving',
    equipment_size: 'Large',
    brand: 'Caterpillar',
    model: '950M',
    description: null,
    location: 'North Yard',
    daily_rate: '100.00',
    availability_status: 'rented',
    image_url: null,
    created_at: '2026-12-03T10:00:00Z',
  }, { useCatalogImageFallback: false })
  const inventory = [wheelLoader]

  for (const query of ['wheel', ' EQ-5 ', 'earthmoving', ' CATERPILLAR ', '950m', 'north yard']) {
    assert.deepEqual(filterAdminEquipment(inventory, { search: query }), inventory, `query: ${query}`)
  }
  assert.deepEqual(filterAdminEquipment(inventory, { search: 'missing' }), [])
})

test('search combines with category, size and calculated availability filters and clears independently', () => {
  const wheelLoader = toEquipmentView({
    id: 5,
    owner_id: 8,
    name: 'Wheel Loader',
    category: 'Earthmoving',
    equipment_size: 'Large',
    brand: 'Caterpillar',
    model: '950M',
    description: null,
    location: 'North Yard',
    daily_rate: '100.00',
    availability_status: 'rented',
    image_url: null,
    created_at: '2026-12-03T10:00:00Z',
  }, { useCatalogImageFallback: false })
  const otherLoader = toEquipmentView({
    ...apiEquipment[0], id: 6, name: 'Wheel Loader', category: 'Earthmoving',
    equipment_size: 'Large', availability_status: 'available',
  }, { useCatalogImageFallback: false })
  const inventory = [wheelLoader, otherLoader]
  const selectedFilters = { category: 'Earthmoving', size: 'Large', availability: 'Rented' }

  assert.deepEqual(filterAdminEquipment(inventory, { ...selectedFilters, search: ' caterpillar ' }), [wheelLoader])
  assert.deepEqual(filterAdminEquipment(inventory, selectedFilters), [wheelLoader])
  assert.deepEqual(filterAdminEquipment(inventory, { ...selectedFilters, search: 'no match' }), [])
  assert.equal(filterAdminEquipment(inventory, { ...selectedFilters, search: 'cat' }).length, 1)
})

test('availability filtering includes the backend-calculated Rented status', () => {
  const rentedEquipment = toEquipmentView({
    ...apiEquipment[0],
    id: 23,
    name: 'Active Rental Excavator',
    availability_status: 'rented',
  }, { useCatalogImageFallback: false })

  assert.equal(rentedEquipment.availability, 'Rented')
  assert.deepEqual(filterAdminEquipment([rentedEquipment], { availability: 'Rented' }), [rentedEquipment])
  assert.deepEqual(filterAdminEquipment([rentedEquipment], { availability: 'Available' }), [])
})

test('categories and overview counts derive from returned records only', () => {
  const equipment = apiEquipment.map((record) => toEquipmentView(record, {
    useCatalogImageFallback: false,
  }))

  assert.deepEqual(getAdminEquipmentCategories(equipment), ['Excavator', 'Wheel Loader'])
  assert.deepEqual(getAdminEquipmentCounts(equipment), {
    total: 2,
    available: 1,
    rented: 0,
    maintenance: 1,
  })
})

test('write payload includes backend-supported fields and preserves database image URL', () => {
  const payload = toEquipmentPayload({
    name: ' Updated excavator ',
    category: 'Excavator',
    brand: 'MECHVO',
    model: 'HX-2',
    description: ' Service ready ',
    location: 'North Yard',
    dailyPrice: '300.25',
    availability: 'Under Maintenance',
    imageUrl: '/equipment/hx-2.jpg',
    condition: 'Excellent',
    specifications: 'Not persisted',
    weeklyPrice: '1000',
  }, null)

  assert.deepEqual(payload, {
    name: 'Updated excavator',
    category: 'Excavator',
    brand: 'MECHVO',
    model: 'HX-2',
    description: 'Service ready',
    location: 'North Yard',
    image_url: '/equipment/hx-2.jpg',
    daily_rate: 300.25,
    availability_status: 'maintenance',
  })
})

test('new equipment payload takes its owner ID from the entered account ID', () => {
  const payload = toEquipmentPayload({
    name: 'Loader',
    category: 'Wheel Loader',
    brand: '',
    model: '',
    description: '',
    location: '',
    dailyPrice: '125',
    availability: 'Available',
    imageUrl: '',
  }, '19')

  assert.equal(payload.owner_id, 19)
  assert.equal(payload.availability_status, 'available')
})

test('physical unit updates contain no rental listing fields', () => {
  assert.deepEqual(toEquipmentUnitUpdatePayload({
    brand: ' Acme ',
    model: ' MX-4 ',
    description: ' Service notes ',
    location: ' North Yard ',
    availability: 'Under Maintenance',
    name: 'Listing name must not be edited here',
    category: 'Listing category',
    equipmentSize: 'Large',
    dailyPrice: '999',
    imageUrl: '/unit-photo.jpg',
  }), {
    brand: 'Acme',
    model: 'MX-4',
    description: 'Service notes',
    location: 'North Yard',
    availability_status: 'maintenance',
  })
})

test('write payload maps equipmentSize and category catalog merges existing categories without duplicates', () => {
  const payload = toEquipmentPayload({
    name: 'Electric demolition hammer',
    category: 'Small construction tools',
    equipmentSize: 'Small',
    brand: 'Bosch',
    model: 'GSH 11 E',
    description: '11 kg breaker',
    location: 'South Depot',
    dailyPrice: '45',
    availability: 'Available',
    imageUrl: '',
  }, '9')

  assert.equal(payload.equipment_size, 'Small')
  assert.equal(payload.image_url, null)

  const categories = getMergedCategoryOptions(['Excavator', 'Small construction tools', 'Custom Yard'])
  assert.ok(categories.includes('Excavator'))
  assert.ok(categories.includes('Custom Yard'))
  assert.equal(categories.filter((item) => item === 'Small construction tools').length, 1)
})
