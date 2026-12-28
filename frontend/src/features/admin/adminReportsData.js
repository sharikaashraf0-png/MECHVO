export const reportPeriods = [
  { id: '7d', label: 'Last 7 days', revenue: 58420, bookings: 18, utilization: 72.4, customers: 14, paid: 51200, outstanding: 12450, maintenance: 6240 },
  { id: '30d', label: 'Last 30 days', revenue: 248850, bookings: 142, utilization: 82.6, customers: 64, paid: 221400, outstanding: 38600, maintenance: 24850 },
  { id: '90d', label: 'This quarter', revenue: 684320, bookings: 391, utilization: 79.2, customers: 183, paid: 621850, outstanding: 72800, maintenance: 65400 },
  { id: 'year', label: 'Year to date', revenue: 2847650, bookings: 1684, utilization: 76.8, customers: 328, paid: 2614400, outstanding: 146250, maintenance: 224850 },
]

export const monthlyRevenue = [
  { label: 'Jun', revenue: 165000, bookings: 94 }, { label: 'Jul', revenue: 182000, bookings: 101 },
  { label: 'Aug', revenue: 210000, bookings: 116 }, { label: 'Sep', revenue: 195000, bookings: 108 },
  { label: 'Oct', revenue: 228000, bookings: 129 }, { label: 'Nov', revenue: 248850, bookings: 142 },
]

export const equipmentPerformance = [
  { id: 'EX-442', name: 'CAT 320 Hydraulic Excavator', category: 'Excavator', rentals: 31, days: 418, utilization: 91, revenue: 98500, condition: 'Strong' },
  { id: 'CR-109', name: 'Liebherr LTM 1120 Crane', category: 'Crane', rentals: 24, days: 336, utilization: 86, revenue: 76200, condition: 'Strong' },
  { id: 'DZ-308', name: 'CAT D6T 3D GPS Dozer', category: 'Dozer', rentals: 22, days: 294, utilization: 79, revenue: 44800, condition: 'Steady' },
  { id: 'WL-215', name: 'Volvo L150H Wheel Loader', category: 'Wheel Loader', rentals: 19, days: 251, utilization: 71, revenue: 29450, condition: 'Steady' },
  { id: 'SK-088', name: 'Bobcat T770 Track Loader', category: 'Track Loader', rentals: 16, days: 208, utilization: 63, revenue: 18300, condition: 'Review' },
]

export const categoryDemand = [
  { category: 'Excavators', expected: 86, change: '+12%', note: 'Road and foundation work' },
  { category: 'All-terrain cranes', expected: 72, change: '+8%', note: 'Commercial construction activity' },
  { category: 'Track bulldozers', expected: 64, change: '+4%', note: 'Earthworks demand' },
  { category: 'Wheel loaders', expected: 58, change: '−2%', note: 'Seasonal fleet bookings' },
]

export const predictedMonths = [
  { month: 'Dec', demand: 62, revenue: 268000, expense: 178000, profit: 90000 },
  { month: 'Jan', demand: 68, revenue: 282000, expense: 183000, profit: 99000 },
  { month: 'Feb', demand: 74, revenue: 305000, expense: 193000, profit: 112000 },
  { month: 'Mar', demand: 81, revenue: 332000, expense: 205000, profit: 127000 },
]

export const reportCatalog = [
  { id: 'REP-1048', title: 'Monthly Rental Revenue Summary', category: 'Financial', date: '2026-11-23', format: 'CSV', description: 'Sample monthly invoice totals and payment balances' },
  { id: 'REP-1047', title: 'Equipment Utilization by Asset', category: 'Fleet Utilization', date: '2026-11-22', format: 'CSV', description: 'Sample rental days and utilization rates' },
  { id: 'REP-1046', title: 'Maintenance Expense Summary', category: 'Maintenance', date: '2026-11-21', format: 'CSV', description: 'Sample service costs by equipment' },
  { id: 'REP-1045', title: 'Customer Booking Activity', category: 'Customer Activity', date: '2026-11-20', format: 'CSV', description: 'Sample booking counts grouped by customer' },
  { id: 'REP-1044', title: 'Income and Expense Overview', category: 'Financial', date: '2026-11-19', format: 'CSV', description: 'Sample income and expense comparison' },
]

