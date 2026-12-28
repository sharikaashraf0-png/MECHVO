import assert from 'node:assert/strict'
import test from 'node:test'
import { EQUIPMENT_TYPE_TEMPLATES } from '../../api/equipmentCatalog.js'
import { groupRentalListings } from './rentalListingGroups.js'

const listings = [
  { id: 1, name: 'Demolition hammer', category: 'Small Equipment & Tools', equipment_size: 'Small', description: 'Breaking concrete' },
  { id: 2, name: 'Rotary hammer drill', category: 'Small Equipment & Tools', equipment_size: 'Small', description: 'Drilling concrete' },
  { id: 3, name: 'Mini excavator', category: 'Medium Construction Equipment', equipment_size: 'Medium', description: 'Compact excavation' },
  { id: 4, name: 'Hydraulic excavator', category: 'Large Construction Machinery', equipment_size: 'Large', description: 'Heavy excavation' },
]

test('groups all Small, Medium, and Large listings with dynamic counts', () => {
  assert.deepEqual(groupRentalListings(listings).map(({ size, count }) => [size, count]), [
    ['Small', 2], ['Medium', 1], ['Large', 1],
  ])
})

test('groups the approved 85 types into the API-driven size totals', () => {
  const approvedListings = EQUIPMENT_TYPE_TEMPLATES.map((item, id) => ({
    id,
    name: item.name,
    category: item.category,
    equipment_size: item.equipmentSize,
    description: item.description,
  }))

  assert.deepEqual(groupRentalListings(approvedListings).map(({ size, count }) => [size, count]), [
    ['Small', 19], ['Medium', 37], ['Large', 29],
  ])
})

test('size selection shows only the matching size group', () => {
  assert.deepEqual(groupRentalListings(listings, { size: 'Medium' }).map(({ size, count }) => [size, count]), [
    ['Medium', 1],
  ])
})

test('search matches an equipment full name case-insensitively', () => {
  const groups = groupRentalListings(listings, { search: 'HYDRAULIC EXCAVATOR' })
  assert.deepEqual(groups.flatMap((group) => group.listings.map(({ id }) => id)), [4])
})

test('search matches a partial equipment name', () => {
  const groups = groupRentalListings(listings, { search: 'excava' })
  assert.deepEqual(groups.flatMap((group) => group.listings.map(({ name }) => name)), ['Mini excavator', 'Hydraulic excavator'])
})

test('search combines equipment name, category, and size filters', () => {
  const groups = groupRentalListings(listings, {
    search: 'excava',
    category: 'Large Construction Machinery',
    size: 'Large',
  })
  assert.deepEqual(groups.map(({ size }) => size), ['Large'])
  assert.deepEqual(groups[0].listings.map(({ name }) => name), ['Hydraulic excavator'])
})

test('search only matches equipment names and returns no equipment for unrelated description terms', () => {
  assert.deepEqual(groupRentalListings(listings, { search: 'concrete' }), [])
  assert.deepEqual(groupRentalListings(listings, { search: 'not found' }), [])
})

test('clearing search restores results allowed by the remaining category and size filters', () => {
  const filtered = { category: 'Small Equipment & Tools', size: 'Small' }
  assert.deepEqual(groupRentalListings(listings, { ...filtered, search: 'rotary' })[0].listings.map(({ id }) => id), [2])
  assert.deepEqual(groupRentalListings(listings, { ...filtered, search: '' })[0].listings.map(({ id }) => id), [1, 2])
})

test('size filter tolerates case and whitespace differences in API values', () => {
  const listing = { ...listings[0], equipment_size: ' small ' }
  assert.deepEqual(groupRentalListings([listing], { size: 'Small' })[0].listings, [listing])
})

test('hides groups without matching listings and returns no groups for empty results', () => {
  assert.deepEqual(groupRentalListings(listings, { category: 'Road Construction Equipment' }), [])
  assert.deepEqual(groupRentalListings(listings, { search: 'no matching machine' }), [])
})
