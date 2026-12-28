import assert from 'node:assert/strict'
import test from 'node:test'

import {
  acknowledgeCustomerDelivery,
  getCustomerMobilization,
  listCustomerMobilizations,
} from './customerMobilizations.js'

function installRequestMocks(t, { response, accessToken = 'customer-token' }) {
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

test('lists customer mobilizations with the authenticated request client', async (t) => {
  const records = [{ id: 12, status: 'dispatched' }]
  const requests = installRequestMocks(t, {
    response: { body: records },
  })

  assert.deepEqual(await listCustomerMobilizations(), records)
  assert.equal(requests[0].url, '/api/customer/mobilizations')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer customer-token')
})

test('loads one customer mobilization using an encoded identifier', async (t) => {
  const requests = installRequestMocks(t, {
    response: { body: { id: '12/unsafe' } },
  })

  await getCustomerMobilization('12/unsafe')

  assert.equal(requests[0].url, '/api/customer/mobilizations/12%2Funsafe')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer customer-token')
})

test('posts only the customer acknowledgment fields', async (t) => {
  const acknowledgment = {
    outcome: 'received_with_issues',
    comment: 'A hydraulic warning is visible.',
  }
  const requests = installRequestMocks(t, {
    response: { body: { id: 6, ...acknowledgment } },
  })

  await acknowledgeCustomerDelivery(12, acknowledgment)

  assert.equal(
    requests[0].url,
    '/api/customer/mobilizations/12/delivery-acknowledgment',
  )
  assert.equal(requests[0].options.method, 'POST')
  assert.deepEqual(JSON.parse(requests[0].options.body), acknowledgment)
  assert.equal(requests[0].options.headers.Authorization, 'Bearer customer-token')
})

test('surfaces customer mobilization API errors', async (t) => {
  installRequestMocks(t, {
    response: {
      ok: false,
      body: { detail: 'Delivery must be verified before it can be acknowledged.' },
    },
  })

  await assert.rejects(
    acknowledgeCustomerDelivery(12, { outcome: 'received' }),
    /Delivery must be verified/,
  )
})

test('requires a current authenticated session', async (t) => {
  installRequestMocks(t, {
    response: { body: [] },
    accessToken: null,
  })

  assert.throws(
    () => listCustomerMobilizations(),
    /Please sign in again to continue/,
  )
})
