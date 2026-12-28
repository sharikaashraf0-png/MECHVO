import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import { EQUIPMENT_TYPE_TEMPLATES } from './equipmentCatalog.js'
import {
  EQUIPMENT_PLACEHOLDER_PATH,
  getRentalListingImage,
  RENTAL_LISTING_IMAGE_PATHS,
} from './rentalListingImages.js'

test('uses unique local photos only for the equipment types they match', () => {
  const paths = Object.values(RENTAL_LISTING_IMAGE_PATHS)
  assert.equal(paths.length, 83)
  assert.equal(new Set(paths).size, 83)

  for (const path of paths) {
    assert.ok(path.startsWith('/equipment/'))
    assert.ok(existsSync(new URL(`../../public${path}`, import.meta.url)))
  }
})

test('maps every Small Equipment & Tools type to its own local photo', () => {
  const smallTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Small Equipment & Tools',
  )
  assert.equal(smallTypes.length, 16)

  const smallPaths = smallTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.ok(smallPaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(smallPaths).size, 16)
})

test('maps every Medium Construction Equipment type to its own local photo', () => {
  const mediumTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Medium Construction Equipment',
  )
  assert.equal(mediumTypes.length, 10)

  const mediumPaths = mediumTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.ok(mediumPaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(mediumPaths).size, 10)
})

test('maps every Large Construction Machinery type to its own local photo', () => {
  const largeTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Large Construction Machinery',
  )
  assert.equal(largeTypes.length, 6)

  const largePaths = largeTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.ok(largePaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(largePaths).size, 6)
})

test('maps every Cranes & Lifting Equipment type to its own local photo', () => {
  const craneTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Cranes & Lifting Equipment',
  )
  assert.equal(craneTypes.length, 10)

  const cranePaths = craneTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.ok(cranePaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(cranePaths).size, 10)
})

test('maps every Road Construction Equipment type to its own local photo', () => {
  const roadTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Road Construction Equipment',
  )
  assert.equal(roadTypes.length, 11)

  const roadPaths = roadTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.ok(roadPaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(roadPaths).size, 11)
})

test('maps all Gardening & Landscaping Equipment types to distinct local photos', () => {
  const gardeningTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Gardening & Landscaping Equipment',
  )
  assert.equal(gardeningTypes.length, 9)

  const mappedPaths = gardeningTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.equal(mappedPaths.length, 9)
  assert.ok(mappedPaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(mappedPaths).size, 9)
  assert.equal(RENTAL_LISTING_IMAGE_PATHS['Sod cutter'], '/equipment/sod-cutter.jpg')
  assert.equal(getRentalListingImage({ name: 'Sod cutter', image_url: EQUIPMENT_PLACEHOLDER_PATH }), '/equipment/sod-cutter.jpg')
  assert.ok(existsSync(new URL('../../public/equipment/sod-cutter.jpg', import.meta.url)))
})

test('maps all Transport & Material Handling types to distinct matching local photos', () => {
  const transportTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Transport & Material Handling',
  )
  assert.equal(transportTypes.length, 9)

  const transportPaths = transportTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.ok(transportPaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(transportPaths).size, 9)
  assert.equal(RENTAL_LISTING_IMAGE_PATHS['Dump truck'], '/equipment/dump-truck.jpg')
})

test('maps verified Industrial & Special Equipment photos and keeps unresolved types on fallback', () => {
  const industrialTypes = EQUIPMENT_TYPE_TEMPLATES.filter(
    ({ category }) => category === 'Industrial & Special Equipment',
  )
  assert.equal(industrialTypes.length, 14)

  const unresolved = new Set(['Floor scarifier', 'Spray foam rig'])
  const mappedTypes = industrialTypes.filter(({ name }) => !unresolved.has(name))
  const mappedPaths = mappedTypes.map(({ name }) => RENTAL_LISTING_IMAGE_PATHS[name])
  assert.equal(mappedPaths.length, 12)
  assert.ok(mappedPaths.every((path) => path?.startsWith('/equipment/')))
  assert.equal(new Set(mappedPaths).size, 12)

  for (const name of unresolved) {
    assert.equal(
      getRentalListingImage({ name, image_url: EQUIPMENT_PLACEHOLDER_PATH }),
      EQUIPMENT_PLACEHOLDER_PATH,
    )
  }
})

test('keeps saved listing photos and replaces the default placeholder with a matching local photo', () => {
  assert.equal(
    getRentalListingImage({ name: 'Concrete Mixer Truck', image_url: EQUIPMENT_PLACEHOLDER_PATH }),
    '/equipment/concrete-mixer-truck.jpg',
  )
  assert.equal(
    getRentalListingImage({ name: 'Concrete Mixer Truck', image_url: '/uploads/admin-photo.jpg' }),
    '/uploads/admin-photo.jpg',
  )
})

test('unmatched equipment types retain the neutral placeholder fallback', () => {
  const unmappedTypes = EQUIPMENT_TYPE_TEMPLATES.filter(({ name }) =>
    !Object.hasOwn(RENTAL_LISTING_IMAGE_PATHS, name),
  )
  assert.equal(unmappedTypes.length, 2)
  assert.ok(unmappedTypes.every(({ name }) =>
    getRentalListingImage({ name, image_url: EQUIPMENT_PLACEHOLDER_PATH }) === EQUIPMENT_PLACEHOLDER_PATH,
  ))
})
