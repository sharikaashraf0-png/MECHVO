import assert from 'node:assert/strict'
import test from 'node:test'
import { confirmCustomerRentalRequest, listCustomerRentalRequests, submitRentalRequest, updateRentalListing, updateRentalRequest } from './rentalListings.js'

test('updates listing fields through the authenticated Admin PATCH endpoint', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const responseRecord = { id: 7, daily_rate: '1400.00', image_url: '/approved.jpg', is_active: false }
  let request
  globalThis.window = { sessionStorage: { getItem: () => 'admin-session-token' } }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return { ok: true, json: async () => responseRecord }
  }

  try {
    assert.deepEqual(await updateRentalListing(7, {
      daily_rate: 1400,
      image_url: '/approved.jpg',
      is_active: false,
    }), responseRecord)
    assert.equal(request.url, '/api/rental-listings/admin/7')
    assert.equal(request.options.method, 'PATCH')
    assert.equal(request.options.headers.Authorization, 'Bearer admin-session-token')
    assert.deepEqual(JSON.parse(request.options.body), {
      daily_rate: 1400,
      image_url: '/approved.jpg',
      is_active: false,
    })
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('saves multiple listings independently through their own Admin PATCH endpoints', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.window = { sessionStorage: { getItem: () => 'admin-session-token' } }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    const id = Number(url.split('/').at(-1))
    return { ok: true, json: async () => ({ id, daily_rate: String(id * 100), image_url: null, is_active: true }) }
  }

  try {
    const first = await updateRentalListing(7, { daily_rate: 700, image_url: null, is_active: true })
    const second = await updateRentalListing(12, { daily_rate: 1200, image_url: null, is_active: true })
    assert.equal(first.id, 7)
    assert.equal(second.id, 12)
    assert.deepEqual(requests.map(({ url }) => url), [
      '/api/rental-listings/admin/7',
      '/api/rental-listings/admin/12',
    ])
    assert.ok(requests.every(({ options }) => options.method === 'PATCH'))
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('surfaces the backend validation reason when a listing save fails', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  globalThis.window = { sessionStorage: { getItem: () => 'admin-session-token' } }
  globalThis.fetch = async () => ({
    ok: false,
    status: 422,
    json: async () => ({ detail: 'The rental listing values are invalid.' }),
  })

  try {
    await assert.rejects(
      updateRentalListing(7, { daily_rate: 0, image_url: null, is_active: true }),
      /The rental listing values are invalid\./,
    )
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('submits, lists, and confirms a listing request through authenticated request APIs', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.window = { sessionStorage: { getItem: () => 'customer-session-token' } }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, json: async () => ({ id: 41, booking_id: 6 }) }
  }
  try {
    await submitRentalRequest(12, {
      start_date: '2027-01-01', end_date: '2027-01-05',
      delivery_address: 'Site A', notes: 'Long reach', request_key: 'submission-41',
    })

    await listCustomerRentalRequests()
    await confirmCustomerRentalRequest(41)
    assert.deepEqual(requests.map(({ url }) => url), [
      '/api/rental-listings/12/requests',
      '/api/rental-listings/my-requests',
      '/api/rental-listings/requests/41/confirm',
    ])
    assert.equal(requests[0].options.method, 'POST')
    assert.equal(requests[1].options.headers.Authorization, 'Bearer customer-session-token')
    assert.equal(requests[2].options.method, 'POST')
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})

test('sends an admin review reason with the existing rental-request status endpoint', async () => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  let request
  globalThis.window = { sessionStorage: { getItem: () => 'admin-session-token' } }
  globalThis.fetch = async (url, options) => {
    request = { url, options }
    return { ok: true, json: async () => ({ id: 41, status: 'rejected' }) }
  }
  try {
    await updateRentalRequest(41, 'rejected', 'Requested unit unavailable.')
    assert.equal(request.url, '/api/rental-listings/admin/requests/41')
    assert.equal(request.options.method, 'PATCH')
    assert.deepEqual(JSON.parse(request.options.body), {
      status: 'rejected',
      reason: 'Requested unit unavailable.',
    })
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousFetch === undefined) delete globalThis.fetch
    else globalThis.fetch = previousFetch
  }
})
