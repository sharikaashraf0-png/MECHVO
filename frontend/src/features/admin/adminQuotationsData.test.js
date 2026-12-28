import assert from 'node:assert/strict'
import test from 'node:test'

import {
  ALL_QUOTATIONS,
  addDaysToDateInput,
  buildQuotationCreatePayload,
  calculateQuotationEstimate,
  countAdminQuotations,
  createQuotationAndRefresh,
  filterAdminQuotations,
  formatQuotationMoney,
  formatQuotationMoneyCents,
  getAdminQuotationBookingHref,
  getLocalDateInputValue,
  getAdminQuotationsPageState,
  getQuotationStatusActions,
  loadQuotationFormOptions,
  mapAdminQuotation,
  runQuotationActionExclusively,
  sumAdminQuotationTotals,
  updateQuotationStatusAndRefresh,
} from './adminQuotationsData.js'

const apiQuotation = {
  id: 8,
  quotation_number: 'MECHVO-QT-2026-ABCD12345678',
  customer_id: 14,
  equipment_id: 22,
  booking_id: 45,
  rental_start_date: '2026-12-10',
  rental_end_date: '2026-12-13',
  daily_rate: '125.25',
  rental_days: 3,
  rental_subtotal: '375.75',
  transportation_charge: '10.00',
  mobilization_charge: '5.00',
  other_charges: '2.50',
  discount: '3.25',
  total_amount: '390.00',
  estimated_delivery_date: '2026-12-09',
  status: 'Draft',
  notes: 'Site access must be coordinated.',
  created_at: '2026-12-04T10:00:00',
  updated_at: '2026-12-04T10:00:00',
  customer: {
    id: 14,
    full_name: 'Alex Customer',
    email: 'alex@example.com',
    phone: '+1 555 0100',
    company_name: 'North Works',
  },
  equipment: {
    id: 22,
    name: 'CAT 320 Hydraulic Excavator',
    category: 'Excavator',
    brand: 'Caterpillar',
    model: '320',
    location: 'North Yard',
    daily_rate: '125.25',
    availability_status: 'available',
  },
}

const createForm = {
  customerId: '14',
  equipmentId: '22',
  rentalStartDate: '2026-12-10',
  rentalEndDate: '2026-12-13',
  transportationCharge: '10.00',
  mobilizationCharge: '5.00',
  otherCharges: '2.50',
  discount: '3.25',
  notes: '  Site access details  ',
}

const availableEquipment = {
  id: 22,
  name: 'CAT 320 Hydraulic Excavator',
  category: 'Excavator',
  dailyRate: 125.25,
}

test('loads registered customer choices and filters equipment to available records', async () => {
  const options = await loadQuotationFormOptions(
    async () => [
      {
        id: 14,
        full_name: 'Alex Customer',
        email: 'alex@example.com',
        phone: null,
        company_name: 'North Works',
        is_active: true,
      },
      {
        id: 15,
        full_name: 'Inactive Customer',
        email: 'inactive@example.com',
        phone: null,
        company_name: null,
        is_active: false,
      },
    ],
    async () => [
      {
        id: 22,
        name: 'CAT 320 Hydraulic Excavator',
        category: 'Excavator',
        daily_rate: '125.25',
        availability_status: 'available',
      },
      {
        id: 23,
        name: 'Rented Loader',
        category: 'Loader',
        daily_rate: '80.00',
        availability_status: 'rented',
      },
    ],
  )

  assert.deepEqual(options.customers.map((item) => item.id), [14])
  assert.deepEqual(options.equipment, [availableEquipment])
})

test('propagates customer or equipment loading failures without fallbacks', async () => {
  await assert.rejects(
    loadQuotationFormOptions(
      async () => {
        throw new Error('Customer session expired.')
      },
      async () => [],
    ),
    /Customer session expired/,
  )
})

test('uses the exclusive end date and computes quotation amounts in cents', () => {
  const estimate = calculateQuotationEstimate(
    createForm,
    availableEquipment,
    '2026-12-04',
  )

  assert.deepEqual(estimate, {
    rentalDays: 3,
    rentalSubtotalCents: 37575,
    additionalChargesCents: 1750,
    discountCents: 325,
    totalCents: 39000,
  })
  assert.equal(formatQuotationMoneyCents(estimate.totalCents), '₹390.00')
  assert.equal(
    getLocalDateInputValue(new Date('2026-12-04T00:00:00')),
    '2026-12-04',
  )
  assert.equal(addDaysToDateInput('2026-12-04', 1), '2026-12-05')
})

test('formats quotation amounts in Indian rupees with Indian digit grouping', () => {
  assert.equal(formatQuotationMoney(1234567.89), '₹12,34,567.89')
  assert.equal(formatQuotationMoneyCents(123456789), '₹12,34,567.89')
})

test('builds a supported create payload without client-calculated fields or status', () => {
  assert.deepEqual(
    buildQuotationCreatePayload(createForm, availableEquipment, '2026-12-04'),
    {
      customer_id: 14,
      equipment_id: 22,
      rental_start_date: '2026-12-10',
      rental_end_date: '2026-12-13',
      transportation_charge: '10.00',
      mobilization_charge: '5.00',
      other_charges: '2.50',
      discount: '3.25',
      notes: 'Site access details',
    },
  )
})

test('rejects invalid date ranges, past dates, negative charges, and excessive discounts', () => {
  assert.throws(
    () =>
      calculateQuotationEstimate(
        { ...createForm, rentalEndDate: createForm.rentalStartDate },
        availableEquipment,
        '2026-12-04',
      ),
    /end date must be after/,
  )
  assert.throws(
    () =>
      calculateQuotationEstimate(
        { ...createForm, rentalStartDate: '2026-12-03' },
        availableEquipment,
        '2026-12-04',
      ),
    /cannot be in the past/,
  )
  assert.throws(
    () =>
      calculateQuotationEstimate(
        { ...createForm, otherCharges: '-0.01' },
        availableEquipment,
        '2026-12-04',
      ),
    /non-negative amount/,
  )
  assert.throws(
    () =>
      calculateQuotationEstimate(
        { ...createForm, discount: '999.99' },
        availableEquipment,
        '2026-12-04',
      ),
    /Discount cannot exceed/,
  )
  assert.throws(
    () =>
      calculateQuotationEstimate(
        { ...createForm, discount: '1.001' },
        availableEquipment,
        '2026-12-04',
      ),
    /up to 2 decimals/,
  )
})

test('creates a quotation and refreshes the list using the returned server record', async () => {
  const calls = []
  const result = await createQuotationAndRefresh({
    payload: { customer_id: 14, equipment_id: 22 },
    create: async (payload) => {
      calls.push(['create', payload])
      return apiQuotation
    },
    refresh: async (quotation) => {
      calls.push(['refresh', quotation.id])
    },
  })

  assert.equal(result.quotation.id, apiQuotation.id)
  assert.equal(result.refreshed, true)
  assert.deepEqual(calls, [
    ['create', { customer_id: 14, equipment_id: 22 }],
    ['refresh', apiQuotation.id],
  ])
})

test('keeps the created quotation available when refreshing fails', async () => {
  const result = await createQuotationAndRefresh({
    payload: {},
    create: async () => apiQuotation,
    refresh: async () => {
      throw new Error('Refresh unavailable.')
    },
  })

  assert.equal(result.quotation.id, apiQuotation.id)
  assert.equal(result.refreshed, false)
  assert.match(result.refreshError, /Refresh unavailable/)
})

test('prevents duplicate quotation submissions while a request is pending', async () => {
  let release
  const pending = new Promise((resolve) => {
    release = resolve
  })
  const guard = { current: false }
  let submissions = 0

  const first = runQuotationActionExclusively(guard, async () => {
    submissions += 1
    await pending
  })
  const second = await runQuotationActionExclusively(guard, async () => {
    submissions += 1
  })

  assert.deepEqual(second, { skipped: true })
  assert.equal(submissions, 1)
  release()
  await first
  assert.equal(guard.current, false)
})

test('exposes only the buttons allowed by each quotation status', () => {
  assert.deepEqual(getQuotationStatusActions('Draft'), [
    { status: 'Sent', label: 'Mark as Sent' },
  ])
  assert.deepEqual(getQuotationStatusActions('Sent'), [
    { status: 'Accepted', label: 'Accept Quotation' },
    { status: 'Rejected', label: 'Reject Quotation' },
  ])
  assert.deepEqual(getQuotationStatusActions('Accepted'), [])
  assert.deepEqual(getQuotationStatusActions('Rejected'), [])
  assert.deepEqual(getQuotationStatusActions('Unknown'), [])
})

test('applies Draft to Sent and Sent to Accepted or Rejected through the API', async () => {
  const transitions = [
    ['Draft', 'Sent'],
    ['Sent', 'Accepted'],
    ['Sent', 'Rejected'],
  ]

  for (const [currentStatus, nextStatus] of transitions) {
    const calls = []
    const result = await updateQuotationStatusAndRefresh({
      quotation: mapAdminQuotation({
        ...apiQuotation,
        status: currentStatus,
      }),
      status: nextStatus,
      update: async (id, status) => {
        calls.push(['patch', id, status])
        return { ...apiQuotation, status }
      },
      refresh: async (quotation) => {
        calls.push(['refresh', quotation.status])
      },
    })

    assert.equal(result.quotation.status, nextStatus)
    assert.equal(result.refreshed, true)
    assert.deepEqual(calls, [
      ['patch', apiQuotation.id, nextStatus],
      ['refresh', nextStatus],
    ])
  }
})

test('rejects invalid and terminal quotation status transitions before calling the API', async () => {
  for (const [currentStatus, nextStatus] of [
    ['Draft', 'Accepted'],
    ['Draft', 'Rejected'],
    ['Sent', 'Draft'],
    ['Accepted', 'Rejected'],
    ['Rejected', 'Accepted'],
  ]) {
    let updateCalled = false
    await assert.rejects(
      updateQuotationStatusAndRefresh({
        quotation: mapAdminQuotation({
          ...apiQuotation,
          status: currentStatus,
        }),
        status: nextStatus,
        update: async () => {
          updateCalled = true
          throw new Error('Invalid transition must not call the API.')
        },
        refresh: async () => {},
      }),
      /cannot move/,
    )
    assert.equal(updateCalled, false)
  }
})

test('propagates status API errors and refreshes using the updated server response', async () => {
  const draft = mapAdminQuotation({ ...apiQuotation, status: 'Draft' })
  await assert.rejects(
    updateQuotationStatusAndRefresh({
      quotation: draft,
      status: 'Sent',
      update: async () => {
        throw new Error('Status request failed.')
      },
      refresh: async () => {},
    }),
    /Status request failed/,
  )

  const result = await updateQuotationStatusAndRefresh({
    quotation: draft,
    status: 'Sent',
    update: async () => ({ ...apiQuotation, status: 'Sent' }),
    refresh: async () => {
      throw new Error('List refresh failed.')
    },
  })
  assert.equal(result.quotation.status, 'Sent')
  assert.equal(result.refreshed, false)
  assert.match(result.refreshError, /List refresh failed/)
})

test('prevents duplicate quotation status updates while the first request is pending', async () => {
  let release
  const pending = new Promise((resolve) => {
    release = resolve
  })
  const guard = { current: false }
  let updateCalls = 0
  const request = () =>
    runQuotationActionExclusively(guard, async () => {
      updateCalls += 1
      await updateQuotationStatusAndRefresh({
        quotation: mapAdminQuotation({ ...apiQuotation, status: 'Draft' }),
        status: 'Sent',
        update: async () => {
          await pending
          return { ...apiQuotation, status: 'Sent' }
        },
        refresh: async () => {},
      })
    })

  const first = request()
  const second = await request()
  assert.deepEqual(second, { skipped: true })
  assert.equal(updateCalls, 1)
  release()
  await first
  assert.equal(guard.current, false)
})

test('maps quotation, customer, equipment, and calculated API fields', () => {
  const quotation = mapAdminQuotation(apiQuotation)

  assert.equal(quotation.id, 8)
  assert.equal(quotation.quotationNumber, apiQuotation.quotation_number)
  assert.equal(quotation.customer.fullName, 'Alex Customer')
  assert.equal(quotation.customer.email, 'alex@example.com')
  assert.equal(quotation.customerId, quotation.customer.id)
  assert.equal(quotation.bookingId, 45)
  assert.equal(quotation.estimatedDeliveryDate, apiQuotation.estimated_delivery_date)
  assert.equal(quotation.createdAt, apiQuotation.created_at)
  assert.equal(quotation.updatedAt, apiQuotation.updated_at)
  assert.equal(quotation.equipment.name, 'CAT 320 Hydraulic Excavator')
  assert.equal(quotation.rentalDays, 3)
  assert.equal(quotation.totalAmount, 390)
  assert.equal('taxRate' in quotation, false)
  assert.equal('equipmentImage' in quotation, false)
})

test('rejects malformed or incomplete quotation API responses', () => {
  assert.throws(
    () => mapAdminQuotation({ ...apiQuotation, status: 'Pending' }),
    /unsupported quotation status/,
  )
  assert.throws(
    () => mapAdminQuotation({ ...apiQuotation, equipment: null }),
    /incomplete quotation details/,
  )
  assert.throws(
    () => mapAdminQuotation({ ...apiQuotation, total_amount: 'invalid' }),
    /invalid total amount/,
  )
  assert.throws(
    () => mapAdminQuotation({
      ...apiQuotation,
      customer: { ...apiQuotation.customer, id: 15 },
    }),
    /customer did not match/,
  )
})

test('reports loading, error, empty, and ready list states', () => {
  assert.equal(
    getAdminQuotationsPageState({
      loading: true,
      error: '',
      quotations: [],
    }),
    'loading',
  )
  assert.equal(
    getAdminQuotationsPageState({
      loading: false,
      error: 'Request failed',
      quotations: [],
    }),
    'error',
  )
  assert.equal(
    getAdminQuotationsPageState({
      loading: false,
      error: '',
      quotations: [],
    }),
    'empty',
  )
  assert.equal(
    getAdminQuotationsPageState({
      loading: false,
      error: '',
      quotations: [mapAdminQuotation(apiQuotation)],
    }),
    'ready',
  )
})

test('filters by status and searches real quotation, customer, and equipment data', () => {
  const draft = mapAdminQuotation(apiQuotation)
  const accepted = mapAdminQuotation({
    ...apiQuotation,
    id: 9,
    quotation_number: 'MECHVO-QT-2026-XYZ987654321',
    status: 'Accepted',
    customer: {
      ...apiQuotation.customer,
      full_name: 'Sam Customer',
      company_name: 'South Co',
    },
  })

  assert.deepEqual(filterAdminQuotations([draft, accepted], 'Draft', ''), [
    draft,
  ])
  assert.deepEqual(
    filterAdminQuotations([draft, accepted], ALL_QUOTATIONS, 'north works'),
    [draft],
  )
  assert.deepEqual(
    filterAdminQuotations(
      [draft, accepted],
      ALL_QUOTATIONS,
      'CAT 320 hydraulic excavator',
    ),
    [draft, accepted],
  )
  assert.deepEqual(filterAdminQuotations([draft, accepted], ALL_QUOTATIONS, 'BK-45'), [
    draft,
    accepted,
  ])
  assert.deepEqual(filterAdminQuotations([draft], ALL_QUOTATIONS, 'QT-8'), [
    draft,
  ])
  assert.deepEqual(filterAdminQuotations([draft], ALL_QUOTATIONS, 'alex@example.com'), [
    draft,
  ])
})

test('shows a booking action only for quotations with a valid linked booking', () => {
  const quotation = mapAdminQuotation(apiQuotation)
  const href = getAdminQuotationBookingHref(quotation)

  assert.equal(href, '/admin/bookings?bookingId=45')
  assert.equal(
    getAdminQuotationBookingHref({ bookingId: 19 }),
    '/admin/bookings?bookingId=19',
  )
  assert.equal(getAdminQuotationBookingHref({ bookingId: null }), null)
  assert.equal(getAdminQuotationBookingHref({ bookingId: 0 }), null)
})

test('counts statuses and sums stored API totals to the cent', () => {
  const draft = mapAdminQuotation(apiQuotation)
  const accepted = mapAdminQuotation({
    ...apiQuotation,
    id: 9,
    status: 'Accepted',
    total_amount: '0.10',
  })

  assert.deepEqual(countAdminQuotations([draft, accepted]), {
    all: 2,
    draft: 1,
    sent: 0,
    accepted: 1,
    rejected: 0,
  })
  assert.equal(sumAdminQuotationTotals([draft, accepted]), 390.1)
})
