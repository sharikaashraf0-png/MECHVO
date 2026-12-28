export const supportStatuses = ['Open', 'In Progress', 'Resolved', 'Closed']

export function getSupportRequestCounts(requests) {
  return {
    total: requests.length,
    Open: requests.filter((request) => request.status === 'Open').length,
    'In Progress': requests.filter((request) => request.status === 'In Progress').length,
    Resolved: requests.filter((request) => request.status === 'Resolved').length,
    Closed: requests.filter((request) => request.status === 'Closed').length,
  }
}

export function filterAdminSupportRequests(requests, statusFilter, query = '') {
  const search = query.trim().toLowerCase()
  return requests.filter((request) => {
    const matchesStatus = statusFilter === 'All' || request.status === statusFilter
    const searchable = [
      request.request_number,
      request.customer_name,
      request.customer_email,
      request.subject,
      request.category,
    ].join(' ').toLowerCase()
    return matchesStatus && (!search || searchable.includes(search))
  })
}
