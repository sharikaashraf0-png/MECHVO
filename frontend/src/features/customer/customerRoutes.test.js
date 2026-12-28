import assert from 'node:assert/strict'
import test from 'node:test'

import { CUSTOMER_HOME_PATH, customerRoutes } from './customerRoutes.js'

test('Customer navigation keeps every existing route in its logical group', () => {
  const expectedGroups = {
    Home: ['/customer/dashboard'],
    Rentals: [
      '/customer/equipment',
      '/customer/book-equipment',
      '/customer/my-bookings',
      '/customer/mobilizations',
    ],
    Finance: ['/customer/payments', '/customer/ai-pricing'],
    'My Account': [
      '/customer/documents',
      '/customer/notifications',
      '/customer/profile',
    ],
    Help: ['/customer/ai-assistant', '/customer/help-support'],
  }
  const actualGroups = customerRoutes.reduce((groups, route) => {
    groups[route.group] = [...(groups[route.group] || []), route]
    return groups
  }, {})

  assert.deepEqual(
    Object.fromEntries(Object.entries(actualGroups).map(([group, routes]) => [
      group,
      routes.map((route) => route.path),
    ])),
    expectedGroups,
  )
  assert.ok(customerRoutes.every((route) => route.label && route.icon))
  assert.equal(new Set(customerRoutes.map((route) => route.path)).size, customerRoutes.length)
  const homeRoute = customerRoutes.find((route) => route.label === 'Home')
  assert.equal(homeRoute.path, CUSTOMER_HOME_PATH)
  assert.equal(homeRoute.group, 'Home')
  assert.equal(customerRoutes.some((route) => route.label === 'Dashboard'), false)
})
