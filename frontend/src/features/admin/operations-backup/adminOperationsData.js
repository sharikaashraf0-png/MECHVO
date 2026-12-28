const storageKey = 'mechvo-admin-sample-operations'

const dateOffset = (offset) => {
  const date = new Date()
  date.setDate(date.getDate() + offset)
  return date.toISOString().slice(0, 10)
}

export const operationStatuses = ['Working', 'Idle', 'Breakdown', 'Completed']
export const approvalStatuses = ['Pending', 'Approved', 'Rejected']

export const sampleOperations = [
  { id: 'OPS-2601', bookingId: 'BK-8829', equipment: 'CAT D6T Dozer (3D GPS)', equipmentId: 'DZ-308', customer: 'Sonia Kowalski', operator: 'Marcus Hill', operatorPhone: '(206) 555-0184', workingDate: dateOffset(0), site: 'I-405 Corridor Realignment, Section 2', startTime: '07:00', endTime: '16:00', overtimeHours: 1, fuelLiters: 96, idleHours: 1, breakdownHours: 0, breakdownDescription: '', remarks: '', activityNotes: 'Grading and earthmoving completed for the west access road.', status: 'Working', approval: 'Pending' },
  { id: 'OPS-2598', bookingId: 'BK-8837', equipment: 'Liebherr LTM 1120 Mobile Crane', equipmentId: 'CR-109', customer: 'David Chen', operator: 'Elena Brooks', operatorPhone: '(425) 555-0128', workingDate: dateOffset(-1), site: 'Bellevue Link Station Infrastructure', startTime: '06:30', endTime: '15:30', overtimeHours: 0.5, fuelLiters: 142, idleHours: 0.5, breakdownHours: 0, breakdownDescription: '', remarks: 'Routine pre-shift check completed.', activityNotes: 'Lifted steel beams for the east station structure.', status: 'Idle', approval: 'Approved' },
  { id: 'OPS-2592', bookingId: 'BK-8842', equipment: 'Caterpillar 320 Hydraulic Excavator', equipmentId: 'EX-442', customer: 'Alex Mercer', operator: 'Dwayne Carter', operatorPhone: '(206) 555-0192', workingDate: dateOffset(-2), site: 'Pier 91 Terminal Expansion, Dock 4', startTime: '07:30', endTime: '14:00', overtimeHours: 0, fuelLiters: 83, idleHours: 0.5, breakdownHours: 2, breakdownDescription: 'Hydraulic hose inspection; machine paused while the sample repair was recorded.', remarks: 'Demo breakdown entry; no service request was sent.', activityNotes: 'Foundation trench excavation with a two-hour sample downtime entry.', status: 'Breakdown', approval: 'Rejected' },
  { id: 'OPS-2577', bookingId: 'BK-8805', equipment: 'Bomag BW211 D-5 Roller', equipmentId: 'RL-088', customer: 'Ethan Wright', operator: 'Priya Shah', operatorPhone: '(253) 555-0161', workingDate: dateOffset(-5), site: 'Federal Way Transit Overpass', startTime: '08:00', endTime: '14:00', overtimeHours: 0, fuelLiters: 58, idleHours: 0, breakdownHours: 0, breakdownDescription: '', remarks: '', activityNotes: 'Final compaction pass completed; sample shift closed.', status: 'Completed', approval: 'Approved' },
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
  return new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${value}T12:00:00`))
}
