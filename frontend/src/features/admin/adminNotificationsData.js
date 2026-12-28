const notificationKey = 'mechvo-admin-sample-notifications'
const reminderKey = 'mechvo-admin-sample-reminders'
export const adminNotificationChangeEvent = 'mechvo-admin-notifications-changed'
const dateOffset = (days, hour = 10, minute = 0) => { const value = new Date(); value.setDate(value.getDate() + days); value.setHours(hour, minute, 0, 0); return value.toISOString() }

export const notificationCategories = ['Bookings', 'Payments', 'Contracts', 'Maintenance', 'Mobilization', 'Returns', 'System']
export const sampleAdminNotifications = [
  { id: 'an-booking-8842', category: 'Bookings', icon: 'event_available', title: 'New booking request needs review', message: 'Sample request BK-8842 from Alex Mercer is waiting for an Admin decision.', occurredAt: dateOffset(0, 10, 42), read: false, important: true },
  { id: 'an-maintenance-dz308', category: 'Maintenance', icon: 'build', title: 'Maintenance report: CAT D6T Dozer', message: 'A sample hydraulic pressure issue was reported for asset DZ-308. Review the maintenance record.', occurredAt: dateOffset(0, 9, 15), read: false, important: true },
  { id: 'an-payment-8842', category: 'Payments', icon: 'payments', title: 'Sample invoice payment recorded', message: 'A demo payment entry was added to invoice INV-2026-00891. No money was transferred.', occurredAt: dateOffset(-1, 16, 18), read: false, important: false },
  { id: 'an-contract-8837', category: 'Contracts', icon: 'description', title: 'Contract expiry reminder', message: 'Sample rental contract CT-2026-018 is approaching its end date. Review renewal options.', occurredAt: dateOffset(-1, 13, 5), read: true, important: true },
  { id: 'an-mobilization-8837', category: 'Mobilization', icon: 'local_shipping', title: 'Sample equipment dispatch ready', message: 'The sample mobilization record for booking BK-8837 is marked ready for dispatch.', occurredAt: dateOffset(-2, 11, 20), read: false, important: false },
  { id: 'an-return-8819', category: 'Returns', icon: 'assignment_return', title: 'Equipment return inspection pending', message: 'Sample return for Komatsu PC138US-11 needs a return-condition checklist.', occurredAt: dateOffset(-3, 8, 45), read: true, important: false },
  { id: 'an-system-update', category: 'System', icon: 'info', title: 'Admin sample data notice', message: 'Admin portal records are frontend demonstrations and are not connected to a live server.', occurredAt: dateOffset(-4, 15, 10), read: true, important: false },
  { id: 'an-payment-overdue', category: 'Payments', icon: 'warning', title: 'Overdue sample invoice balance', message: 'Invoice INV-2026-00872 has a sample outstanding balance. No real payment is due through this demo.', occurredAt: dateOffset(-5, 9, 30), read: false, important: true },
]

export const sampleAdminReminders = [
  { id: 'REM-301', title: 'Review booking BK-8842', description: 'Check the requested dates and assign a suitable machine.', category: 'Bookings', dueDate: dateOffset(0).slice(0, 10), dueTime: '15:00', priority: 'High', status: 'Upcoming' },
  { id: 'REM-302', title: 'Arrange CAT D6T service check', description: 'Review the reported hydraulic issue in the sample maintenance log.', category: 'Maintenance', dueDate: dateOffset(1).slice(0, 10), dueTime: '09:30', priority: 'High', status: 'Upcoming' },
  { id: 'REM-303', title: 'Confirm invoice review', description: 'Check the sample invoice and outstanding balance summary.', category: 'Payments', dueDate: dateOffset(-1).slice(0, 10), dueTime: '12:00', priority: 'Medium', status: 'Upcoming' },
  { id: 'REM-304', title: 'Archive returned equipment checklist', description: 'Sample return review marked complete for the training workflow.', category: 'Returns', dueDate: dateOffset(-2).slice(0, 10), dueTime: '16:00', priority: 'Low', status: 'Completed' },
]

export function readAdminNotifications() {
  try { const value = JSON.parse(window.localStorage.getItem(notificationKey) || 'null'); return Array.isArray(value) ? value : sampleAdminNotifications }
  catch { return sampleAdminNotifications }
}
export function saveAdminNotifications(items) {
  try { window.localStorage.setItem(notificationKey, JSON.stringify(items)); window.dispatchEvent(new Event(adminNotificationChangeEvent)); return true }
  catch { window.dispatchEvent(new Event(adminNotificationChangeEvent)); return false }
}
export function getAdminUnreadNotificationCount() { return readAdminNotifications().filter((item) => !item.read).length }
export function readAdminReminders() {
  try { const value = JSON.parse(window.localStorage.getItem(reminderKey) || 'null'); return Array.isArray(value) ? value : sampleAdminReminders }
  catch { return sampleAdminReminders }
}
export function saveAdminReminders(items) {
  try { window.localStorage.setItem(reminderKey, JSON.stringify(items)); return true }
  catch { return false }
}
export function reminderIsOverdue(reminder) {
  if (reminder.status === 'Completed') return false
  const due = new Date(`${reminder.dueDate}T${reminder.dueTime || '23:59'}:00`)
  return due < new Date()
}
export function formatAdminNoticeDate(value) {
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value))
}
