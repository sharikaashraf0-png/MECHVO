import assert from 'node:assert/strict'
import test from 'node:test'

import {
  calculateMaintenanceSummary,
  filterMaintenanceRecords,
  formatMaintenanceStatus,
  getMaintenanceTransitions,
  toBreakdownView,
  toMaintenancePayload,
  toMaintenanceView,
} from './adminMaintenanceData.js'

test('maintenance and breakdown views map only backend response fields', () => {
  assert.deepEqual(toMaintenanceView({
    id: 2,
    equipment_id: 7,
    equipment_name: 'Excavator',
    maintenance_type: 'Preventive',
    description: 'Inspection',
    maintenance_date: '2026-12-10',
    next_service_date: null,
    operating_hours: '340.5',
    cost: '145.00',
    maintenance_status: 'in_progress',
    service_personnel: 'Field team',
  }), {
    id: 2,
    equipmentId: 7,
    equipment: 'Excavator',
    type: 'Preventive',
    description: 'Inspection',
    serviceDate: '2026-12-10',
    nextServiceDate: '',
    operatingHours: '340.5',
    cost: '145.00',
    servicePersonnel: 'Field team',
    status: 'in_progress',
  })

  assert.deepEqual(toBreakdownView({
    id: 4,
    equipment_id: 7,
    equipment_name: 'Excavator',
    incident_description: 'Hose leak',
    reported_at: '2026-12-08',
    assigned_service_personnel: null,
    status: 'reported',
  }), {
    id: 4,
    equipmentId: 7,
    equipment: 'Excavator',
    description: 'Hose leak',
    reportedAt: '2026-12-08',
    servicePersonnel: '',
    status: 'reported',
  })
})

test('maintenance summary and filters use only supplied records and explicit dates', () => {
  const records = [
    { equipmentId: 1, status: 'scheduled', serviceDate: '2026-12-09', equipment: 'A', type: 'Preventive', description: 'Check' },
    { equipmentId: 2, status: 'scheduled', serviceDate: '2026-12-07', equipment: 'B', type: 'Corrective', description: 'Repair' },
    { equipmentId: 3, status: 'in_progress', serviceDate: '2026-12-08', equipment: 'C', type: 'Emergency', description: 'Leak' },
    { equipmentId: 3, status: 'in_progress', serviceDate: '2026-12-08', equipment: 'C', type: 'Preventive', description: 'Service' },
  ]
  const summary = calculateMaintenanceSummary(
    [{ id: 1 }, { id: 2 }, { id: 3 }],
    records,
    '2026-12-08',
  )

  assert.deepEqual(summary, {
    totalEquipment: 3,
    underMaintenance: 1,
    upcoming: 1,
    overdue: 1,
  })
  assert.equal(formatMaintenanceStatus('scheduled', '2026-12-07', '2026-12-08'), 'Overdue')
  assert.deepEqual(
    filterMaintenanceRecords(
      records,
      { search: 'leak', status: 'in_progress', dateFrom: '2026-12-08' },
      '2026-12-08',
    ).map((record) => record.equipmentId),
    [3],
  )
  assert.deepEqual(
    filterMaintenanceRecords(records, { equipmentId: 2 }, '2026-12-08')
      .map((record) => record.equipmentId),
    [2],
  )
})

test('maintenance payload trims text and preserves null optional values', () => {
  assert.deepEqual(toMaintenancePayload({
    equipmentId: '5',
    type: '  Preventive ',
    description: '  Oil service  ',
    serviceDate: '2026-12-08',
    nextServiceDate: '',
    operatingHours: '',
    cost: '20.50',
    servicePersonnel: '  ',
  }), {
    equipment_id: 5,
    maintenance_type: 'Preventive',
    description: 'Oil service',
    maintenance_date: '2026-12-08',
    next_service_date: null,
    operating_hours: null,
    cost: 20.5,
    service_personnel: null,
  })
})

test('maintenance transitions allow only valid forward status changes', () => {
  assert.deepEqual(getMaintenanceTransitions('scheduled'), ['in_progress', 'completed'])
  assert.deepEqual(getMaintenanceTransitions('overdue'), ['in_progress', 'completed'])
  assert.deepEqual(getMaintenanceTransitions('in_progress'), ['completed'])
  assert.deepEqual(getMaintenanceTransitions('completed'), [])
  assert.deepEqual(getMaintenanceTransitions('unknown'), [])
})
