import { authenticatedRequest } from './auth.js'
import { adminNotificationChangeEvent } from '../features/admin/adminNotificationsData.js'

function toAdminNotificationView(record) {
  return {
    id: record.id,
    bookingId: record.booking_id,
    eventType: record.event_type,
    title: record.title,
    message: record.message,
    occurredAt: record.created_at,
    read: record.is_read,
  }
}

export async function listAdminNotifications() {
  const records = await authenticatedRequest('/admin/notifications')
  return records.map(toAdminNotificationView)
}

export async function markAdminNotificationRead(notificationId) {
  const record = await authenticatedRequest(
    `/admin/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'PATCH' },
  )
  window.dispatchEvent(new Event(adminNotificationChangeEvent))
  return toAdminNotificationView(record)
}
