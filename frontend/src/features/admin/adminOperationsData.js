const storageKey = 'mechvo-admin-sample-operations'

const localDate = (date = new Date()) => {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const dateOffset = (offset) => {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return localDate(date)
}

export const operationStatuses = ['Working', 'Idle', 'Breakdown', 'Completed']

export const sampleOperations = [
  {
    id: 'OPS-2601',
    bookingId: 'DEMO-001',
    equipment: 'Hydraulic Excavator',
    equipmentId: 'EQ-EX-01',
    operator: 'Operator 01',
    workingDate: dateOffset(0),
    site: 'Kozhikode Demo Site',
    startTime: '08:00',
    endTime: '17:00',
    fuelLiters: 85,
    idleHours: 1,
    breakdownHours: 0,
    breakdownDescription: '',
    activityNotes: 'Earthmoving work completed for the demo shift.',
    status: 'Working',
  },
  {
    id: 'OPS-2598',
    bookingId: 'DEMO-002',
    equipment: 'Concrete Mixer',
    equipmentId: 'EQ-CM-02',
    operator: 'Operator 02',
    workingDate: dateOffset(-1),
    site: 'Malappuram Demo Site',
    startTime: '08:30',
    endTime: '16:30',
    fuelLiters: 24,
    idleHours: 2,
    breakdownHours: 0,
    breakdownDescription: '',
    activityNotes: 'Concrete mixing work recorded for the demo.',
    status: 'Idle',
  },
  {
    id: 'OPS-2592',
    bookingId: 'DEMO-003',
    equipment: 'Road Roller',
    equipmentId: 'EQ-RL-03',
    operator: 'Operator 03',
    workingDate: dateOffset(-2),
    site: 'Kannur Demo Site',
    startTime: '07:30',
    endTime: '14:30',
    fuelLiters: 55,
    idleHours: 0.5,
    breakdownHours: 2,
    breakdownDescription: 'Sample equipment downtime recorded for demonstration.',
    activityNotes: 'Compaction work with a sample downtime entry.',
    status: 'Breakdown',
  },
  {
    id: 'OPS-2577',
    bookingId: 'DEMO-004',
    equipment: 'Grass Trimmer',
    equipmentId: 'EQ-GT-04',
    operator: 'Operator 04',
    workingDate: dateOffset(-5),
    site: 'Wayanad Demo Site',
    startTime: '09:00',
    endTime: '14:00',
    fuelLiters: 8,
    idleHours: 0,
    breakdownHours: 0,
    breakdownDescription: '',
    activityNotes: 'Sample landscaping work completed.',
    status: 'Completed',
  },
]

export function readOperations() {
  try {
    const saved = JSON.parse(window.localStorage.getItem(storageKey) || 'null')
    return Array.isArray(saved) ? saved : sampleOperations
  } catch {
    return sampleOperations
  }
}

export function saveOperations(records) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(records))
    return true
  } catch {
    return false
  }
}

export function calculateHours(start, end) {
  if (!start || !end) return 0

  const [startHour, startMinute] = start.split(':').map(Number)
  const [endHour, endMinute] = end.split(':').map(Number)

  let minutes = endHour * 60 + endMinute - (startHour * 60 + startMinute)
  if (minutes < 0) minutes += 24 * 60

  return Math.round((minutes / 60) * 100) / 100
}

export function formatOperationDate(value) {
  if (!value) return '—'

  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00`))
}
