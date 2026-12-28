import test from 'node:test'
import assert from 'node:assert/strict'

import {
  money,
  pct,
  barPercent,
  encodeCsv,
  validateReport,
  buildReportCatalog,
  buildFullReport,
} from './adminReportsUtils.js'

const data = {
  source: 'database',
  currency: 'INR',
  period: 'last_30_days',
  start_date: '2026-11-24',
  end_date: '2026-12-23',
  generated_at: '2026-12-23T00:00:00+05:30',

  summary: {
    recorded_income: 9250,
    payment_count: 1,
    confirmed_booking_value: 186550,
    confirmed_bookings: 12,
    total_equipment: 103,
    booked_asset_days: 25,
    fleet_calendar_days: 3090,
    booking_utilization_percent: 0.81,
    completed_services: 1,
    maintenance_cost: 1000,
    missing_cost_records: 0,
    income_less_maintenance: 8250,
  },

  current_ledger: {
    payable_bookings: 12,
    booking_total: 186550,
    paid_total: 9250,
    outstanding: 177300,
    overpaid: 0,
    collection_percent: 4.96,
  },

  customer_activity: {
    active_customers: 4,
    repeat_customers: 3,
    confirmed_bookings: 12,
  },

  monthly_trends: [
    { month: '2026-12', recorded_income: 9250, bookings: 10 },
  ],

  equipment_performance: [],
  maintenance_details: [],
  booking_statuses: [],
  limitations: ['Income less maintenance is not net profit.'],
}

test('INR formatting', () => {
  assert.equal(money(9250), '\u20B99,250.00')
  assert.equal(money(177300), '\u20B91,77,300.00')
  assert.equal(money(null), 'Not recorded')
})

test('percentage formatting', () => {
  assert.equal(pct(0.81), '0.81%')
  assert.equal(pct(0), '0.00%')
  assert.equal(pct(null), 'Not available')
})

test('zero chart values remain zero', () => {
  assert.equal(barPercent(0, 100), 0)
  assert.equal(barPercent(50, 100), 50)
  assert.equal(barPercent(0, 0), 0)
  assert.equal(barPercent(200, 100), 100)
})

test('CSV escapes quotes and blocks formulas', () => {
  assert.equal(encodeCsv([['a"b']]), '"a""b"')
  assert.equal(encodeCsv([['=1+1']]), '"\'=1+1"')
  assert.equal(encodeCsv([[-100]]), '"-100"')
})

test('valid database response accepted', () => {
  assert.equal(validateReport(data, 'last_30_days'), data)
})

test('invalid response and stale period rejected', () => {
  assert.throws(() => validateReport({}, 'last_30_days'))
  assert.throws(() => validateReport(data, 'last_7_days'))
})

test('all six reports generated from response', () => {
  assert.equal(buildReportCatalog(data).length, 6)
})

test('full CSV includes actual ledger and limitations', () => {
  const csv = encodeCsv(buildFullReport(data))

  assert.ok(csv.includes('177300'))
  assert.ok(csv.includes('9250'))
  assert.ok(csv.includes('INR'))
  assert.ok(csv.includes('not net profit'))
})

test('empty detail arrays supported', () => {
  assert.doesNotThrow(() => buildFullReport(data))
})
