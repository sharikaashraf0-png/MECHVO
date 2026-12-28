import { supportCategories } from './supportData.js'

export function validateSupportRequest({ subject, category, message }) {
  if (!subject?.trim()) return 'Please enter a subject.'
  if (!supportCategories.includes(category)) return 'Please choose a valid category.'
  if (!message?.trim()) return 'Please enter a message.'
  if (subject.trim().length > 100) return 'Subject must be 100 characters or fewer.'
  if (message.trim().length > 1000) return 'Message must be 1000 characters or fewer.'
  return ''
}

export async function loadCustomerSupportRequests(listRequests) {
  const records = await listRequests()
  if (!Array.isArray(records)) {
    throw new Error('The support request response was not in the expected format.')
  }
  return records
}

export async function submitCustomerSupportRequest(createRequest, details) {
  const validationError = validateSupportRequest(details)
  if (validationError) throw new Error(validationError)
  const created = await createRequest({
    subject: details.subject.trim(),
    category: details.category,
    message: details.message.trim(),
  })
  return toSupportRequestView(created)
}

export function toSupportRequestView(record) {
  return {
    id: record.id,
    requestNumber: record.request_number,
    subject: record.subject,
    category: record.category,
    message: record.message,
    status: record.status,
    adminResponse: record.admin_response,
    createdAt: record.created_at,
  }
}

export function createSubmissionGuard() {
  let submitting = false
  return {
    async run(action) {
      if (submitting) return false
      submitting = true
      try {
        await action()
        return true
      } finally {
        submitting = false
      }
    },
  }
}
