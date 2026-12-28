const storageKey = 'mechvo-admin-sample-customers'

export const sampleCustomers = [
  { id: 'MCV-8842', name: 'Alex Mercer', email: 'alex.mercer@apexcontracting.com', phone: '(206) 555-0142', company: 'Apex Contracting Ltd', registrationDate: '2023-10-14', status: 'Active', tier: 'Enterprise VIP', fleetUse: '2 units active', lifetimeSpend: 48200, outstanding: 1450, bookings: [{ id: 'BK-8841', equipment: 'Caterpillar 320 Excavator', dates: 'Nov 18 – Dec 02, 2026', status: 'Active on site', amount: 7280 }, { id: 'BK-8610', equipment: 'Volvo L150H Wheel Loader', dates: 'Sep 04 – Sep 11, 2026', status: 'Completed', amount: 3920 }] },
  { id: 'MCV-7109', name: 'David Chen', email: 'd.chen@pacificrimbuild.com', phone: '(415) 555-0188', company: 'Pacific Rim Builders', registrationDate: '2024-01-19', status: 'Active', tier: 'General Contractor', fleetUse: '1 unit active', lifetimeSpend: 35750, outstanding: 0, bookings: [{ id: 'BK-8842', equipment: 'Liebherr LTM 1120 Crane', dates: 'Nov 24 – Nov 29, 2026', status: 'Pending review', amount: 8700 }] },
  { id: 'MCV-5491', name: 'Sonia Kowalski', email: 'sonia.k@cascadecivil.com', phone: '(503) 555-0193', company: 'Cascade Civil Works', registrationDate: '2024-03-08', status: 'Active', tier: 'Enterprise VIP', fleetUse: '3 units active', lifetimeSpend: 112000, outstanding: 0, bookings: [{ id: 'BK-8843', equipment: 'CAT D6T Dozer', dates: 'Nov 20 – Dec 10, 2026', status: 'Active on site', amount: 13600 }] },
  { id: 'MCV-4022', name: 'Ethan Wright', email: 'e.wright@soundtransitpartners.org', phone: '(206) 555-0211', company: 'Sound Transit Partners', registrationDate: '2024-06-22', status: 'Active', tier: 'Government / Infrastructure', fleetUse: '1 unit active', lifetimeSpend: 61400, outstanding: 3200, bookings: [{ id: 'BK-8844', equipment: 'Volvo L150H Wheel Loader', dates: 'Nov 22 – Dec 05, 2026', status: 'On the way', amount: 6370 }] },
  { id: 'MCV-3120', name: 'Carlos Gutierrez', email: 'c.gutierrez@nwgrading.com', phone: '(360) 555-0377', company: 'Northwest Grading LLC', registrationDate: '2024-08-05', status: 'Pending', tier: 'General Contractor', fleetUse: 'No active rentals', lifetimeSpend: 0, outstanding: 0, bookings: [] },
  { id: 'MCV-2908', name: 'Sarah Jenkins', email: 's.jenkins@titanheavy.com', phone: '(206) 555-0455', company: 'Titan Heavy Civil', registrationDate: '2024-09-11', status: 'Active', tier: 'Enterprise VIP', fleetUse: '2 units active', lifetimeSpend: 95200, outstanding: 0, bookings: [{ id: 'BK-8704', equipment: 'Komatsu PC138US-11 Excavator', dates: 'Oct 02 – Oct 14, 2026', status: 'Completed', amount: 5530 }] },
  { id: 'MCV-1184', name: 'Mark Sterling', email: 'm.sterling@vanguardearth.com', phone: '(503) 555-0612', company: 'Vanguard Earthmoving', registrationDate: '2024-11-01', status: 'Pending', tier: 'Independent Operator', fleetUse: 'Awaiting verification', lifetimeSpend: 0, outstanding: 0, bookings: [] },
  { id: 'MCV-0914', name: 'Robert Vance', email: 'r.vance@pioneerexcav.com', phone: '(253) 555-0789', company: 'Pioneer Excavation', registrationDate: '2024-11-15', status: 'Inactive', tier: 'General Contractor', fleetUse: 'No active rentals', lifetimeSpend: 12400, outstanding: 0, bookings: [{ id: 'BK-7994', equipment: 'Bobcat T770 Track Loader', dates: 'Jul 12 – Jul 18, 2026', status: 'Completed', amount: 1650 }] },
]

export function readCustomers() {
  try {
    const value = JSON.parse(window.localStorage.getItem(storageKey) || 'null')
    return Array.isArray(value) ? value : sampleCustomers
  } catch {
    return sampleCustomers
  }
}

export function saveCustomers(customers) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(customers))
    return true
  } catch {
    return false
  }
}

export function formatCustomerDate(value) {
  if (!value) return '—'
  return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${value}T12:00:00`))
}
