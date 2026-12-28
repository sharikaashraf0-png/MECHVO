import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createEquipment,
  createEquipmentBatch,
  deleteEquipment,
  getEquipment,
  listEquipment,
  updateEquipment,
} from './equipment.js'

test('creates the requested quantity through the existing physical equipment collection', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const equipment = {
    owner_id: 4,
    name: 'Demolition hammer',
    category: 'Small Equipment & Tools',
    equipment_size: 'Small',
    daily_rate: 1500,
    availability_status: 'available',
  }
  let request

  globalThis.window = { sessionStorage: { getItem: () => 'admin-session-token' } }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return { ok: true, json: async () => [{ id: 41 }, { id: 42 }, { id: 43 }] }
  }

  try {
    assert.deepEqual(await createEquipmentBatch(equipment, 3), [{ id: 41 }, { id: 42 }, { id: 43 }])
    assert.equal(request.url, '/api/equipment/bulk')
    assert.equal(request.options.method, 'POST')
    assert.equal(request.options.headers.Authorization, 'Bearer admin-session-token')
    assert.deepEqual(JSON.parse(request.options.body), { equipment, quantity: 3 })
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('equipment details, add, edit and delete retain their authenticated API requests', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.window = { sessionStorage: { getItem: () => 'admin-session-token' } }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, json: async () => ({ id: 41 }) }
  }

  try {
    await listEquipment()
    await getEquipment(41)
    await createEquipment({ name: 'Loader' })
    await updateEquipment(41, { name: 'Updated loader' })
    await deleteEquipment(41)

    assert.deepEqual(requests.map(({ url, options }) => [url, options.method || 'GET']), [
      ['/api/equipment', 'GET'],
      ['/api/equipment/41', 'GET'],
      ['/api/equipment', 'POST'],
      ['/api/equipment/41', 'PUT'],
      ['/api/equipment/41', 'DELETE'],
    ])
    assert.ok(requests.every(({ options }) => options.headers.Authorization === 'Bearer admin-session-token'))
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})
