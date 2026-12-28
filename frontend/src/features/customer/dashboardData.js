export const sampleCustomerProfile = {
  name: 'Alex Rivera',
  company: 'Apex Infrastructure Inc.',
  customerId: 'MVC-8842',
  accountType: 'Verified Enterprise Tier',
  location: 'Seattle Metro HQ',
}

export const sampleCustomerBookings = [
  { id: 'BK-7591', equipment: 'Caterpillar 320 GC', status: 'active', statusLabel: 'Active · Deployed', site: 'Alpine, Metro Expressway Expansion', rentalWindow: 'Nov 15 – Nov 30', duration: '7 days remaining', hours: '48.2 hrs (Normal)' },
  { id: 'BK-7904', equipment: 'CAT D6T Dozer (GPS)', status: 'active', statusLabel: 'Scheduled Delivery', site: 'West Industrial Park · Gate 4', rentalWindow: 'Nov 24 – Dec 02', duration: 'Delivery tomorrow, 8:00 AM', hours: 'Operator assigned' },
  { id: 'BK-8012', equipment: 'Komatsu PC138US-11 Excavator', status: 'pending', statusLabel: 'Request pending', site: 'South Utility Trench Project', rentalWindow: 'Nov 28 – Dec 05', duration: 'Awaiting fleet confirmation', hours: 'Request submitted today' },
  { id: 'BK-7420', equipment: 'Volvo L150H Wheel Loader', status: 'completed', statusLabel: 'Completed', site: 'North Quarry · Phase 2', rentalWindow: 'Nov 01 – Nov 08', duration: 'Returned Nov 08', hours: '36.5 hrs logged' },
  { id: 'BK-7306', equipment: 'Bobcat T770 Track Loader', status: 'completed', statusLabel: 'Completed', site: 'Apex Materials Yard', rentalWindow: 'Oct 18 – Oct 22', duration: 'Returned Oct 22', hours: '18.0 hrs logged' },
  { id: 'BK-7254', equipment: 'Liebherr LTM 1120 Mobile Crane', status: 'completed', statusLabel: 'Completed', site: 'Metro Bridge Works', rentalWindow: 'Oct 02 – Oct 06', duration: 'Returned Oct 06', hours: '24.0 hrs logged' },
  { id: 'BK-7117', equipment: 'CAT D6T Dozer (GPS)', status: 'completed', statusLabel: 'Completed', site: 'West Industrial Park', rentalWindow: 'Sep 15 – Sep 20', duration: 'Returned Sep 20', hours: '42.7 hrs logged' },
  { id: 'BK-7002', equipment: 'Caterpillar 320 GC', status: 'completed', statusLabel: 'Completed', site: 'Alpine Site · Phase 1', rentalWindow: 'Aug 22 – Aug 30', duration: 'Returned Aug 30', hours: '51.3 hrs logged' },
]

export const sampleUpcomingPayments = [
  { id: 'INV-2026-089', equipment: 'Caterpillar 320 GC · 15-day rate cycle', amount: 1450, due: 'Due Nov 28', status: 'Pending payment' },
  { id: 'INV-2026-092', equipment: 'West Industrial Park · Rigging fee', amount: 320, due: 'Due Dec 02', status: 'Pre-authorized' },
]

export const sampleRentalActivity = [
  { month: 'Jun', rentalDays: 8 },
  { month: 'Jul', rentalDays: 12 },
  { month: 'Aug', rentalDays: 18 },
  { month: 'Sep', rentalDays: 14 },
  { month: 'Oct', rentalDays: 21 },
  { month: 'Nov', rentalDays: 16 },
]

export const sampleDashboardNotifications = [
  { icon: 'local_shipping', title: 'Delivery scheduled tomorrow', message: 'CAT D6T Dozer · West Industrial Park, 8:00 AM', tone: 'blue' },
  { icon: 'receipt_long', title: 'Payment reminder', message: 'Invoice INV-2026-089 · $1,450 · Due Nov 28', tone: 'orange' },
  { icon: 'verified', title: 'Inspection completed', message: 'Your Caterpillar 320 GC passed its 150-point check.', tone: 'green' },
]
