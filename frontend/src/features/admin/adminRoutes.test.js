import assert from 'node:assert/strict'
import test from 'node:test'
import { adminRoutes } from './adminRoutes.js'

test('booking documents are managed within bookings, with no standalone Admin Documents route', () => {
  const paths = adminRoutes.map((route) => route.path)
  assert.ok(paths.includes('/admin/bookings'))
  assert.ok(!paths.includes('/admin/documents'))
})
