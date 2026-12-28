import { sampleBookings } from './bookingsData.js'

const paymentStatuses = {
  'bk-7891': { invoiceNumber: 'INV-2026-089', invoiceDate: '2026-11-15', dueDate: '2026-11-28', status: 'pending', memo: 'Rental invoice - payment pending' },
  'bk-7904': { invoiceNumber: 'INV-2026-076', invoiceDate: '2026-11-20', dueDate: '2026-11-24', status: 'paid', paidDate: '2026-11-20', memo: 'Sample payment settled' },
  'bk-8012': { invoiceNumber: 'INV-2026-093', invoiceDate: '2026-11-22', dueDate: '2026-11-30', status: 'pending', memo: 'Provisional invoice - request under review' },
  'bk-7412': { invoiceNumber: 'INV-2026-052', invoiceDate: '2026-10-05', dueDate: '2026-10-20', status: 'overdue', memo: 'Sample balance past due' },
  'bk-7105': { invoiceNumber: 'INV-2026-041', invoiceDate: '2026-09-15', dueDate: '2026-09-18', status: 'paid', paidDate: '2026-09-18', memo: 'Sample invoice settled' },
}

export const samplePayments = sampleBookings
  .filter((booking) => paymentStatuses[booking.id])
  .map((booking) => ({
    id: `payment-${booking.id}`,
    bookingId: booking.bookingCode,
    bookingRecordId: booking.id,
    equipment: booking.equipment,
    invoiceNumber: paymentStatuses[booking.id].invoiceNumber,
    invoiceDate: paymentStatuses[booking.id].invoiceDate,
    dueDate: paymentStatuses[booking.id].dueDate,
    paidDate: paymentStatuses[booking.id].paidDate || null,
    amount: booking.totalPrice,
    status: paymentStatuses[booking.id].status,
    memo: paymentStatuses[booking.id].memo,
    rentalStart: booking.startDate,
    rentalEnd: booking.endDate,
    site: booking.site,
  }))

export const paymentFilters = [
  { value: 'all', label: 'All Invoices' },
  { value: 'paid', label: 'Paid' },
  { value: 'pending', label: 'Pending' },
  { value: 'overdue', label: 'Overdue' },
]

export function formatPaymentDate(value) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00`) : new Date(value)
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}
