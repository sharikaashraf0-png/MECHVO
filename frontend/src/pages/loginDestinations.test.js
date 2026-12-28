import assert from 'node:assert/strict'
import test from 'node:test'
import { CUSTOMER_HOME_PATH } from '../features/customer/customerRoutes.js'
import { getLoginDestination, shouldShowCustomerRegistration } from './loginDestinations.js'

test('successful customer login defaults to the Home dashboard', () => {
  assert.equal(getLoginDestination('customer'), CUSTOMER_HOME_PATH)
})

test('successful Admin login keeps its existing dashboard destination', () => {
  assert.equal(getLoginDestination('admin'), '/admin/dashboard')
})

test('only customer login displays the public customer registration link', () => {
  assert.equal(shouldShowCustomerRegistration('admin'), false)
  assert.equal(shouldShowCustomerRegistration('customer'), true)
})
