export const maintenanceStatuses = [
  'scheduled',
  'in_progress',
  'completed',
  'overdue',
]
export const maintenanceWorkflowStatuses = [
  'scheduled',
  'in_progress',
  'completed',
]
export const maintenanceTransitions = {
  scheduled: ['in_progress', 'completed'],
  overdue: ['in_progress', 'completed'],
  in_progress: ['completed'],
  completed: [],
}
export const maintenanceTypes = ['Preventive', 'Corrective', 'Emergency']
export const breakdownStatuses = [
  'reported',
  'assigned',
  'in_progress',
  'resolved',
  'cancelled',
]
export const breakdownTransitions = {
  reported: ['assigned', 'cancelled'],
  assigned: ['in_progress', 'cancelled'],
  in_progress: ['resolved', 'cancelled'],
  resolved: [],
  cancelled: [],
}

export function normalizeStatus(value) {
  return String(value || '').trim().toLowerCase().replaceAll(' ', '_')
}

export function getMaintenanceTransitions(status) {
  return maintenanceTransitions[normalizeStatus(status)] || []
}

export function formatMaintenanceStatus(value, maintenanceDate, today = localDate()) {
  const normalized = normalizeStatus(value)
  if (normalized === 'overdue' || (normalized === 'scheduled' && maintenanceDate && maintenanceDate < today)) {
    return 'Overdue'
  }
  if (normalized === 'in_progress') return 'In Progress'
  if (normalized === 'completed') return 'Completed'
  if (normalized === 'scheduled') return 'Scheduled'
  return value || 'Unknown'
}

export function formatBreakdownStatus(value) {
  const normalized = normalizeStatus(value)
  return normalized
    ? normalized.split('_').map((part) => part[0].toUpperCase() + part.slice(1)).join(' ')
    : 'Unknown'
}

export function toMaintenanceView(record) {
  return {
    id: record.id,
    equipmentId: record.equipment_id,
    equipment: record.equipment_name,
    type: record.maintenance_type,
    description: record.description,
    serviceDate: record.maintenance_date,
    nextServiceDate: record.next_service_date || '',
    operatingHours: record.operating_hours ?? '',
    cost: record.cost,
    servicePersonnel: record.service_personnel || '',
    status: normalizeStatus(record.maintenance_status),
  }
}

export function toBreakdownView(report) {
  return {
    id: report.id,
    equipmentId: report.equipment_id,
    equipment: report.equipment_name,
    description: report.incident_description,
    reportedAt: report.reported_at,
    servicePersonnel: report.assigned_service_personnel || '',
    status: normalizeStatus(report.status),
  }
}

export function toMaintenancePayload(values) {
  return {
    equipment_id: Number(values.equipmentId),
    maintenance_type: values.type.trim(),
    description: values.description.trim(),
    maintenance_date: values.serviceDate,
    next_service_date: values.nextServiceDate || null,
    operating_hours: values.operatingHours === '' ? null : Number(values.operatingHours),
    cost: Number(values.cost),
    service_personnel: values.servicePersonnel.trim() || null,
  }
}

export function calculateMaintenanceSummary(equipment, records, today = localDate()) {
  const inProgressEquipment = new Set(
    records
      .filter((record) => normalizeStatus(record.status) === 'in_progress')
      .map((record) => record.equipmentId),
  )
  const nextWeek = addDays(today, 7)
  return {
    totalEquipment: equipment.length,
    underMaintenance: inProgressEquipment.size,
    upcoming: records.filter((record) => (
      normalizeStatus(record.status) === 'scheduled'
      && record.serviceDate >= today
      && record.serviceDate <= nextWeek
    )).length,
    overdue: records.filter((record) => (
      normalizeStatus(record.status) === 'overdue'
      || (
        normalizeStatus(record.status) === 'scheduled'
        && record.serviceDate < today
      )
    )).length,
  }
}

export function filterMaintenanceRecords(records, filters = {}, today = localDate()) {
  const query = String(filters.search || '').trim().toLowerCase()
  return records.filter((record) => {
    const displayedStatus = normalizeStatus(
      formatMaintenanceStatus(record.status, record.serviceDate, today),
    )
    if (filters.status && filters.status !== 'all' && displayedStatus !== filters.status) {
      return false
    }
    if (
      filters.equipmentId
      && String(record.equipmentId) !== String(filters.equipmentId)
    ) return false
    if (filters.dateFrom && record.serviceDate < filters.dateFrom) return false
    if (filters.dateTo && record.serviceDate > filters.dateTo) return false
    if (!query) return true
    return [
      record.equipment,
      record.equipmentId,
      record.type,
      record.description,
      record.servicePersonnel,
    ].some((value) => String(value || '').toLowerCase().includes(query))
  })
}

export function formatMaintenanceDate(value) {
  if (!value) return '—'
  const parsed = new Date(`${value}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return '—'
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parsed)
}

export function localDate(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(dateValue, days) {
  const date = new Date(`${dateValue}T12:00:00`)
  date.setDate(date.getDate() + days)
  return localDate(date)
}
