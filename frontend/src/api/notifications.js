import { authenticatedRequest } from './auth.js'
import { toNotificationView } from '../features/customer/notificationUtils.js'

export const notificationChangeEvent = 'mechvo-notifications-changed'

export async function listNotifications() {
  const records = await authenticatedRequest('/notifications')
  return records.map(toNotificationView)
}

export async function markNotificationRead(notificationId) {
  const record = await authenticatedRequest(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    { method: 'PATCH' },
  )
  return toNotificationView(record)
}
