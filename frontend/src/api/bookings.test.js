import assert from 'node:assert/strict'
import test from 'node:test'

import {
  isDeliveryAddressLockedError,
  confirmBooking,
  toAdminBookingView,
  toBookingView,
  updateBookingDeliveryAddress,
} from './bookings.js'

const bookingRecord = (deliveryAddress = null) => ({
  id: 27,
  customer_id: 4,
  customer_name: 'Customer Example',
  customer_email: 'customer@example.com',
  customer_phone: null,
  equipment_id: 9,
  equipment_name: 'Excavator',
  equipment_category: 'Earthmoving',
  equipment_location: 'Depot',
  image_url: null,
  daily_rate: 250,
  start_date: '2026-12-10',
  end_date: '2026-12-13',
  estimated_delivery_date: '2026-12-11',
  delivery_address: deliveryAddress,
  total_amount: 750,
  booking_status: 'approved',
  created_at: '2026-12-01T10:00:00Z',
})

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

test('booking details load the saved delivery address from the API response', () => {
  const booking = toBookingView(bookingRecord('42 Site Road, Seattle'))
  assert.equal(booking.deliveryAddress, '42 Site Road, Seattle')
  assert.equal(booking.estimatedDeliveryDate, '2026-12-11')
})

test('customer confirmation posts to the booking-specific endpoint', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { ...bookingRecord(), customer_confirmed_at: '2026-12-01T10:00:00Z' } } })
  const result = await confirmBooking(27)
  assert.equal(requests[0].url, '/api/bookings/27/confirm')
  assert.equal(requests[0].options.method, 'POST')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer customer-token')
  assert.equal(result.customer_confirmed_at, '2026-12-01T10:00:00Z')
})

test('booking details have an empty address when none was saved', () => {
  const booking = toBookingView(bookingRecord())
  assert.equal(booking.deliveryAddress, '')
})

test('Admin booking view displays the saved delivery address instead of equipment location', () => {
  const booking = toAdminBookingView({
    ...bookingRecord('ponnani,malappuram'),
    total_amount: '731.25',
  })
  assert.equal(booking.site, 'ponnani,malappuram')
  assert.equal(booking.totalPrice, 731.25)
})

test('Admin booking view does not substitute equipment location when delivery address is missing', () => {
  const booking = toAdminBookingView(bookingRecord())
  assert.equal(booking.site, 'Location not provided')
})

test('saves a new address for the specific booking using the authenticated endpoint', async (t) => {
  const requests = installRequestMocks(t, {
    response: { body: bookingRecord('New Job Site, Seattle') },
  })

  const saved = await updateBookingDeliveryAddress(27, '  New Job Site, Seattle  ')

  assert.equal(requests[0].url, '/api/bookings/27/delivery-address')
  assert.equal(requests[0].options.method, 'PATCH')
  assert.equal(requests[0].options.headers.Authorization, 'Bearer customer-token')
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    delivery_address: 'New Job Site, Seattle',
  })
  assert.equal(toBookingView(saved).deliveryAddress, 'New Job Site, Seattle')
})

test('updates the address on an existing booking without using profile data', async (t) => {
  const requests = installRequestMocks(t, {
    response: { body: bookingRecord('Updated Site Avenue, Tacoma') },
  })
  const existingBooking = toBookingView(bookingRecord('Original Job Site'))
  assert.equal(existingBooking.deliveryAddress, 'Original Job Site')

  const saved = await updateBookingDeliveryAddress(existingBooking.id, 'Updated Site Avenue, Tacoma')

  assert.deepEqual(JSON.parse(requests[0].options.body), {
    delivery_address: 'Updated Site Avenue, Tacoma',
  })
  assert.equal(toBookingView(saved).deliveryAddress, 'Updated Site Avenue, Tacoma')
})

test('rejects an empty address before sending a request', (t) => {
  const requests = installRequestMocks(t, { response: { body: {} } })
  assert.throws(
    () => updateBookingDeliveryAddress(27, ' \t '),
    /Enter a delivery or job site address/,
  )
  assert.equal(requests.length, 0)
})

test('surfaces API errors and identifies bookings locked by mobilization', async (t) => {
  installRequestMocks(t, {
    response: {
      ok: false,
      body: { detail: 'The delivery address cannot be changed after mobilization creation.' },
    },
  })

  await assert.rejects(
    updateBookingDeliveryAddress(27, 'New Site'),
    (error) => {
      assert.equal(error.message, 'The delivery address cannot be changed after mobilization creation.')
      assert.equal(isDeliveryAddressLockedError(error), true)
      return true
    },
  )
  assert.equal(isDeliveryAddressLockedError(new Error('Cannot reach the MECHVO server.')), false)
})
