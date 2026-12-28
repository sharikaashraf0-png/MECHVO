import assert from 'node:assert/strict'
import test from 'node:test'

import {
  createAdminBreakdownReport,
  createAdminMaintenance,
  getAdminBreakdownReport,
  getAdminMaintenance,
  listAdminBreakdownReports,
  listAdminMaintenance,
  updateAdminBreakdownReport,
  updateAdminMaintenance,
  updateAdminMaintenanceStatus,
} from './adminMaintenance.js'

function installRequestMocks(t, { response = {}, accessToken = 'admin-token' } = {}) {
  const previousWindow = globalThis.window
  const previousFetch = globalThis.fetch
  const requests = []
  globalThis.window = {
    sessionStorage: { getItem: () => accessToken },
  }
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options })
    return {
      ok: response.ok ?? true,
      json: async () => response.body ?? [],
    }
  }
  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    globalThis.fetch = previousFetch
  })
  return requests
}

test('maintenance API methods use the authenticated Admin endpoints', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { id: 8 } } })
  const maintenanceDetails = { description: 'Hydraulic service' }
  const breakdownDetails = { incident_description: 'Hose leak' }

  await listAdminMaintenance({
    status: 'scheduled',
    equipment_id: 4,
    date_from: '2026-12-01',
  })
  await getAdminMaintenance(8)
  await createAdminMaintenance(maintenanceDetails)
  await updateAdminMaintenance(8, maintenanceDetails)
  await updateAdminMaintenanceStatus(8, 'in_progress')
  await listAdminBreakdownReports({ status: 'reported' })
  await getAdminBreakdownReport(3)
  await createAdminBreakdownReport(breakdownDetails)
  await updateAdminBreakdownReport(3, breakdownDetails)

  assert.deepEqual(requests.map(({ url, options }) => [url, options.method]), [
    ['/api/admin/maintenance?status=scheduled&equipment_id=4&date_from=2026-12-01', undefined],
    ['/api/admin/maintenance/8', undefined],
    ['/api/admin/maintenance', 'POST'],
    ['/api/admin/maintenance/8', 'PUT'],
    ['/api/admin/maintenance/8/status', 'PATCH'],
    ['/api/admin/maintenance/breakdown-reports?status=reported', undefined],
    ['/api/admin/maintenance/breakdown-reports/3', undefined],
    ['/api/admin/maintenance/breakdown-reports', 'POST'],
    ['/api/admin/maintenance/breakdown-reports/3', 'PATCH'],
  ])
  assert.ok(requests.every(({ options }) => (
    options.headers.Authorization === 'Bearer admin-token'
  )))
  assert.deepEqual(JSON.parse(requests[2].options.body), maintenanceDetails)
  assert.deepEqual(JSON.parse(requests[4].options.body), { status: 'in_progress' })
  assert.deepEqual(JSON.parse(requests[7].options.body), breakdownDetails)
})

test('maintenance API errors and missing authentication are surfaced', async (t) => {
  const requests = installRequestMocks(t, {
    response: { ok: false, body: { detail: 'Only Admin accounts can manage maintenance.' } },
  })
  await assert.rejects(listAdminMaintenance, /Only Admin accounts can manage maintenance/)
  assert.equal(requests.length, 1)

  installRequestMocks(t, { accessToken: null })
  assert.throws(listAdminMaintenance, /Please sign in again to continue/)
})
