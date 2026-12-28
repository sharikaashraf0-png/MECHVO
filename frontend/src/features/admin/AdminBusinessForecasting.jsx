import { downloadForecastCsv } from './businessForecastExport.js'
import { useEffect, useState } from 'react'
import { getBusinessForecast } from '../../api/businessForecasting.js'
import { money, monthLabel } from './adminReportsUtils.js'
import './AdminBusinessForecasting.css'

const defaults = {
  market_index: 1,
  available_ratio: 0.85,
  average_rental_days: 4,
  collection_ratio: 0.8,
  operating_cost_ratio: 0.65,
}

const controls = [
  {
    key: 'market_index',
    label: 'Market demand index',
    min: 0.75,
    max: 1.25,
    step: 0.05,
  },
  {
    key: 'available_ratio',
    label: 'Assumed fleet availability',
    min: 0.72,
    max: 0.98,
    step: 0.01,
    percentage: true,
  },
  {
    key: 'average_rental_days',
    label: 'Average rental days',
    min: 2,
    max: 6,
    step: 0.5,
  },
  {
    key: 'collection_ratio',
    label: 'Assumed collection rate',
    min: 0.65,
    max: 0.95,
    step: 0.01,
    percentage: true,
  },
  {
    key: 'operating_cost_ratio',
    label: 'Assumed operating cost ratio',
    min: 0.45,
    max: 0.85,
    step: 0.01,
    percentage: true,
  },
]

const modelNames = {
  rental_demand: 'Rental demand',
  revenue: 'Revenue',
  profit: 'Profit',
}

export default function AdminBusinessForecasting() {
  const [inputs, setInputs] = useState(defaults)
  const [submitted, setSubmitted] = useState(defaults)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    getBusinessForecast(submitted)
      .then((response) => {
        if (
          response?.status !== 'available' ||
          !response.totals ||
          !Array.isArray(response.categories) ||
          !response.models ||
          !Array.isArray(response.limitations)
        ) {
          throw new Error('Invalid forecasting response')
        }

        if (!cancelled) {
          setData(response)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null)
          setError(
            err?.message || 'Forecasting unavailable'
          )
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [submitted])

  function runForecast(event) {
    event?.preventDefault()

    setLoading(true)
    setError('')
    setData(null)
    setSubmitted({ ...inputs })
  }

  function resetForecast() {
    setInputs({ ...defaults })
    setLoading(true)
    setError('')
    setData(null)
    setSubmitted({ ...defaults })
  }

  const changed = controls.some(
    (control) =>
      inputs[control.key] !== submitted[control.key]
  )

  const maximum = Math.max(
    0,
    ...(data?.categories || []).map(
      (item) => item.predicted_bookings
    )
  )

  return (
    <section className="reports-panel business-ai">

      <div className="business-ai-heading">
        <div>
          <span className="business-ai-eyebrow">
            MACHINE LEARNING / BUSINESS INTELLIGENCE
          </span>
          <h2>AI Business Forecasting</h2>
          <p>
            Rental demand, revenue and operating profit
            scenario predictions.
          </p>
        </div>

        <span className="business-ai-badge">
          EXPERIMENTAL ML
        </span>
      </div>

      <div className="business-ai-notice">
        Trained on synthetic historical data.
        These are simulated business scenarios,
        not verified forecasts of actual future income.
        Forecast month is independent of the report date filter.
      </div>

      <form
        className="business-ai-form"
        onSubmit={runForecast}
      >
        <h3>Forecast assumptions</h3>

        <div className="business-ai-controls">
          {controls.map((control) => (
            <label key={control.key}>
              <span>
                {control.label}
                <strong>
                  {control.percentage
                    ? `${Math.round(inputs[control.key] * 100)}%`
                    : inputs[control.key]}
                </strong>
              </span>

              <input
                type="range"
                min={control.min}
                max={control.max}
                step={control.step}
                value={inputs[control.key]}
                disabled={loading}
                onChange={(event) => {
                  setInputs((previous) => ({
                    ...previous,
                    [control.key]: Number(event.target.value),
                  }))
                }}
              />
            </label>
          ))}
        </div>

        <div className="business-ai-actions">
          <button
            type="submit"
            disabled={loading}
            className="business-ai-primary"
          >
            {loading ? 'Generating...' : 'Generate AI forecast'}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={resetForecast}
            className="business-ai-secondary"
          >
            Reset assumptions
          </button>
        </div>

        {changed && (
          <p className="business-ai-note">
            Assumptions changed. Generate a new forecast
            to apply them.
          </p>
        )}
      </form>

      {loading && (
        <p role="status">
          Running trained machine learning models...
        </p>
      )}

      {error && (
        <div role="alert" className="business-ai-notice">
          {error}
        </div>
      )}

      {!loading && data && (
        <>
          <h3 className="business-ai-month">
            Scenario for {monthLabel(data.forecast_month)}
          </h3>

          <div className="business-ai-result-toolbar">
            <span>
              Synthetic scenario results - not actual income
            </span>

            <button
              type="button"
              className="business-ai-secondary"
              onClick={() => downloadForecastCsv(data)}
            >
              Download AI Forecast CSV
            </button>
          </div>

          <div className="business-ai-applied">
            <h3>Applied forecast assumptions</h3>

            <div className="business-ai-assumption-grid">
              {controls.map((control) => (
                <div key={control.key}>
                  <span>{control.label}</span>
                  <strong>
                    {control.percentage
                      ? `${Math.round(data.assumptions[control.key] * 100)}%`
                      : data.assumptions[control.key]}
                  </strong>
                </div>
              ))}

              <div>
                <span>Maintenance budget rate</span>
                <strong>
                  {Math.round(data.assumptions.maintenance_budget_rate * 100)}%
                </strong>
              </div>
            </div>

            <p>
              Historical reference: synthetic seasonal medians.
              Current fleet counts and rental rates come from
              the database.
            </p>
          </div>

          <div className="business-ai-metrics">
            <article>
              <span>AI Rental Demand Prediction</span>
              <strong>
                {data.totals.predicted_bookings.toFixed(1)}
              </strong>
              <small>Expected bookings in scenario</small>
              <small>XGBoost Poisson Regression</small>
            </article>

            <article>
              <span>AI Revenue Prediction</span>
              <strong>
                {money(data.totals.predicted_revenue)}
              </strong>
              <small>Simulated rental collections</small>
              <small>XGBoost Gradient Boosting</small>
            </article>

            <article>
              <span>AI Profit Prediction</span>
              <strong>
                {money(data.totals.predicted_profit)}
              </strong>
              <small>Simulated operating profit before tax</small>
              <small>XGBoost Gradient Boosting</small>
            </article>
          </div>

          <div className="business-ai-expense">
            <span>Implied operating expenses</span>
            <strong>
              {money(data.totals.implied_operating_expenses)}
            </strong>
          </div>

          <h3>Financial scenario comparison</h3>

          <div className="business-ai-financial-chart">
            {[
              {
                label: 'Simulated revenue',
                value: data.totals.predicted_revenue,
                color: 'revenue',
              },
              {
                label: 'Implied operating expenses',
                value: data.totals.implied_operating_expenses,
                color: 'expenses',
              },
              {
                label: 'Simulated operating profit',
                value: data.totals.predicted_profit,
                color: data.totals.predicted_profit < 0
                  ? 'loss'
                  : 'profit',
              },
            ].map((item) => {
              const scale = Math.max(
                1,
                Math.abs(data.totals.predicted_revenue),
                Math.abs(data.totals.implied_operating_expenses),
                Math.abs(data.totals.predicted_profit),
              )

              const width = Math.min(
                100,
                Math.abs(item.value) / scale * 100,
              )

              return (
                <div key={item.label}>
                  <div className="business-ai-demand-label">
                    <span>{item.label}</span>
                    <strong>{money(item.value)}</strong>
                  </div>

                  <div className="business-ai-track">
                    <i
                      className={`financial-bar-${item.color}`}
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              )
            })}

            <p className="business-ai-note">
              Bars compare absolute monetary amounts.
              Negative profit is displayed as a loss.
            </p>
          </div>

          <h3>Category-wise rental demand</h3>

          <div className="business-ai-demand">
            {data.categories.map((item) => (
              <div key={item.category}>
                <div className="business-ai-demand-label">
                  <span>{item.category}</span>
                  <strong>
                    {item.predicted_bookings.toFixed(1)}
                  </strong>
                </div>

                <div className="business-ai-track">
                  <i style={{
                    width: `${maximum > 0
                      ? Math.min(100, item.predicted_bookings / maximum * 100)
                      : 0}%`,
                  }} />
                </div>
              </div>
            ))}
          </div>

          <h3>Category financial predictions</h3>

          <div className="reports-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Equipment category</th>
                  <th>Bookings</th>
                  <th>Revenue</th>
                  <th>Operating profit</th>
                </tr>
              </thead>

              <tbody>
                {data.categories.map((item) => (
                  <tr key={item.category}>
                    <td>{item.category}</td>
                    <td>
                      {item.predicted_bookings.toFixed(1)}
                    </td>
                    <td>
                      {money(item.predicted_revenue)}
                    </td>
                    <td>
                      {money(item.predicted_profit)}
                      {item.profit_adjusted && (
                        <small>Consistency adjusted</small>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {data.excluded_categories?.length > 0 && (
            <p className="business-ai-notice">
              Unsupported categories:
              {' '}{data.excluded_categories.join(', ')}.
              Retraining required.
            </p>
          )}

          {data.profit_adjustment_count > 0 && (
            <p className="business-ai-note">
              Profit consistency adjustment applied to
              {' '}{data.profit_adjustment_count} categories.
            </p>
          )}

          <details className="business-ai-evaluation">
            <summary>ML model evaluation</summary>

            <p>
              Synthetic held-out test results.
              R-squared is not an accuracy percentage.
            </p>

            <div className="reports-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>R-squared</th>
                    <th>MAE</th>
                    <th>RMSE</th>
                    <th>Baseline MAE</th>
                  </tr>
                </thead>

                <tbody>
                  {Object.entries(data.models).map(
                    ([key, model]) => (
                      <tr key={key}>
                        <td>
                          {modelNames[key] || key}
                          <small>{model.algorithm}</small>
                        </td>
                        <td>
                          {model.test_metrics.r2.toFixed(4)}
                        </td>
                        <td>
                          {key === 'rental_demand'
                            ? model.test_metrics.mae.toFixed(2)
                            : money(model.test_metrics.mae)}
                        </td>
                        <td>
                          {key === 'rental_demand'
                            ? model.test_metrics.rmse.toFixed(2)
                            : money(model.test_metrics.rmse)}
                        </td>
                        <td>
                          {key === 'rental_demand'
                            ? model.baseline_metrics.mae.toFixed(2)
                            : money(model.baseline_metrics.mae)}
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
            </div>
          </details>

          <section className="business-ai-evaluation business-ai-limitations">
            <h3>Forecast methodology and limitations</h3>

            <ul>
              {data.limitations.map((note) => (
                <li key={note}>
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </section>
  )
}
