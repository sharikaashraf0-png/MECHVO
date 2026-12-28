import assert from 'node:assert/strict'
import test from 'node:test'
import { adminRoutes } from '../features/admin/adminRoutes.js'
import {
  ADMIN_LOGOUT_PATH,
  confirmAdminLogout,
  getAdminExpandedSectionPaths,
  getAdminSidebarNavigation,
  getUnreadAdminNotificationCount,
} from './adminSidebarNavigation.js'

const navigation = getAdminSidebarNavigation(adminRoutes)

test('Admin main navigation has the requested nine sections in order', () => {
  assert.deepEqual(navigation.main.map(({ label }) => label), [
    'Dashboard',
    'Customers',
    'Equipment',
    'Bookings',
    'Quotations',
    'Mobilization & Operations',
    'Maintenance',
    'Payments & Reports',
    'Help & Support',
  ])
})

test('nested and secondary links retain other routes while hiding contracts', () => {
  const visiblePaths = [
    ...navigation.main.map(({ path }) => path),
    ...navigation.main.flatMap((item) => item.children.map(({ path }) => path)),
    ...navigation.bottom.map(({ path }) => path),
  ]

  assert.deepEqual(visiblePaths.sort(), [
    '/admin/bookings',
    '/admin/customers',
    '/admin/dashboard',
    '/admin/equipment',
    '/admin/maintenance',
    '/admin/mobilization',
    '/admin/notifications',
    '/admin/operations',
    '/admin/payments',
    '/admin/profile',
    '/admin/quotations',
    '/admin/rental-listings',
    '/admin/reports',
    '/admin/support',
  ])
  assert.ok(adminRoutes.some(({ path }) => path === '/admin/contracts'))
  assert.equal(visiblePaths.includes('/admin/contracts'), false)
  assert.ok(!adminRoutes.some(({ path }) => path === '/admin/documents'))
  assert.ok(adminRoutes.some(({ path }) => path === '/admin/chatbot'))
  assert.equal(visiblePaths.includes('/admin/documents'), false)
  assert.equal(visiblePaths.includes('/admin/chatbot'), false)
  assert.deepEqual(navigation.main[2].children.map(({ path }) => path), ['/admin/rental-listings'])
  assert.deepEqual(navigation.main[5].children.map(({ path }) => path), ['/admin/operations'])
  assert.deepEqual(navigation.main[7].children.map(({ path }) => path), ['/admin/reports'])
})

test('Admin sign out clears the session only after confirmation', () => {
  let clearCount = 0
  assert.equal(ADMIN_LOGOUT_PATH, '/login')
  assert.equal(confirmAdminLogout(() => false, () => { clearCount += 1 }), false)
  assert.equal(clearCount, 0)
  assert.equal(confirmAdminLogout(() => true, () => { clearCount += 1 }), true)
  assert.equal(clearCount, 1)
})

test('Admin notification badge count includes only unread notifications', () => {
  assert.equal(getUnreadAdminNotificationCount([
    { read: false },
    { read: true },
    { read: false },
  ]), 2)
})

test('direct URLs expand their matching navigation section', () => {
  assert.deepEqual(getAdminExpandedSectionPaths('/admin/rental-listings'), ['/admin/equipment'])
  assert.deepEqual(getAdminExpandedSectionPaths('/admin/quotations'), [])
  assert.deepEqual(getAdminExpandedSectionPaths('/admin/contracts'), [])
  assert.deepEqual(getAdminExpandedSectionPaths('/admin/dashboard'), [])
})
