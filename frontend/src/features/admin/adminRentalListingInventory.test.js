import assert from 'node:assert/strict'
import test from 'node:test'
import { getLinkablePhysicalUnits, getPhysicalUnitLinkGuidance } from './adminRentalListingInventory.js'

const demolitionListing = {
  id: 1,
  name: 'Demolition hammer',
  category: 'Small Equipment & Tools',
  equipment_size: 'Small',
  physical_stock: 0,
  physical_units: [],
}

test('offers matching unlinked physical equipment for the Demolition hammer listing', () => {
  const units = [
    { id: 41, name: 'Demolition hammer', category: 'Small Equipment & Tools', equipment_size: 'Small', availability_status: 'available' },
    { id: 42, name: 'Rotary hammer drill', category: 'Small Equipment & Tools', equipment_size: 'Small', availability_status: 'maintenance' },
    { id: 43, name: 'Hydraulic excavator', category: 'Medium Construction Equipment', equipment_size: 'Medium', availability_status: 'available' },
    { id: 44, name: 'Different sized hammer', category: 'Small Equipment & Tools', equipment_size: 'Medium', availability_status: 'available' },
  ]

  assert.deepEqual(getLinkablePhysicalUnits(demolitionListing, units, [demolitionListing]).map(({ id }) => id), [41])
})

test('does not offer equipment already linked to any rental listing', () => {
  const linkedListing = { ...demolitionListing, physical_stock: 1, physical_units: [{ id: 41 }] }
  const anotherListing = { id: 2, physical_stock: 1, physical_units: [{ id: 42 }] }
  const units = [
    { id: 41, name: 'Demolition hammer', category: 'Small Equipment & Tools', equipment_size: 'Small' },
    { id: 42, name: 'Demolition hammer', category: 'Small Equipment & Tools', equipment_size: 'Small' },
    { id: 43, name: 'Demolition hammer', category: 'Small Equipment & Tools', equipment_size: 'Small' },
  ]

  assert.deepEqual(getLinkablePhysicalUnits(linkedListing, units, [linkedListing, anotherListing]).map(({ id }) => id), [43])
})

test('does not offer a same-category, same-size unit of a different equipment type', () => {
  const units = [
    { id: 41, name: 'Rotary hammer drill', category: 'Small Equipment & Tools', equipment_size: 'Small' },
    { id: 42, name: 'Demolition hammer', category: 'Small Equipment & Tools', equipment_size: null },
  ]

  assert.deepEqual(getLinkablePhysicalUnits(demolitionListing, units, [demolitionListing]), [])
})

test('explains how to add genuine stock when no Demolition hammer record can be linked', () => {
  const message = getPhysicalUnitLinkGuidance(demolitionListing, [])

  assert.match(message, /Add genuine Demolition hammer units in Admin Equipment/)
  assert.match(message, /matching category and size/)
})

test('directs Admin to select a found matching unit and hides guidance after stock is linked', () => {
  assert.match(getPhysicalUnitLinkGuidance(demolitionListing, [{ id: 41 }]), /Select a unit below/)
  assert.equal(getPhysicalUnitLinkGuidance({ ...demolitionListing, physical_stock: 1 }, []), '')
})
