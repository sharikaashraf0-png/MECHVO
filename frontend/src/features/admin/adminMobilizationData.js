export const mobilizationStatuses = [
  { value: 'pending_dispatch', label: 'Pending Dispatch', icon: 'pending_actions' },
  { value: 'dispatched', label: 'Dispatched', icon: 'local_shipping' },
  { value: 'delivered', label: 'Delivered', icon: 'inventory' },
  { value: 'return_scheduled', label: 'Return Scheduled', icon: 'event_repeat' },
  { value: 'collected', label: 'Collected', icon: 'assignment_return' },
  { value: 'returned', label: 'Returned', icon: 'task_alt' },
  { value: 'cancelled', label: 'Cancelled', icon: 'block' },
]

export function getRequestedMobilizationBookingId(search) {
  const value = Number(new URLSearchParams(search).get('bookingId'))
  return Number.isInteger(value) && value > 0 ? value : null
}

export function isEligibleMobilizationBooking(booking, mobilizations = []) {
  return ['approved', 'active'].includes(booking?.booking_status)
    && Boolean(booking?.delivery_address?.trim())
    && !mobilizations.some((record) => Number(record.booking_id) === Number(booking.id))
}

export function runInspectionSaveOnce(inFlightRef, save) {
  if (inFlightRef.current) return null
  inFlightRef.current = true
  try {
    return Promise.resolve(save()).finally(() => {
      inFlightRef.current = false
    })
  } catch (error) {
    inFlightRef.current = false
    throw error
  }
}

export function createInspectionIdempotencyKey() {
  if (typeof window.crypto?.randomUUID === 'function') return window.crypto.randomUUID()
  if (typeof window.crypto?.getRandomValues === 'function') {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16))
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  throw new Error('This browser cannot securely create an inspection request key.')
}

export const inspectionChecklistLabels = {
  dispatch: [
    { item_code: 'machine_condition', label: 'Machine condition and visible damage checked' },
    { item_code: 'safety_systems', label: 'Safety systems and guards checked' },
    { item_code: 'tires_tracks', label: 'Tires or tracks inspected' },
    { item_code: 'attachments', label: 'Attachments and accessories accounted for' },
  ],
  delivery: [
    { item_code: 'delivered_equipment', label: 'Correct equipment delivered' },
    { item_code: 'delivery_condition', label: 'Equipment condition at delivery recorded' },
    { item_code: 'site_access', label: 'Delivery site handover completed' },
  ],
  return: [
    { item_code: 'returned_condition', label: 'Returned equipment condition inspected' },
    { item_code: 'tires_tracks_return', label: 'Tires or tracks checked on return' },
    { item_code: 'attachments_return', label: 'Attachments and accessories returned' },
    { item_code: 'fuel_level', label: 'Fuel level recorded at check-in' },
  ],
}

export function formatMobilizationDate(value, options = {}) {
  if (!value) return '—'
  const date = new Date(value.length === 10 ? `${value}T12:00:00` : value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...options,
  }).format(date)
}

export function toDateTimeLocal(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offsetDate = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return offsetDate.toISOString().slice(0, 16)
}

export function fromDateTimeLocal(value) {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date.toISOString()
}

export function mobilizationStatusLabel(status) {
  return mobilizationStatuses.find((item) => item.value === status)?.label || status
}

export function mobilizationStatusClass(status) {
  return `mobilization-status mobilization-${String(status || '').replaceAll('_', '-')}`
}
