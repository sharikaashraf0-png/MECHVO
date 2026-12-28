import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createAdminQuotation,
  getAdminBookingQuotation,
  getAdminRentalRequestQuotation,
  getCustomerBookingQuotation,
  getCustomerRentalRequestQuotation,
  listAdminQuotations,
  updateAdminQuotationStatus,
  respondToCustomerBookingQuotation,
  saveAdminBookingQuotationDraft,
  saveAdminRentalRequestQuotationDraft,
} from './adminQuotations.js'

function installRequestMocks(t, { response, accessToken = 'test-token' }) {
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
      json: async () => response.body ?? [],
    }
  }

  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    globalThis.fetch = previousFetch
  })

  return requests
}

test('loads quotations using the authenticated Admin endpoint', async (t) => {
  const record = { id: 8, quotation_number: 'MECHVO-QT-2026-ABCD12345678' }
  const requests = installRequestMocks(t, {
    response: { body: [record] },
  })

  assert.deepEqual(await listAdminQuotations(), [record])
  assert.equal(requests[0].url, '/api/admin/quotations')
  assert.equal(
    requests[0].options.headers.Authorization,
    'Bearer test-token',
  )
})

test('supports authenticated status filtering', async (t) => {
  const requests = installRequestMocks(t, { response: { body: [] } })

  assert.deepEqual(await listAdminQuotations('Draft'), [])
  assert.equal(requests[0].url, '/api/admin/quotations?status=Draft')
})

test('Admin saves and loads the single Draft quotation linked to a booking', async (t) => {
  const draft = { transportation_charge: '10.00', notes: 'Terms' }
  const requests = installRequestMocks(t, { response: { body: { id: 12, status: 'Draft' } } })
  await saveAdminBookingQuotationDraft(45, draft)
  await getAdminBookingQuotation(45)
  assert.equal(requests[0].url, '/api/admin/quotations/booking/45')
  assert.equal(requests[0].options.method, 'POST')
  assert.deepEqual(JSON.parse(requests[0].options.body), draft)
  assert.equal(requests[1].url, '/api/admin/quotations/booking/45')
})

test('Admin saves and loads a quotation linked to a rental request', async (t) => {
  const draft = {
    daily_rate: '1500.00',
    estimated_delivery_date: '2027-01-03',
    transportation_charge: '25.00',
    notes: 'Terms',
  }
  const requests = installRequestMocks(t, { response: { body: { id: 21, status: 'Draft' } } })
  await saveAdminRentalRequestQuotationDraft(63, draft)
  await getAdminRentalRequestQuotation(63)
  assert.equal(requests[0].url, '/api/admin/quotations/rental-request/63')
  assert.equal(requests[0].options.method, 'POST')
  assert.deepEqual(JSON.parse(requests[0].options.body), draft)
  assert.equal(requests[1].url, '/api/admin/quotations/rental-request/63')
})

test('Customer loads and responds to the quotation for the same booking', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { status: 'Accepted' } } })
  await getCustomerBookingQuotation(45)
  await respondToCustomerBookingQuotation(45, 'Accepted')
  assert.equal(requests[0].url, '/api/customer/bookings/45/quotation')
  assert.equal(requests[1].url, '/api/customer/bookings/45/quotation/response')
  assert.equal(requests[1].options.method, 'POST')
  assert.deepEqual(JSON.parse(requests[1].options.body), { status: 'Accepted' })
})

test('Customer loads the quotation for the selected rental request', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { status: 'Sent' } } })
  await getCustomerRentalRequestQuotation(63)
  assert.equal(requests[0].url, '/api/customer/rental-requests/63/quotation')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer test-token')
})

test('creates a quotation through the authenticated endpoint with supported inputs', async (t) => {
  const payload = {
    customer_id: 3,
    equipment_id: 7,
    rental_start_date: '2026-12-10',
    rental_end_date: '2026-12-12',
    transportation_charge: '12.50',
    mobilization_charge: '0.00',
    other_charges: '0.00',
    discount: '2.50',
  }
  const requests = installRequestMocks(t, {
    response: { body: { id: 9, status: 'Draft' } },
  })

  await createAdminQuotation(payload)

  assert.equal(requests[0].url, '/api/admin/quotations')
  assert.equal(requests[0].options.method, 'POST')
  assert.deepEqual(JSON.parse(requests[0].options.body), payload)
  assert.equal(
    requests[0].options.headers.Authorization,
    'Bearer test-token',
  )
})

test('propagates quotation API errors', async (t) => {
  installRequestMocks(t, {
    response: {
      ok: false,
      body: { detail: 'Only Admin accounts can view quotations.' },
    },
  })

  await assert.rejects(
    listAdminQuotations(),
    /Only Admin accounts can view quotations/,
  )
})

test('surfaces quotation creation API errors', async (t) => {
  installRequestMocks(t, {
    response: {
      ok: false,
      body: { detail: 'The selected equipment is not currently available.' },
    },
  })

  await assert.rejects(
    createAdminQuotation({ equipment_id: 7 }),
    /selected equipment is not currently available/,
  )
})

test('updates quotation using PATCH with only the requested status', async (t) => {
  const requests = installRequestMocks(t, {
    response: { body: { id: 8, status: 'Sent' } },
  })

  await updateAdminQuotationStatus(8, 'Sent')

  assert.equal(requests[0].url, '/api/admin/quotations/8')
  assert.equal(requests[0].options.method, 'PATCH')
  assert.deepEqual(JSON.parse(requests[0].options.body), { status: 'Sent' })
  assert.equal(
    requests[0].options.headers.Authorization,
    'Bearer test-token',
  )
})

test('surfaces quotation status update API errors', async (t) => {
  installRequestMocks(t, {
    response: {
      ok: false,
      body: { detail: 'A quotation cannot move from Draft to Accepted.' },
    },
  })

  await assert.rejects(
    updateAdminQuotationStatus(8, 'Accepted'),
    /cannot move from Draft to Accepted/,
  )
})

test('requires a current authenticated session', async (t) => {
  installRequestMocks(t, {
    response: { body: [] },
    accessToken: null,
  })

  assert.throws(
    () => listAdminQuotations(),
    /Please sign in again to continue/,
  )
})
