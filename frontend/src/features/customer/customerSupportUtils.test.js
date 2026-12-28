import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createSubmissionGuard,
  loadCustomerSupportRequests,
  submitCustomerSupportRequest,
  toSupportRequestView,
  validateSupportRequest,
} from './customerSupportUtils.js'

const requestRecord = {
  id: 8,
  request_number: 'SR-AB12CD34EF56',
  subject: 'Booking date question',
  category: 'Booking or cancellation',
  message: 'Please help me review my dates.',
  status: 'In Progress',
  admin_response: 'Please check the booking page for the updated schedule.',
  created_at: '2026-12-02T10:00:00Z',
  updated_at: '2026-12-02T11:00:00Z',
}

test('loads and maps support requests from the API', async () => {
  const records = await loadCustomerSupportRequests(async () => [requestRecord])
  assert.equal(records.length, 1)
  assert.equal(toSupportRequestView(records[0]).requestNumber, requestRecord.request_number)
})

test('propagates API errors without using a local fallback', async () => {
  await assert.rejects(
    loadCustomerSupportRequests(async () => { throw new Error('Please sign in again.') }),
    /Please sign in again/,
  )
})

test('submits trimmed request details and returns the saved server record', async () => {
  let submitted
  const result = await submitCustomerSupportRequest(async (payload) => {
    submitted = payload
    return requestRecord
  }, {
    subject: '  Booking date question  ',
    category: 'Booking or cancellation',
    message: '  Please help me review my dates.  ',
  })

  assert.deepEqual(submitted, {
    subject: 'Booking date question',
    category: 'Booking or cancellation',
    message: 'Please help me review my dates.',
  })
  assert.equal(result.requestNumber, requestRecord.request_number)
  assert.equal(result.status, 'In Progress')
})

test('validates required fields and accepted categories before submission', async () => {
  assert.match(validateSupportRequest({ subject: ' ', category: 'Other question', message: 'Text' }), /subject/)
  assert.match(validateSupportRequest({ subject: 'Valid', category: '', message: 'Text' }), /category/)
  assert.match(validateSupportRequest({ subject: 'Valid', category: 'Other question', message: ' ' }), /message/)
  assert.match(validateSupportRequest({ subject: 'Valid', category: 'Unknown', message: 'Text' }), /category/)

  let wasCalled = false
  await assert.rejects(
    submitCustomerSupportRequest(async () => { wasCalled = true }, {
      subject: '',
      category: 'Other question',
      message: 'Text',
    }),
    /subject/,
  )
  assert.equal(wasCalled, false)
})

test('maps request history status and admin response from the API record', () => {
  const view = toSupportRequestView(requestRecord)

  assert.equal(view.requestNumber, 'SR-AB12CD34EF56')
  assert.equal(view.status, 'In Progress')
  assert.equal(view.adminResponse, 'Please check the booking page for the updated schedule.')
  assert.equal(view.createdAt, requestRecord.created_at)
})

test('prevents duplicate submissions while a request is pending', async () => {
  const guard = createSubmissionGuard()
  let release
  let calls = 0
  const first = guard.run(() => {
    calls += 1
    return new Promise((resolve) => { release = resolve })
  })

  const duplicate = await guard.run(async () => { calls += 1 })
  assert.equal(duplicate, false)
  assert.equal(calls, 1)
  release()
  assert.equal(await first, true)
  assert.equal(await guard.run(async () => { calls += 1 }), true)
  assert.equal(calls, 2)
})

test('releases the duplicate-submit guard after a failed request', async () => {
  const guard = createSubmissionGuard()
  await assert.rejects(guard.run(async () => { throw new Error('API error') }), /API error/)
  assert.equal(await guard.run(async () => {}), true)
})
