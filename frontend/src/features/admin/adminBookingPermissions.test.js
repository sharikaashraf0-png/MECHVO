import assert from 'node:assert/strict'
import test from 'node:test'
import { getAdminBookingPermissions, isCompletedBooking } from './adminBookingPermissions.js'

test('completed booking details are read-only while other statuses retain operations', () => {
  assert.equal(isCompletedBooking('Completed'), true)
  assert.deepEqual(getAdminBookingPermissions('Completed'), {
    readOnly: true,
    canManageQuotation: false,
    canScheduleDelivery: false,
    canManageDocuments: false,
    canManageMobilization: false,
  })
  for (const status of ['Pending', 'Approved', 'Active', 'Cancellation Requested', 'Cancelled', 'Rejected']) {
    assert.equal(getAdminBookingPermissions(status).readOnly, false, `${status} remains unchanged`)
    assert.equal(getAdminBookingPermissions(status).canManageQuotation, true)
    assert.equal(getAdminBookingPermissions(status).canScheduleDelivery, true)
    assert.equal(getAdminBookingPermissions(status).canManageDocuments, true)
    assert.equal(getAdminBookingPermissions(status).canManageMobilization, true)
  }
})
