import { useEffect, useState } from 'react'
import { getAdminDashboard } from '../../api/adminDashboard.js'
import {
  formatDashboardMoney,
  formatDate,
  getDashboardRecentRequests,
  getDashboardEquipmentStatuses,
  getDashboardMetricCards,
  getDashboardRevenueOverview,
  loadAdminDashboard,
} from './adminDashboardUtils.js'
import './AdminDashboard.css'

function MetricCard({ item }) {
  return <article className="admin-metric-card">
    <span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span>
    <div><p>{item.label}</p><strong>{item.format === 'currency' ? formatDashboardMoney(item.value) : Number(item.value || 0).toLocaleString()}</strong>{item.detail && <small>{item.detail}</small>}</div>
  </article>
}

function EmptyState({ children }) {
  return <p className="admin-dashboard-empty">{children}</p>
}

export default function AdminDashboard() {
  const [dashboard, setDashboard] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true
    loadAdminDashboard(getAdminDashboard, 'this_month')
      .then((data) => { if (active) setDashboard(data) })
      .catch((requestError) => { if (active) setError(requestError.message || 'Dashboard data could not be loaded.') })
      .finally(() => { if (active) setIsLoading(false) })
    return () => { active = false }
  }, [retryKey])

  function retryDashboard() {
    setIsLoading(true)
    setError('')
    setRetryKey((current) => current + 1)
  }

  if (isLoading) return <section className="admin-dashboard"><p className="admin-dashboard-state" role="status">Loading dashboard data…</p></section>
  if (error || !dashboard) return <section className="admin-dashboard"><div className="admin-dashboard-state admin-dashboard-error" role="alert"><p>{error || 'Dashboard data is unavailable.'}</p><button type="button" onClick={retryDashboard}>Retry</button></div></section>

  const recentRequests = getDashboardRecentRequests(
    dashboard.recent_bookings,
    dashboard.recent_rental_requests,
  )
  const metrics = getDashboardMetricCards(dashboard)
  const equipment = getDashboardEquipmentStatuses(dashboard.equipment_counts)
  const revenue = getDashboardRevenueOverview(dashboard)

  return <section className="admin-dashboard" aria-labelledby="admin-dashboard-title">
    <header className="admin-dashboard-welcome">
      <div><h1 id="admin-dashboard-title">Welcome back, Admin</h1><p>Here is what's happening with your rental business today.</p></div>
      <div className="admin-dashboard-actions">
        <a href="/admin/equipment"><span className="material-symbols-outlined" aria-hidden="true">add</span>Add Equipment</a>
        <a href="/admin/bookings"><span className="material-symbols-outlined" aria-hidden="true">fact_check</span>Review Bookings</a>
      </div>
    </header>

    <section className="admin-metric-grid" aria-label="Business summary">
      {metrics.map((item) => <MetricCard item={item} key={item.label} />)}
    </section>

    <section className="admin-main-grid" aria-label="Rental business overview">
      <article className="admin-panel admin-bookings-panel">
        <div className="admin-panel-heading"><div><h2>Booking Requests</h2><p>Latest five bookings and rental requests</p></div><a className="admin-text-link" href="/admin/bookings">View all</a></div>
        <div className="admin-table-wrap"><table><thead><tr><th>Type / ID</th><th>Customer</th><th>Equipment</th><th>Dates</th><th>Status</th></tr></thead><tbody>
          {recentRequests.map((record) => <tr key={`${record.recordType}-${record.id}`}><td><div className="admin-dashboard-record-id"><a href={record.href}>{record.displayId}</a><span>{record.recordTypeLabel}</span></div>{record.relatedRequestId && <small className="admin-dashboard-record-relation">Linked request <a href={record.relatedRequestHref}>RR-{record.relatedRequestId}</a></small>}</td><td>{record.customer_name}</td><td>{record.equipment_name}</td><td>{record.dates}</td><td><span className={`admin-booking-status status-${record.tone}`}>{record.statusLabel}</span></td></tr>)}
        </tbody></table>{recentRequests.length === 0 && <EmptyState>No booking or rental requests yet.</EmptyState>}</div>
        <div className="admin-mobile-bookings">{recentRequests.map((record) => <article key={`${record.recordType}-${record.id}`}><div><div className="admin-dashboard-record-id"><a href={record.href}>{record.displayId}</a><span>{record.recordTypeLabel}</span></div><span className={`admin-booking-status status-${record.tone}`}>{record.statusLabel}</span></div>{record.relatedRequestId && <p className="admin-dashboard-record-relation">Linked request <a href={record.relatedRequestHref}>RR-{record.relatedRequestId}</a></p>}<strong>{record.customer_name}</strong><h3>{record.equipment_name}</h3><p>{record.dates}</p></article>)}{recentRequests.length === 0 && <EmptyState>No booking or rental requests yet.</EmptyState>}</div>
      </article>

      <article className="admin-panel admin-revenue-panel">
        <div className="admin-panel-heading"><div><h2>Revenue Overview</h2><p>This Month</p></div><a className="admin-text-link" href="/admin/payments">Payments</a></div>
        <div className="admin-revenue-total"><strong>{formatDashboardMoney(revenue.thisMonth)}</strong><span>Collected</span></div>
        <div className="admin-revenue-details">
          <div><span>Recorded payment records</span><strong>{revenue.paidRecords.toLocaleString()}</strong></div>
          <div><span>All-time recorded revenue</span><strong>{formatDashboardMoney(revenue.allTimePaidAmount)}</strong></div>
        </div>
      </article>

      <article className="admin-panel admin-equipment-panel">
        <div className="admin-panel-heading"><div><h2>Equipment &amp; Maintenance</h2><p>Current fleet status and scheduled work</p></div><a className="admin-text-link" href="/admin/maintenance">Maintenance</a></div>
        <ul className="admin-equipment-statuses">{equipment.map((item) => <li key={item.key}><span className="material-symbols-outlined" aria-hidden="true">{item.icon}</span><span>{item.label}</span><strong>{item.count.toLocaleString()}</strong></li>)}</ul>
        <div className="admin-maintenance-alerts"><h3>Upcoming maintenance</h3>
          {dashboard.maintenance_alerts.length ? <ul>{dashboard.maintenance_alerts.map((item, index) => <li key={`${item.equipment_name}-${item.maintenance_date}-${index}`}><div><strong>{item.equipment_name}</strong><p>{item.maintenance_type}: {item.description}</p></div><time>{item.urgency === 'overdue' ? 'Overdue' : 'Due'} · {formatDate(item.maintenance_date)}</time></li>)}</ul> : <EmptyState>No scheduled maintenance due within the next seven days.</EmptyState>}
        </div>
      </article>

      <article className="admin-panel admin-quick-actions">
        <div className="admin-panel-heading"><div><h2>Quick Actions</h2><p>Common tasks</p></div></div>
        <div className="admin-quick-action-links">
          <a href="/admin/equipment"><span className="material-symbols-outlined" aria-hidden="true">add_box</span><strong>Add Equipment</strong></a>
          <a href="/admin/bookings"><span className="material-symbols-outlined" aria-hidden="true">fact_check</span><strong>Review Bookings</strong></a>
          <a href="/admin/reports"><span className="material-symbols-outlined" aria-hidden="true">summarize</span><strong>View Reports</strong></a>
        </div>
      </article>
    </section>
    <p className="admin-dashboard-note">Financial totals use server-side payments marked Paid; demo checkout markers are stored in the checkout browser only, are not available as an Admin-wide count, and are excluded from recorded revenue.</p>
  </section>
}
