import assert from 'node:assert/strict'
import test from 'node:test'
import {
  customerProfileUpdate,
  toCustomerProfileForm,
} from './customerProfileUtils.js'

test('maps existing profiles with nullable optional values without inventing data', () => {
  assert.deepEqual(toCustomerProfileForm({
    full_name: 'Existing Customer',
    email: 'existing@example.com',
    phone: null,
    company_name: null,
    delivery_address: null,
  }), {
    full_name: 'Existing Customer',
    email: 'existing@example.com',
    phone: '',
    company_name: '',
    delivery_address: '',
  })
})

test('prepares trimmed profile fields and represents an empty company as null', () => {
  const fullAddress = `  ${'Long delivery address '.repeat(100)}`
  const update = customerProfileUpdate({
    full_name: ' Customer Name ',
    email: ' customer@example.com ',
    phone: ' +1 206 555 0100 ',
    company_name: '   ',
    delivery_address: `${fullAddress} `,
  })

  assert.equal(update.full_name, 'Customer Name')
  assert.equal(update.email, 'customer@example.com')
  assert.equal(update.phone, '+1 206 555 0100')
  assert.equal(update.company_name, null)
  assert.equal(update.delivery_address, fullAddress.trim())
  assert.equal(update.delivery_address.length, fullAddress.trim().length)
})
