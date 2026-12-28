import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addCustomerBookings,
  filterAdminCustomers,
  formatCustomerDate,
  getAdminCustomerCounts,
  loadAdminCustomerBookings,
  loadAdminCustomers,
} from './adminCustomerUtils.js'

const apiCustomers = [
  {
    id: 12,
    full_name: 'Jordan Lee',
    email: 'jordan@example.com',
    phone: '+1 206 555 0100',
    company_name: 'North Works',
    created_at: '2026-12-01T10:00:00Z',
    is_active: true,
  },
  {
    id: 9,
    full_name: 'Taylor Kim',
    email: 'taylor@example.com',
    phone: null,
    company_name: null,
    created_at: '2026-11-28T10:00:00Z',
    is_active: false,
  },
]

test('loads only records returned by the API and maps nullable account fields', async () => {
  const customers = await loadAdminCustomers(async () => apiCustomers)
  assert.deepEqual(customers, [
    {
      id: 12,
      name: 'Jordan Lee',
      email: 'jordan@example.com',
      phone: '+1 206 555 0100',
      company: 'North Works',
      registrationDate: '2026-12-01T10:00:00Z',
      status: 'Active',
    },
    {
      id: 9,
      name: 'Taylor Kim',
      email: 'taylor@example.com',
      phone: '',
      company: '',
      registrationDate: '2026-11-28T10:00:00Z',
      status: 'Inactive',
    },
  ])
})

test('propagates API errors and invalid response shapes without sample fallbacks', async () => {
  await assert.rejects(
    loadAdminCustomers(async () => { throw new Error('Customer API unavailable.') }),
    /Customer API unavailable/,
  )
  await assert.rejects(
    loadAdminCustomers(async () => null),
    /expected format/,
  )
  assert.deepEqual(await loadAdminCustomers(async () => []), [])
})

test('counts and filters real active and inactive accounts', async () => {
  const customers = await loadAdminCustomers(async () => apiCustomers)
  assert.deepEqual(getAdminCustomerCounts(customers), { all: 2, active: 1, inactive: 1 })
  assert.deepEqual(filterAdminCustomers(customers, 'jordan', 'All').map((item) => item.id), [12])
  assert.deepEqual(filterAdminCustomers(customers, 'JORDAN@EXAMPLE.COM', 'All').map((item) => item.id), [12])
  assert.deepEqual(filterAdminCustomers(customers, '12', 'All').map((item) => item.id), [12])
  assert.deepEqual(filterAdminCustomers(customers, '', 'Inactive').map((item) => item.id), [9])
  assert.deepEqual(filterAdminCustomers(customers, 'taylor', 'Active'), [])
})

test('joins existing booking API records to customers using only booking history fields', async () => {
  const bookingsByCustomer = await loadAdminCustomerBookings(async () => [
    {
      id: 32,
      customer_id: 12,
      equipment_name: 'Mini excavator',
      start_date: '2026-12-10',
      end_date: '2026-12-14',
      booking_status: 'pending',
      created_at: '2026-12-03T10:00:00Z',
      delivery_address: 'Private job site',
      total_amount: '5000.00',
    },
    {
      id: 31,
      customer_id: 12,
      equipment_name: 'Plate compactor',
      start_date: '2026-11-10',
      end_date: '2026-11-12',
      booking_status: 'completed',
      created_at: '2026-11-01T10:00:00Z',
    },
    { id: 30, customer_id: null, equipment_name: 'Ignored record' },
  ])
  const customers = addCustomerBookings(await loadAdminCustomers(async () => apiCustomers), bookingsByCustomer)

  assert.equal(customers[0].bookings.length, 2)
  assert.deepEqual(customers[0].bookings[0], {
    id: 32,
    equipmentName: 'Mini excavator',
    startDate: '2026-12-10',
    endDate: '2026-12-14',
    status: 'pending',
    createdAt: '2026-12-03T10:00:00Z',
  })
  assert.deepEqual(customers[1].bookings, [])
  assert.equal('delivery_address' in customers[0].bookings[0], false)
  assert.equal('total_amount' in customers[0].bookings[0], false)
})

test('reports booking API errors and rejects invalid booking responses', async () => {
  await assert.rejects(
    loadAdminCustomerBookings(async () => { throw new Error('Booking API unavailable.') }),
    /Booking API unavailable/,
  )
  await assert.rejects(
    loadAdminCustomerBookings(async () => null),
    /expected format/,
  )
})

test('formats server registration dates and safely handles missing or invalid values', () => {
  assert.equal(formatCustomerDate('2026-12-01T10:00:00Z'), 'Dec 1, 2026')
  assert.equal(formatCustomerDate(null), '—')
  assert.equal(formatCustomerDate('not a date'), '—')
})
