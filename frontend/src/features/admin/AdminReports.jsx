import AdminBusinessForecasting from './AdminBusinessForecasting.jsx'
import { useEffect, useMemo, useState } from 'react'
import { getAdminReports } from '../../api/adminReports.js'
import {
  reportPeriods,
  money,
  pct,
  monthLabel,
  validateReport,
  barPercent,
  encodeCsv,
  buildReportCatalog,
  reportMetadata,
  buildFullReport,
} from './adminReportsUtils.js'
import './AdminReports.css'

const categories = [
  'All reports',
  'Financial',
  'Fleet Utilization',
  'Maintenance',
  'Customer Activity',
]

function downloadCsv(filename, rows) {
  const blob = new Blob(
    ['\uFEFF', encodeCsv(rows)],
    { type: 'text/csv;charset=utf-8' },
  )

  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename

  document.body.appendChild(link)
  link.click()
  link.remove()

  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function MiniBars({
  data,
  metric,
  formatter = money,
  color = 'orange',
  label,
}) {
  const maximum = Math.max(
    0,
    ...data.map((item) => Number(item[metric])),
  )

  return (
    <div
      className={`report-bars report-bars-${color} live-report-bars`}
      role="img"
      aria-label={`${label}: ${data.map((item) =>
        `${item.month} ${formatter(item[metric])}`
      ).join(', ')}`}
    >
      {data.map((item) => (
        <div className="report-bar-column" key={item.month}>
          <span className="report-bar-value">
            {formatter(item[metric])}
          </span>
          <div className="report-bar-track">
            <i style={{
              height: `${barPercent(item[metric], maximum)}%`,
              minHeight: 0,
            }} />
          </div>
          <small>{monthLabel(item.month)}</small>
        </div>
      ))}
    </div>
  )
}

function Metric({ label, value, detail }) {
  return (
    <article>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  )
}

function PanelHeader({ title, detail }) {
  return (
    <header>
      <div>
        <h2>{title}</h2>
        <p>{detail}</p>
      </div>
    </header>
  )
}

export default function AdminReports() {
  const [periodId, setPeriodId] = useState('last_30_days')
  const [search, setSearch] = useState('')
  const [reportType, setReportType] = useState('All reports')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [refresh, setRefresh] = useState(0)

  const period = reportPeriods.find(
    (item) => item.id === periodId
  )

  useEffect(() => {
    let cancelled = false

    getAdminReports(periodId)
      .then((response) => {
        const result = validateReport(response, periodId)

        if (!cancelled) {
          setData(result)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null)
          setError(err?.message || 'Unable to load reports.')
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [periodId, refresh])

  const ready = !loading && !error && data?.period === periodId

  const reports = useMemo(
    () => data ? buildReportCatalog(data) : [],
    [data],
  )

  const filteredReports = useMemo(() => {
    const term = search.trim().toLowerCase()

    return reports.filter((report) =>
      (reportType === 'All reports' ||
        report.category === reportType) &&
      `${report.title} ${report.category} ${report.description}`
        .toLowerCase().includes(term)
    )
  }, [reports, search, reportType])

  function selectPeriod(id) {
    if (id === periodId) return

    setLoading(true)
    setError('')
    setData(null)
    setPeriodId(id)
  }

  function reload() {
    setLoading(true)
    setError('')
    setData(null)
    setRefresh((value) => value + 1)
  }

  function exportAll() {
    if (!ready) return

    downloadCsv(
      `mechvo-report-${periodId}-${data.end_date}.csv`,
      buildFullReport(data),
    )
  }

  function exportOne(report) {
    if (!ready) return

    downloadCsv(
      `mechvo-${report.id}-${data.end_date}.csv`,
      [
        ...reportMetadata(data),
        [report.title],
        ...report.rows,
        [],
        ['Reporting limitations'],
        ...data.limitations.map((note) => [note]),
      ],
    )
  }

  const s = data?.summary
  const ledger = data?.current_ledger
  const customers = data?.customer_activity

  return (
    <main className="admin-reports-page live-reports">

      <div className="reports-heading">
        <div>
          <p className="reports-eyebrow">
            FLEET INTELLIGENCE / PERFORMANCE &amp; BI
          </p>
          <h1>Reports &amp; Analytics</h1>
          <p>
            Rental collections, booking activity,
            fleet utilization and maintenance expenses.
          </p>
        </div>

        <div className="reports-heading-actions">
          <button
            className="reports-secondary"
            onClick={reload}
            disabled={loading}
          >
            Refresh
          </button>

          <button
            className="reports-secondary"
            onClick={exportAll}
            disabled={!ready}
          >
            Export report
          </button>

          <button
            className="reports-primary"
            onClick={() => window.print()}
            disabled={!ready}
          >
            Print report
          </button>
        </div>
      </div>

      <div className="reports-live-banner">
        <b>DATABASE ANALYTICS</b>
        <span>
          Reports use recorded MECHVO data.
          Payments are manually recorded, not bank-verified.
        </span>
      </div>

      <div className="reports-filter-bar">
        <div
          className="reports-period-tabs"
          aria-label="Report date range"
        >
          {reportPeriods.map((item) => (
            <button
              key={item.id}
              className={periodId === item.id ? 'active' : ''}
              aria-pressed={periodId === item.id}
              onClick={() => selectPeriod(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <span>
          {period.label}
          {ready && ` | ${data.start_date} to ${data.end_date}`}
        </span>
      </div>

      {loading && (
        <section className="reports-panel reports-state" role="status">
          Loading database reports...
        </section>
      )}

      {!loading && error && (
        <section className="reports-panel reports-state" role="alert">
          <h2>Reports unavailable</h2>
          <p>{error}</p>
          <button className="reports-primary" onClick={reload}>
            Try again
          </button>
        </section>
      )}

      {ready && (
        <>
          <section className="reports-metrics">
            <Metric
              label="Recorded rental income"
              value={money(s.recorded_income)}
              detail={`${s.payment_count} paid payment record(s) in period`}
            />

            <Metric
              label="Total bookings"
              value={s.total_bookings}
              detail={`${s.confirmed_bookings} confirmed payable bookings`}
            />

            <Metric
              label="Booking utilization"
              value={pct(s.booking_utilization_percent)}
              detail={`${s.booked_asset_days} of ${s.fleet_calendar_days} asset-days`}
            />

            <Metric
              label="Most booked equipment"
              value={s.most_rented_equipment?.equipment_name || 'No bookings'}
              detail={
                s.most_rented_equipment
                  ? `${s.most_rented_equipment.bookings} confirmed bookings`
                  : 'No confirmed bookings in period'
              }
            />

            <Metric
              label="Maintenance cost"
              value={money(s.maintenance_cost)}
              detail={`${s.completed_services} completed service(s)`}
            />
          </section>

          <section className="reports-chart-grid">
            <article className="reports-panel">
              <PanelHeader
                title="Monthly rental collections"
                detail="Currently paid records by payment date"
              />
              <MiniBars
                data={data.monthly_trends}
                metric="recorded_income"
                label="Monthly recorded rental collections"
              />
            </article>

            <article className="reports-panel">
              <PanelHeader
                title="Booking trends"
                detail="Bookings grouped by creation month"
              />
              <MiniBars
                data={data.monthly_trends}
                metric="bookings"
                formatter={(value) => String(value)}
                color="navy"
                label="Monthly booking counts"
              />
            </article>
          </section>

          <section className="reports-panel reports-equipment-panel">
            <PanelHeader
              title="Equipment performance"
              detail="Confirmed bookings created in the selected period"
            />

            <div className="equipment-performance-list">
              {data.equipment_performance.map((item, index) => (
                <article key={item.equipment_id}>
                  <div className="equipment-rank">{index + 1}</div>

                  <div className="equipment-performance-name">
                    <strong>{item.equipment_name}</strong>
                    <small>
                      EQ-{item.equipment_id} | {item.category} |
                      {' '}{item.bookings} {item.bookings === 1 ? 'booking' : 'bookings'}
                    </small>

                    <div className="equipment-utilization-track">
                      <i style={{
                        width: `${barPercent(
                          item.bookings,
                          data.equipment_performance[0]?.bookings,
                        )}%`,
                      }} />
                    </div>
                  </div>

                  <div className="equipment-performance-stats">
                    <span>Booking value</span>
                    <b>{money(item.booking_value)}</b>
                    <span>Paid: {money(item.recorded_paid)}</span>
                  </div>
                </article>
              ))}
            </div>

            {!data.equipment_performance.length && (
              <p className="reports-empty">
                No confirmed equipment bookings in this period.
              </p>
            )}

            <p className="reports-insight-note">
              Bars compare booking counts.
              Paid totals include all payment dates for these bookings.
            </p>
          </section>

          <section className="reports-insight-grid">
            <article className="reports-panel">
              <PanelHeader
                title="Customer activity"
                detail="Confirmed bookings in selected period"
              />

              <div className="customer-activity-stats">
                <div>
                  <strong>{customers.active_customers}</strong>
                  <span>Customers</span>
                </div>
                <div>
                  <strong>{customers.repeat_customers}</strong>
                  <span>Repeat customers</span>
                </div>
                <div>
                  <strong>{customers.confirmed_bookings}</strong>
                  <span>Confirmed bookings</span>
                </div>
              </div>

              <p className="reports-insight-note">
                Repeat customers have more than one confirmed
                booking created within this period.
              </p>
            </article>

            <article className="reports-panel">
              <PanelHeader
                title="Payments & outstanding"
                detail="Current all-time payable ledger"
              />

              <div className="financial-summary">
                <div>
                  <span>Paid</span>
                  <strong>{money(ledger.paid_total)}</strong>
                </div>
                <div>
                  <span>Outstanding</span>
                  <strong>{money(ledger.outstanding)}</strong>
                </div>
                <div>
                  <span>Collection rate</span>
                  <strong>{pct(ledger.collection_percent)}</strong>
                </div>
              </div>

              <div className="financial-progress">
                <i style={{
                  width: `${barPercent(ledger.collection_percent, 100)}%`,
                }} />
              </div>

              <p className="reports-insight-note">
                Payable booking value: {money(ledger.booking_total)}.
                Pending approval, rejected and cancelled bookings
                are excluded. This section is independent of date filters.
              </p>

              {Number(ledger.overpaid) > 0 && (
                <p className="reports-insight-note">
                  Overpaid amount: {money(ledger.overpaid)}
                </p>
              )}
            </article>
          </section>

          <section className="reports-panel reports-expense-panel">
            <PanelHeader
              title="Income and maintenance costs"
              detail="Recorded amounts in the selected period"
            />

            <div className="income-expense-bars">
              {[
                ['Recorded income', s.recorded_income, 'income-track'],
                ['Maintenance costs', s.maintenance_cost, 'expense-track'],
              ].map(([label, value, className]) => (
                <div key={label}>
                  <span>{label}</span>

                  <div className={className}>
                    <i style={{
                      width: `${barPercent(
                        value,
                        Math.max(
                          Number(s.recorded_income),
                          Number(s.maintenance_cost),
                        ),
                      )}%`,
                    }} />
                  </div>

                  <strong>{money(value)}</strong>
                </div>
              ))}
            </div>

            <div className="reports-difference">
              <span>Income less recorded maintenance</span>
              <strong>{money(s.income_less_maintenance)}</strong>
            </div>

            <p className="reports-insight-note">
              This difference is not net profit.
              Fuel, salaries, transport, taxes and other operating
              expenses are not included.
            </p>

            {s.missing_cost_records > 0 && (
              <p className="reports-insight-note">
                {s.missing_cost_records} completed service records
                have no recorded cost.
              </p>
            )}
          </section>

          <section className="reports-panel reports-table-panel">
            <PanelHeader
              title="Booking status breakdown"
              detail="Current statuses of bookings created in this period"
            />

            <div className="reports-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Status</th>
                    <th>Bookings</th>
                  </tr>
                </thead>
                <tbody>
                  {data.booking_statuses.map((row) => (
                    <tr key={row.status}>
                      <td className="reports-status-label">
                        {row.status.replaceAll('_', ' ')}
                      </td>
                      <td>{row.bookings}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!data.booking_statuses.length && (
              <p className="reports-empty">No bookings in this period.</p>
            )}
          </section>

          <section className="reports-panel reports-table-panel">
            <PanelHeader
              title="Maintenance expense records"
              detail="Completed services within the selected dates"
            />

            <div className="reports-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Equipment</th>
                    <th>Service type</th>
                    <th>Date</th>
                    <th>Recorded cost</th>
                  </tr>
                </thead>

                <tbody>
                  {data.maintenance_details.map((row) => (
                    <tr key={row.maintenance_id}>
                      <td>{row.equipment_name}</td>
                      <td>{row.maintenance_type}</td>
                      <td>{row.maintenance_date}</td>
                      <td>{money(row.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!data.maintenance_details.length && (
              <p className="reports-empty">
                No completed services in this period.
              </p>
            )}
          </section>

          <section className="reports-panel reports-table-panel">
            <header>
              <div>
                <h2>Download reports</h2>
                <p>Export current database report summaries</p>
              </div>

              <label className="reports-search">
                <input
                  aria-label="Search reports"
                  placeholder="Search reports"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                />
              </label>
            </header>

            <div className="report-type-tabs">
              {categories.map((category) => (
                <button
                  key={category}
                  className={reportType === category ? 'active' : ''}
                  aria-pressed={reportType === category}
                  onClick={() => setReportType(category)}
                >
                  {category}
                </button>
              ))}
            </div>

            <div className="reports-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Report title</th>
                    <th>Category</th>
                    <th>Format</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {filteredReports.map((report) => (
                    <tr key={report.id}>
                      <td>
                        <strong>{report.title}</strong>
                        <small>{report.description}</small>
                      </td>
                      <td>{report.category}</td>
                      <td>
                        <span className="report-format">CSV</span>
                      </td>
                      <td>
                        <button
                          className="report-download"
                          onClick={() => exportOne(report)}
                        >
                          Download CSV
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!filteredReports.length && (
              <p className="reports-empty">
                No reports match your search.
              </p>
            )}
          </section>

          <AdminBusinessForecasting />

          <section className="reports-panel reports-methodology">
            <h2>Reporting methodology</h2>
            <ul>
              {data.limitations.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>

            <p>
              Generated: {new Date(data.generated_at).toLocaleString(
                'en-IN',
                { timeZone: 'Asia/Kolkata' },
              )} IST
            </p>
          </section>
        </>
      )}
    </main>
  )
}
