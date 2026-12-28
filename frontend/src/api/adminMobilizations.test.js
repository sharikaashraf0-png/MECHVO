import assert from 'node:assert/strict'
import test from 'node:test'

import {
  cancelMobilization,
  collectMobilization,
  completeMobilizationReturn,
  createMobilizationFromBooking,
  createMobilizationInspection,
  dispatchMobilization,
  getAdminMobilization,
  getMobilizationInspection,
  listAdminMobilizations,
  listMobilizationInspections,
  scheduleMobilizationReturn,
  updateMobilizationPlan,
  verifyMobilizationDelivery,
} from './adminMobilizations.js'

function installRequestMocks(t, { response, accessToken = 'admin-token' }) {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const requests = []

  globalThis.window = {
    sessionStorage: {
      getItem: () => accessToken,
    },
  }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return {
      ok: response.ok ?? true,
      json: async () => response.body ?? {},
    }
  }

  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    globalThis.fetch = previousFetch
  })

  return requests
}

test('lists and reads Admin mobilizations with the authenticated client', async (t) => {
  const requests = installRequestMocks(t, { response: { body: [] } })

  await listAdminMobilizations()
  await getAdminMobilization(42)
  await listMobilizationInspections(42)
  await getMobilizationInspection(42, 17)

  assert.deepEqual(requests.map(({ url }) => url), [
    '/api/admin/mobilizations',
    '/api/admin/mobilizations/42',
    '/api/admin/mobilizations/42/inspections',
    '/api/admin/mobilizations/42/inspections/17',
  ])
  assert.ok(requests.every(({ options }) => options.headers.Authorization === 'Bearer admin-token'))
})

test('creates mobilizations from a booking and updates only plan fields', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { id: 8 } } })
  const plan = {
    driver_name: 'R. Driver',
    scheduled_dispatch_at: '2026-12-10T09:00:00Z',
  }

  await createMobilizationFromBooking(11)
  await updateMobilizationPlan(8, plan)

  assert.equal(requests[0].url, '/api/admin/mobilizations/from-booking/11')
  assert.equal(requests[0].options.method, 'POST')
  assert.equal(requests[0].options.body, undefined)
  assert.equal(requests[1].options.method, 'PATCH')
  assert.deepEqual(JSON.parse(requests[1].options.body), plan)
})

test('creates a pending mobilization with an initial estimated delivery schedule', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { id: 19 } } })
  const initialPlan = { scheduled_delivery_at: '2027-01-01T06:30:00Z' }

  await createMobilizationFromBooking(15, initialPlan)

  assert.equal(requests[0].url, '/api/admin/mobilizations/from-booking/15')
  assert.equal(requests[0].options.method, 'POST')
  assert.deepEqual(JSON.parse(requests[0].options.body), initialPlan)
})

test('creates inspections and invokes the supported workflow endpoints', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { id: 12 } } })
  const inspection = {
    result: 'issues_found',
    observations: 'Delivery check requires confirmation.',
    checklist_items: [],
  }

  await createMobilizationInspection(8, 'delivery', inspection, 'delivery-save-key-1')
  await dispatchMobilization(8, { note: 'Dispatch approved.' })
  await verifyMobilizationDelivery(8, { confirm_delivery_with_issues: true })
  await scheduleMobilizationReturn(8, {
    scheduled_collection_at: '2026-12-12T10:00:00Z',
  })
  await collectMobilization(8)
  await completeMobilizationReturn(8)
  await cancelMobilization(8, { note: 'Cancellation request approved.' })

  assert.deepEqual(
    requests.map(({ url, options }) => [url, options.method]),
    [
      ['/api/admin/mobilizations/8/inspections/delivery', 'POST'],
      ['/api/admin/mobilizations/8/dispatch', 'POST'],
      ['/api/admin/mobilizations/8/deliver', 'POST'],
      ['/api/admin/mobilizations/8/schedule-return', 'POST'],
      ['/api/admin/mobilizations/8/collect', 'POST'],
      ['/api/admin/mobilizations/8/complete-return', 'POST'],
      ['/api/admin/mobilizations/8/cancel', 'POST'],
    ],
  )
  assert.deepEqual(JSON.parse(requests[0].options.body), inspection)
  assert.equal(requests[0].options.headers['Idempotency-Key'], 'delivery-save-key-1')
  assert.deepEqual(JSON.parse(requests[2].options.body), { confirm_delivery_with_issues: true })
})

test('rejects unsupported inspection types and surfaces API errors', async (t) => {
  const requests = installRequestMocks(t, {
    response: {
      ok: false,
      body: { detail: 'A passing dispatch inspection is required before dispatch.' },
    },
  })

  assert.throws(
    () => createMobilizationInspection(8, 'unknown', {}),
    /Unsupported mobilization inspection type/,
  )
  assert.throws(
    () => createMobilizationInspection(8, 'dispatch', {}, ''),
    /idempotency key is required/,
  )
  assert.equal(requests.length, 0)
  await assert.rejects(dispatchMobilization(8), /A passing dispatch inspection is required/)
})

test('requires a current authenticated Admin session', (t) => {
  installRequestMocks(t, { response: { body: [] }, accessToken: null })
  assert.throws(listAdminMobilizations, /Please sign in again to continue/)
})
