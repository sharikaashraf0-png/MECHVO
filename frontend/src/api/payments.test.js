import assert from 'node:assert/strict'
import test from 'node:test'
import { createCustomerPaymentRequest } from './payments.js'

test('submits an idempotent customer offline payment request to the existing payments API', async (t) => {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.window = { sessionStorage: { getItem: () => 'customer-token' } }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return { ok: true, json: async () => ({ id: 41, payment_status: 'pending' }) }
  }
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    globalThis.fetch = previousFetch
  })

  await createCustomerPaymentRequest({
    booking_id: 15,
    payment_method: 'Bank Transfer',
    idempotency_key: 'BK-15-request-key',
  })

  assert.equal(requests[0].url, '/api/payments/requests')
  assert.equal(requests[0].options.method, 'POST')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer customer-token')
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    booking_id: 15,
    payment_method: 'Bank Transfer',
    idempotency_key: 'BK-15-request-key',
  })
})

