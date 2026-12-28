export async function loadAdminCustomers(fetchCustomers) {
  const records = await fetchCustomers()
  if (!Array.isArray(records)) {
    throw new Error('The customer response was not in the expected format.')
  }
  return records.map((record) => ({
    id: record.id,
    name: record.full_name,
    email: record.email,
    phone: record.phone || '',
    company: record.company_name || '',
    registrationDate: record.created_at,
    status: record.is_active ? 'Active' : 'Inactive',
  }))
}

export async function loadAdminCustomerBookings(fetchBookings) {
  const records = await fetchBookings()
  if (!Array.isArray(records)) {
    throw new Error('The booking response was not in the expected format.')
  }

  return records.reduce((byCustomer, record) => {
    const customerId = Number(record?.customer_id)
    if (!Number.isInteger(customerId) || customerId < 1) return byCustomer

    const booking = {
      id: record.id,
      equipmentName: record.equipment_name,
      startDate: record.start_date,
      endDate: record.end_date,
      status: record.booking_status,
      createdAt: record.created_at,
    }
    byCustomer[customerId] ||= []
    byCustomer[customerId].push(booking)
    return byCustomer
  }, {})
}

export function addCustomerBookings(customers, bookingsByCustomer) {
  return customers.map((customer) => ({
    ...customer,
    bookings: bookingsByCustomer[customer.id] || [],
  }))
}

export function getAdminCustomerCounts(customers) {
  return {
    all: customers.length,
    active: customers.filter((customer) => customer.status === 'Active').length,
    inactive: customers.filter((customer) => customer.status === 'Inactive').length,
  }
}

export function filterAdminCustomers(customers, query, status) {
  const normalizedQuery = query.trim().toLowerCase()
  return customers.filter((customer) => {
    const matchesQuery = !normalizedQuery || [customer.name, customer.email, customer.id]
      .some((value) => String(value || '').toLowerCase().includes(normalizedQuery))
    return matchesQuery && (status === 'All' || status === 'All Customers' || customer.status === status)
  })
}

export function formatCustomerDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}
