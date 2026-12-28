import test from 'node:test'
import assert from 'node:assert/strict'

import {
  encodeForecastCsv,
  buildForecastCsv,
} from './businessForecastExport.js'

const fixture = {
  status: 'available',
  training_source: 'synthetic',
  forecast_month: '2027-01',

  assumptions: {
    market_index: 1,
    available_ratio: 0.85,
    collection_ratio: 0.8,
    operating_cost_ratio: 0.65,
  },

  totals: {
    predicted_bookings: 10.5,
    predicted_revenue: 100000,
    predicted_profit: 25000,
    implied_operating_expenses: 75000,
  },

  categories: [
    {
      category: 'Small Equipment & Tools',
      fleet_count: 30,
      average_rate: 1000,
      predicted_bookings: 10.5,
      predicted_revenue: 100000,
      predicted_profit: 25000,
      implied_operating_expenses: 75000,
      profit_adjusted: false,
    },
  ],

  models: {
    rental_demand: {
      algorithm: 'XGBoost Poisson Regression',
      test_metrics: {
        r2: 0.75,
        mae: 2.77,
        rmse: 3.76,
      },
      baseline_metrics: {
        mae: 3.47,
      },
    },
  },

  excluded_categories: [],
  limitations: [
    'Synthetic data only',
    'Not approved for business decisions',
  ],
}

test('CSV includes forecast month and synthetic source', () => {
  const csv = buildForecastCsv(fixture)

  assert.ok(csv.includes('2027-01'))
  assert.ok(csv.includes('Synthetic'))
  assert.ok(csv.includes('Experimental'))
})

test('CSV includes applied assumptions', () => {
  const csv = buildForecastCsv(fixture)

  assert.ok(csv.includes('market_index'))
  assert.ok(csv.includes('collection_ratio'))
})

test('CSV includes category predictions', () => {
  const csv = buildForecastCsv(fixture)

  assert.ok(csv.includes('Small Equipment & Tools'))
  assert.ok(csv.includes('100000'))
  assert.ok(csv.includes('25000'))
})

test('CSV includes model evaluation and limitations', () => {
  const csv = buildForecastCsv(fixture)

  assert.ok(csv.includes('XGBoost Poisson Regression'))
  assert.ok(csv.includes('Baseline MAE'))
  assert.ok(csv.includes('Synthetic data only'))
})

test('CSV escapes quotation marks', () => {
  assert.equal(
    encodeForecastCsv([['A "quoted" value']]),
    '"A ""quoted"" value"',
  )
})

test('CSV protects spreadsheet formula injection', () => {
  const csv = encodeForecastCsv([
    ['=1+1', '+1+1', '@SUM(A1)', '-1+1'],
  ])

  assert.ok(csv.includes("'=1+1"))
  assert.ok(csv.includes("'+1+1"))
  assert.ok(csv.includes("'@SUM(A1)"))
  assert.ok(csv.includes("'-1+1"))
})

test('CSV preserves numeric negative profit', () => {
  assert.equal(
    encodeForecastCsv([[-25000]]),
    '"-25000"',
  )
})

test('Invalid forecast cannot be exported', () => {
  assert.throws(() => buildForecastCsv(null))
  assert.throws(() => buildForecastCsv({ status: 'error' }))
})

