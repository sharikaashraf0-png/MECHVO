export function encodeForecastCsv(rows) {
  return rows.map((row) =>
    row.map((value) => {
      let cell = String(value ?? '')

      if (
        typeof value === 'string' &&
        /^[\s]*[=+\-@]|^[\t\r\n]/.test(cell)
      ) {
        cell = `'${cell}`
      }

      return `"${cell.replaceAll('"', '""')}"`
    }).join(',')
  ).join('\r\n')
}

export function buildForecastCsv(data) {
  if (
    data?.status !== 'available' ||
    data.training_source !== 'synthetic'
  ) {
    throw new Error('No valid forecast available')
  }

  const rows = [
    ['MECHVO AI BUSINESS FORECAST'],
    ['Forecast month', data.forecast_month],
    ['Mode', 'Experimental'],
    ['Training source', 'Synthetic'],
    ['Currency', 'INR'],
    ['Production approved', 'No'],
    ['Warning', 'Simulated scenario, not verified business income'],
    [],
    ['APPLIED SCENARIO ASSUMPTIONS'],
    ['Assumption', 'Value'],
    ...Object.entries(data.assumptions || {}),
    [],
    ['FORECAST SUMMARY'],
    ['Metric', 'Value'],
    ['Expected bookings', data.totals.predicted_bookings],
    ['Simulated revenue', data.totals.predicted_revenue],
    ['Simulated operating profit', data.totals.predicted_profit],
    ['Implied operating expenses', data.totals.implied_operating_expenses],
    [],
    ['CATEGORY PREDICTIONS'],
    [
      'Equipment category',
      'Fleet count',
      'Average daily rate INR',
      'Expected bookings',
      'Revenue INR',
      'Operating profit INR',
      'Implied expenses INR',
      'Profit adjusted',
    ],
    ...data.categories.map((item) => [
      item.category,
      item.fleet_count,
      item.average_rate,
      item.predicted_bookings,
      item.predicted_revenue,
      item.predicted_profit,
      item.implied_operating_expenses,
      item.profit_adjusted ? 'Yes' : 'No',
    ]),
    [],
    ['MODEL EVALUATION - SYNTHETIC TEST DATA'],
    [
      'Target',
      'Algorithm',
      'R-squared',
      'MAE',
      'RMSE',
      'Baseline MAE',
    ],
    ...Object.entries(data.models).map(([key, model]) => [
      key,
      model.algorithm,
      model.test_metrics.r2,
      model.test_metrics.mae,
      model.test_metrics.rmse,
      model.baseline_metrics.mae,
    ]),
    [],
    ['EXCLUDED CATEGORIES'],
    ...(data.excluded_categories || []).map((item) => [item]),
    [],
    ['LIMITATIONS'],
    ...data.limitations.map((item) => [item]),
  ]

  return encodeForecastCsv(rows)
}

export function downloadForecastCsv(data) {
  const csv = buildForecastCsv(data)

  const blob = new Blob(
    ['\uFEFF', csv],
    { type: 'text/csv;charset=utf-8;' },
  )

  const url = URL.createObjectURL(blob)

  const link = document.createElement('a')

  link.href = url
  link.download = `MECHVO_AI_Forecast_${data.forecast_month}.csv`

  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
