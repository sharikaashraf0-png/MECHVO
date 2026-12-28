import { authenticatedRequest } from './auth.js'

export function sendCustomerAssistantMessage(message, history = [], options = {}) {
  const body = { message, history }
  if (options.planner) body.planner = options.planner
  if (options.document) body.document = options.document
  if (options.accountTopic) body.account_topic = options.accountTopic
  if (options.image) body.image = options.image
  if (options.images?.length) body.images = options.images
  if (options.visionMode) body.vision_mode = options.visionMode
  if (options.availabilityStartDate) body.availability_start_date = options.availabilityStartDate
  if (options.availabilityEndDate) body.availability_end_date = options.availabilityEndDate
  return authenticatedRequest('/customer-assistant/chat', {
    method: 'POST',
    body: JSON.stringify(body),
  })
}
