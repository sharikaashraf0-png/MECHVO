import { sampleCustomers } from './adminCustomersData.js'
import { initialAdminEquipment } from './adminEquipmentData.js'

const storageKey = 'mechvo-admin-sample-invoices'
const now = new Date()
const offsetDate = (days) => { const date = new Date(now); date.setDate(date.getDate() + days); return date.toISOString().slice(0, 10) }

export const paymentMethods = ['Cash', 'Bank Transfer', 'Card', 'Other']
export const paymentStatuses = ['Paid', 'Pending', 'Partial', 'Overdue']

export const sampleInvoices = [
  { id: 'INV-2026-00891', customerId: sampleCustomers[0].id, customerName: sampleCustomers[0].name, company: sampleCustomers[0].company, equipmentId: 'EX-442', equipmentName: 'Caterpillar 320 GC Excavator', bookingId: 'BK-8842', startDate: offsetDate(-22), endDate: offsetDate(-8), dueDate: offsetDate(-7), dailyRate: 520, rentalDays: 14, additional: 350, transportation: 250, maintenance: 0, discount: 0, taxRate: 8.5, total: 8549.8, payments: [{ id: 'PAY-5001', date: offsetDate(-9), amount: 8549.8, method: 'Bank Transfer', reference: 'DEMO-ACH-891' }], notes: 'Sample invoice for equipment rental.' },
  { id: 'INV-2026-00884', customerId: sampleCustomers[1].id, customerName: sampleCustomers[1].name, company: sampleCustomers[1].company, equipmentId: 'CR-109', equipmentName: 'Liebherr LTM 1120 Mobile Crane', bookingId: 'BK-8837', startDate: offsetDate(-8), endDate: offsetDate(7), dueDate: offsetDate(3), dailyRate: 1450, rentalDays: 15, additional: 600, transportation: 450, maintenance: 0, discount: 500, taxRate: 8.5, total: 24195.5, payments: [], notes: 'Sample crane rental invoice.' },
  { id: 'INV-2026-00879', customerId: sampleCustomers[2].id, customerName: sampleCustomers[2].name, company: sampleCustomers[2].company, equipmentId: 'DZ-308', equipmentName: 'CAT D6T Dozer (3D GPS)', bookingId: 'BK-8829', startDate: offsetDate(-30), endDate: offsetDate(-18), dueDate: offsetDate(4), dailyRate: 630, rentalDays: 12, additional: 180, transportation: 300, maintenance: 0, discount: 0, taxRate: 8.5, total: 8723.4, payments: [{ id: 'PAY-4992', date: offsetDate(-5), amount: 4000, method: 'Card', reference: 'DEMO-CARD-879' }], notes: 'Partial payment is a sample entry.' },
  { id: 'INV-2026-00872', customerId: sampleCustomers[3].id, customerName: sampleCustomers[3].name, company: sampleCustomers[3].company, equipmentId: 'WL-215', equipmentName: 'Volvo L150H Wheel Loader', bookingId: 'BK-8824', startDate: offsetDate(-12), endDate: offsetDate(2), dueDate: offsetDate(-2), dailyRate: 455, rentalDays: 14, additional: 250, transportation: 200, maintenance: 175, discount: 150, taxRate: 8.5, total: 7426.83, payments: [], notes: 'Sample overdue amount; no real payment was processed.' },
]

export function calculateInvoiceTotal(values) {
  const rental = Math.max(0, Number(values.dailyRate || 0) * Number(values.rentalDays || 0))
  const extras = Number(values.additional || 0) + Number(values.transportation || 0) + Number(values.maintenance || 0)
  const discounted = Math.max(0, rental + extras - Number(values.discount || 0))
  return Math.round((discounted + discounted * Number(values.taxRate || 0) / 100) * 100) / 100
}

export function invoicePaid(invoice) { return Math.round((invoice.payments || []).reduce((sum, payment) => sum + Number(payment.amount || 0), 0) * 100) / 100 }
export function invoiceBalance(invoice) { return Math.max(0, Math.round((Number(invoice.total || 0) - invoicePaid(invoice)) * 100) / 100) }
export function invoiceStatus(invoice) {
  const balance = invoiceBalance(invoice)
  if (balance <= 0) return 'Paid'
  if (invoice.dueDate && invoice.dueDate < new Date().toISOString().slice(0, 10)) return 'Overdue'
  return invoicePaid(invoice) > 0 ? 'Partial' : 'Pending'
}
export function readInvoices() {
  try { const value = JSON.parse(window.localStorage.getItem(storageKey) || 'null'); return Array.isArray(value) ? value : sampleInvoices }
  catch { return sampleInvoices }
}
export function saveInvoices(invoices) {
  try { window.localStorage.setItem(storageKey, JSON.stringify(invoices)); return true }
  catch { return false }
}
export function readInvoiceCustomers() {
  try { const value = JSON.parse(window.localStorage.getItem('mechvo-admin-sample-customers') || 'null'); return Array.isArray(value) ? value : sampleCustomers }
  catch { return sampleCustomers }
}
export function readInvoiceEquipment() {
  try { const value = JSON.parse(window.localStorage.getItem('mechvo-admin-sample-equipment') || 'null'); return Array.isArray(value) ? value : initialAdminEquipment }
  catch { return initialAdminEquipment }
}
export function formatInvoiceDate(value) {
  return value ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${value}T12:00:00`)) : '—'
}
