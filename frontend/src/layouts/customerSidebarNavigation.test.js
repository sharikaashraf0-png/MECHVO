import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { adminRoutes } from '../features/admin/adminRoutes.js'
import { customerRoutes } from '../features/customer/customerRoutes.js'

const sidebarCss = readFileSync(new URL('./PortalLayout.css', import.meta.url), 'utf8')
import {
  confirmCustomerLogout,
  CUSTOMER_BOTTOM_NAV_PATHS,
  CUSTOMER_LOGOUT_PATH,
  getCustomerSidebarNavigation,
} from './customerSidebarNavigation.js'

test('customer sidebar places My Documents next to Payments', () => {
  const navigation = getCustomerSidebarNavigation(customerRoutes)

  assert.deepEqual(navigation.main.map(({ label, path }) => [label, path]), [
    ['Home', '/customer/dashboard'],
    ['Equipment', '/customer/equipment'],
    ['My Bookings', '/customer/my-bookings'],
    ['Price Estimator', '/customer/ai-pricing'],
    ['Payments', '/customer/payments'],
    ['My Documents', '/customer/documents'],
    ['My Profile', '/customer/profile'],
  ])
  assert.equal(navigation.main.length, 7)
})

test('Help & Support and Logout stay in the separate bottom area', () => {
  const navigation = getCustomerSidebarNavigation(customerRoutes)

  assert.deepEqual(navigation.bottom.map(({ label, path }) => [label, path]), [
    ['Help & Support', CUSTOMER_BOTTOM_NAV_PATHS[0]],
  ])
  assert.equal(CUSTOMER_LOGOUT_PATH, '/login')
})

test('My Documents uses the existing customer Documents route and appears in the sidebar', () => {
  const paths = new Set(customerRoutes.map(({ path }) => path))
  const visiblePaths = new Set([
    ...getCustomerSidebarNavigation(customerRoutes).main.map(({ path }) => path),
    ...getCustomerSidebarNavigation(customerRoutes).bottom.map(({ path }) => path),
  ])

  assert.ok(paths.has('/customer/documents'), 'the existing Documents page remains routed')
  assert.ok(visiblePaths.has('/customer/documents'), 'My Documents is in the customer sidebar')
  assert.ok(visiblePaths.has('/customer/payments'), 'Payments remains beside My Documents')
  assert.equal(customerRoutes.find(({ path }) => path === '/customer/documents').label, 'My Documents')
  assert.ok(paths.has('/customer/notifications'), '/customer/notifications remains routed')
  assert.equal(visiblePaths.has('/customer/notifications'), false)
  for (const path of ['/customer/book-equipment', '/customer/mobilizations', '/customer/ai-assistant']) {
    assert.ok(paths.has(path), `${path} remains routed`)
  }
})

test('customer main navigation scrolls independently with no horizontal overflow', () => {
  assert.match(sidebarCss, /\.portal-customer-sidebar>\.portal-customer-nav\s*\{[^}]*overflow-x:hidden[^}]*overflow-y:auto/s)
  assert.match(sidebarCss, /\.portal-customer-sidebar\s*\{[^}]*box-sizing:border-box[^}]*height:100vh[^}]*height:100dvh[^}]*overflow:hidden/s)
  assert.match(sidebarCss, /\.portal-customer-sidebar>\.portal-customer-nav\s*\{[^}]*flex:1 1 0[^}]*min-height:0[^}]*-webkit-overflow-scrolling:touch[^}]*touch-action:pan-y/s)
  assert.match(sidebarCss, /\.portal-customer-sidebar \.portal-sidebar-header\s*\{[^}]*flex:0 0 auto/s)
  assert.match(sidebarCss, /\.portal-customer-nav-bottom\s*\{[^}]*flex:0 0 auto/s)
  assert.match(sidebarCss, /\.portal-customer-nav \.portal-nav-link\s*\{[^}]*font-size:13px/s)
})

test('logout only clears the customer session after confirmation', () => {
  let clearCount = 0
  assert.equal(confirmCustomerLogout(() => false, () => { clearCount += 1 }), false)
  assert.equal(clearCount, 0)
  assert.equal(confirmCustomerLogout(() => true, () => { clearCount += 1 }), true)
  assert.equal(clearCount, 1)
})

test('customer navigation filtering leaves Admin navigation definitions unchanged', () => {
  const adminRoutesBefore = structuredClone(adminRoutes)

  assert.deepEqual(getCustomerSidebarNavigation(adminRoutes), { main: [], bottom: [] })
  assert.deepEqual(adminRoutes, adminRoutesBefore)
})
