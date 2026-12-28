import assert from 'node:assert/strict'
import test from 'node:test'
import { filterAdminSupportRequests, getSupportRequestCounts, supportStatuses } from './adminSupportUtils.js'

const requests = [
  { id: 1, request_number: 'SR-ONE', customer_name: 'Alex Customer', customer_email: 'alex@example.com', subject: 'Booking dates', category: 'Booking or cancellation', status: 'Open' },
  { id: 2, request_number: 'SR-TWO', customer_name: 'Sam Customer', customer_email: 'sam@example.com', subject: 'Invoice question', category: 'Payment or invoice', status: 'In Progress' },
  { id: 3, request_number: 'SR-THREE', customer_name: 'Alex Customer', customer_email: 'alex@example.com', subject: 'Equipment fault', category: 'Equipment problem', status: 'Resolved' },
  { id: 4, request_number: 'SR-FOUR', customer_name: 'Kim Customer', customer_email: 'kim@example.com', subject: 'Other', category: 'Other question', status: 'Closed' },
]

test('counts requests by all supported statuses', () => {
  assert.deepEqual(supportStatuses, ['Open', 'In Progress', 'Resolved', 'Closed'])
  assert.deepEqual(getSupportRequestCounts(requests), {
    total: 4,
    Open: 1,
    'In Progress': 1,
    Resolved: 1,
    Closed: 1,
  })
})

test('filters support requests by status and customer/request search terms', () => {
  assert.deepEqual(filterAdminSupportRequests(requests, 'In Progress').map((item) => item.id), [2])
  assert.deepEqual(filterAdminSupportRequests(requests, 'All', 'ALEX@EXAMPLE.COM').map((item) => item.id), [1, 3])
  assert.deepEqual(filterAdminSupportRequests(requests, 'Open', 'invoice'), [])
  assert.deepEqual(filterAdminSupportRequests(requests, 'All', 'SR-FOUR').map((item) => item.id), [4])
})
