export const reportPeriods = [
  { id: 'last_7_days', label: 'Last 7 days' },
  { id: 'last_30_days', label: 'Last 30 days' },
  { id: 'this_quarter', label: 'This quarter' },
  { id: 'year_to_date', label: 'Year to date' },
]

export function money(value) {
  if (value === null || value === undefined || value === '') {
    return 'Not recorded'
  }

  const amount = Number(value)

  if (!Number.isFinite(amount)) return 'Invalid amount'

  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

export function pct(value) {
  if (value === null || value === undefined) {
    return 'Not available'
  }

  const amount = Number(value)

  return Number.isFinite(amount)
    ? `${amount.toFixed(2)}%`
    : 'Not available'
}

export function monthLabel(value) {
  return new Intl.DateTimeFormat('en-IN', {
    month: 'short',
    year: '2-digit',
    timeZone: 'UTC',
  }).format(new Date(`${value}-01T00:00:00Z`))
}

export function validateReport(data, period) {
  if (
    !data ||
    data.source !== 'database' ||
    data.currency !== 'INR' ||
    data.period !== period ||
    !data.summary ||
    !data.current_ledger ||
    !data.customer_activity ||
    !Array.isArray(data.monthly_trends) ||
    !Array.isArray(data.equipment_performance) ||
    !Array.isArray(data.maintenance_details) ||
    !Array.isArray(data.booking_statuses) ||
    !Array.isArray(data.limitations)
  ) {
    throw new Error('Invalid reports API response.')
  }

  return data
}

export function barPercent(value, maximum) {
  const number = Number(value)
  const max = Number(maximum)

  if (
    !Number.isFinite(number) ||
    !Number.isFinite(max) ||
    max <= 0
  ) return 0

  return Math.min(100, Math.max(0, number / max * 100))
}

export function encodeCsv(rows) {
  return rows.map((row) =>
    row.map((value) => {
      let cell = String(value ?? '')

      // Prevent spreadsheet formula injection.
      if (
        typeof value === 'string' &&
        /^[\s]*[=+\-@]/.test(cell) &&
        !/^-?\d+(\.\d+)?$/.test(cell)
      ) {
        cell = "'" + cell
      }

      if (/^[\t\r\n]/.test(cell)) {
        cell = "'" + cell
      }

      return `"${cell.replaceAll('"', '""')}"`
    }).join(',')
  ).join('\r\n')
}

export function buildReportCatalog(data) {
  const s = data.summary
  const ledger = data.current_ledger
  const customers = data.customer_activity

  return [
    {
      id: 'financial-summary',
      title: 'Rental Revenue Summary',
      category: 'Financial',
      description: 'Recorded payments and confirmed booking values',
      rows: [
        ['Metric', 'Value'],
        ['Recorded rental income INR', s.recorded_income],
        ['Payment records', s.payment_count],
        ['Confirmed booking value INR', s.confirmed_booking_value],
        ['Confirmed bookings', s.confirmed_bookings],
        [],
        ['Month', 'Recorded income INR', 'Bookings'],
        ...data.monthly_trends.map((row) => [
          row.month,
          row.recorded_income,
          row.bookings,
        ]),
      ],
    },
    {
      id: 'equipment-performance',
      title: 'Equipment Performance',
      category: 'Fleet Utilization',
      description: 'Confirmed bookings grouped by equipment',
      rows: [
        ['Fleet size', s.total_equipment],
        ['Booked asset days', s.booked_asset_days],
        ['Fleet calendar days', s.fleet_calendar_days],
        ['Booking utilization percent', s.booking_utilization_percent],
        [],
        [
          'Equipment ID',
          'Equipment',
          'Category',
          'Bookings',
          'Booking value INR',
          'Paid against selected bookings INR',
        ],
        ...data.equipment_performance.map((row) => [
          row.equipment_id,
          row.equipment_name,
          row.category,
          row.bookings,
          row.booking_value,
          row.recorded_paid,
        ]),
      ],
    },
    {
      id: 'maintenance-expenses',
      title: 'Maintenance Expense Summary',
      category: 'Maintenance',
      description: 'Completed service records and recorded costs',
      rows: [
        ['Completed services', s.completed_services],
        ['Total recorded cost INR', s.maintenance_cost],
        ['Services without recorded cost', s.missing_cost_records],
        [],
        ['Record ID', 'Equipment', 'Type', 'Date', 'Cost INR'],
        ...data.maintenance_details.map((row) => [
          row.maintenance_id,
          row.equipment_name,
          row.maintenance_type,
          row.maintenance_date,
          row.cost,
        ]),
      ],
    },
    {
      id: 'customer-activity',
      title: 'Customer Booking Activity',
      category: 'Customer Activity',
      description: 'Customers with confirmed bookings in the period',
      rows: [
        ['Metric', 'Value'],
        ['Customers with confirmed bookings', customers.active_customers],
        ['Repeat customers in period', customers.repeat_customers],
        ['Confirmed bookings', customers.confirmed_bookings],
        [],
        ['Booking status', 'Count'],
        ...data.booking_statuses.map((row) => [
          row.status,
          row.bookings,
        ]),
      ],
    },
    {
      id: 'payment-balances',
      title: 'Current Payment Balances',
      category: 'Financial',
      description: 'Current payable ledger across all dates',
      rows: [
        ['Scope', 'Current all-time payable ledger'],
        ['Payable bookings', ledger.payable_bookings],
        ['Booking value INR', ledger.booking_total],
        ['Paid INR', ledger.paid_total],
        ['Outstanding INR', ledger.outstanding],
        ['Overpaid INR', ledger.overpaid],
        ['Collection percent', ledger.collection_percent],
      ],
    },
    {
      id: 'income-maintenance',
      title: 'Income and Maintenance Overview',
      category: 'Financial',
      description: 'Recorded income compared with maintenance costs',
      rows: [
        ['Recorded income INR', s.recorded_income],
        ['Recorded maintenance cost INR', s.maintenance_cost],
        ['Income less recorded maintenance INR', s.income_less_maintenance],
        ['Missing maintenance costs', s.missing_cost_records],
        ['Note', 'This difference is not net profit.'],
      ],
    },
  ]
}

export function reportMetadata(data) {
  return [
    ['MECHVO Reports and Analytics'],
    ['Source', 'Database'],
    ['Currency', 'INR'],
    ['Period', data.period],
    ['Start date', data.start_date],
    ['End date', data.end_date],
    ['Generated at', data.generated_at],
    [],
  ]
}

export function buildFullReport(data) {
  return [
    ...reportMetadata(data),
    ...buildReportCatalog(data).flatMap((report) => [
      [report.title],
      ...report.rows,
      [],
    ]),
    ['Reporting limitations'],
    ...data.limitations.map((note) => [note]),
  ]
}
