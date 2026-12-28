import { sampleEquipment } from './equipmentData.js'

const equipmentById = Object.fromEntries(sampleEquipment.map((equipment) => [equipment.id, equipment]))

export const sampleBookings = [
  {
    id: 'bk-7891',
    bookingCode: 'MCV-BK-7891',
    equipmentId: 'cat-320-gh',
    status: 'approved',
    statusLabel: 'Approved · Active On Site',
    bookedOn: '2026-11-10',
    startDate: '2026-11-15',
    endDate: '2026-11-30',
    site: 'Site Alpha, Metro Expressway Expansion, Seattle WA',
    totalPrice: 7800,
    paymentStatus: 'Paid in Full',
    note: 'Telematics Tier 1 · GPS Live Tracked',
  },
  {
    id: 'bk-7904',
    bookingCode: 'MCV-BK-7904',
    equipmentId: 'cat-d6t-3d',
    status: 'approved',
    statusLabel: 'Approved · Scheduled Delivery',
    bookedOn: '2026-11-20',
    startDate: '2026-11-24',
    endDate: '2026-12-04',
    site: 'West Industrial Park, Gate 4, Seattle WA',
    totalPrice: 6800,
    paymentStatus: 'Deposit Authorized',
    note: 'Trimble Earthworks 3D · Route Approved',
  },
  {
    id: 'bk-8012',
    bookingCode: 'MCV-BK-8012',
    equipmentId: 'komatsu-pc138us',
    status: 'pending',
    statusLabel: 'Pending Review',
    bookedOn: '2026-11-22',
    startDate: '2026-11-28',
    endDate: '2026-12-05',
    site: 'South Utility Trench Project, Seattle WA',
    totalPrice: 2765,
    paymentStatus: 'Payment due after approval',
    note: 'Request is awaiting fleet confirmation',
  },
  {
    id: 'bk-8117',
    bookingCode: 'MCV-BK-8117',
    equipmentId: 'volvo-l150h',
    status: 'rejected',
    statusLabel: 'Rejected · Equipment Unavailable',
    bookedOn: '2026-11-19',
    startDate: '2026-12-01',
    endDate: '2026-12-05',
    site: 'North Quarry, Phase 3, Seattle WA',
    totalPrice: 1960,
    paymentStatus: 'No payment collected',
    note: 'Requested dates could not be confirmed',
  },
  {
    id: 'bk-7412',
    bookingCode: 'MCV-BK-7412',
    equipmentId: 'komatsu-pc138us',
    status: 'completed',
    statusLabel: 'Completed · Returned & Inspected',
    bookedOn: '2026-10-01',
    startDate: '2026-10-05',
    endDate: '2026-10-19',
    site: 'Downtown Utility Corridor, Seattle WA',
    totalPrice: 5530,
    paymentStatus: 'Invoice Closed',
    note: 'Check-in cleared · No issues',
  },
  {
    id: 'bk-7105',
    bookingCode: 'MCV-BK-7105',
    equipmentId: 'bobcat-t770',
    status: 'completed',
    statusLabel: 'Completed · Depot Checked-In',
    bookedOn: '2026-09-12',
    startDate: '2026-09-15',
    endDate: '2026-09-18',
    site: 'Northgate Mixed-Use Phase 2, Seattle WA',
    totalPrice: 825,
    paymentStatus: 'Invoice Closed',
    note: 'Return receipt signed',
  },
].map((booking) => ({ ...booking, equipment: equipmentById[booking.equipmentId] }))

const storageKey = 'mechvo-sample-bookings'

export function readBookings() {
  let savedBookings
  try {
    savedBookings = JSON.parse(window.localStorage.getItem(storageKey) || '[]')
  } catch {
    savedBookings = null
  }
  if (!Array.isArray(savedBookings)) savedBookings = []

  return [...savedBookings, ...sampleBookings]
    .map((booking) => ({
      ...booking,
      equipment: equipmentById[booking.equipmentId],
    }))
    .filter((booking) => booking.equipment)
}

export function saveSampleBooking(booking) {
  try {
    const storedValue = JSON.parse(window.localStorage.getItem(storageKey) || '[]')
    const savedBookings = Array.isArray(storedValue) ? storedValue : []
    window.localStorage.setItem(storageKey, JSON.stringify([booking, ...savedBookings]))
    return true
  } catch {
    return false
  }
}

export const bookingStatuses = [
  { value: 'all', label: 'All Bookings' },
  { value: 'pending', label: 'Pending' },
  { value: 'approved', label: 'Approved' },
  { value: 'quotation_sent', label: 'Quotation Sent' },
  { value: 'active', label: 'Active' },
  { value: 'cancellation_requested', label: 'Cancellation Requested' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'completed', label: 'Completed' },
]

export function formatBookingDate(dateString, options = { month: 'short', day: 'numeric', year: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', options).format(new Date(`${dateString}T12:00:00`))
}

export function getBookingDuration(booking) {
  const start = new Date(`${booking.startDate}T12:00:00`)
  const end = new Date(`${booking.endDate}T12:00:00`)
  return Math.round((end - start) / 86400000)
}
