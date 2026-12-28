import { useEffect, useMemo, useRef, useState } from 'react'
import {
  getAdminSupportRequest,
  listAdminSupportRequests,
  updateAdminSupportRequest,
} from '../../api/supportRequests.js'
import { filterAdminSupportRequests, getSupportRequestCounts, supportStatuses } from './adminSupportUtils.js'
import './AdminSupport.css'

const dateLabel = (value) => value
  ? new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }).format(new Date(value))
  : '—'
const statusClass = (value) => `admin-support-status support-status-${value.toLowerCase().replaceAll(' ', '-')}`

function RequestDetails({ request, loading, error, onRetry, onClose, onSave }) {
  const [nextStatus, setNextStatus] = useState(request?.status || 'Open')
  const [adminResponse, setAdminResponse] = useState(request?.admin_response || '')
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)
  const [saveError, setSaveError] = useState('')
  const [saveNotice, setSaveNotice] = useState('')

  async function submit(event) {
    event.preventDefault()
    if (!request || savingRef.current) return
    const updates = {}
    if (nextStatus !== request.status) updates.status = nextStatus
    if (adminResponse.trim() !== (request.admin_response || '')) {
      updates.admin_response = adminResponse.trim() || null
    }
    if (!Object.keys(updates).length) {
      setSaveNotice('There are no changes to save.')
      return
    }

    savingRef.current = true
    setSaving(true)
    setSaveError('')
    setSaveNotice('')
    try {
      const updated = await updateAdminSupportRequest(request.id, updates)
      onSave(updated)
      setSaveNotice('Support request updated successfully.')
    } catch (error) {
      setSaveError(error.message || 'The support request could not be updated.')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  return (
    <div className="admin-support-overlay" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !saving) onClose()
    }}>
      <section className="admin-support-dialog" role="dialog" aria-modal="true" aria-labelledby="admin-support-detail-title">
        <header className="admin-support-dialog-heading">
          <div><span className="admin-support-eyebrow">CUSTOMER SUPPORT REQUEST</span><h2 id="admin-support-detail-title">{request?.request_number || 'Request details'}</h2></div>
          <button type="button" onClick={onClose} disabled={saving} aria-label="Close request details">×</button>
        </header>
        {loading && <p className="admin-support-state" role="status">Loading request details…</p>}
        {!loading && error && <div className="admin-support-error" role="alert"><p>{error}</p><button type="button" onClick={onRetry}>Retry</button></div>}
        {!loading && request && <>
          <div className="admin-support-detail-grid">
            <div><span>Customer</span><strong>{request.customer_name}</strong><small>{request.customer_email}</small></div>
            <div><span>Submitted</span><strong>{dateLabel(request.created_at)}</strong></div>
            <div><span>Category</span><strong>{request.category}</strong></div>
            <div><span>Current status</span><strong><span className={statusClass(request.status)}>{request.status}</span></strong></div>
            <div className="admin-support-detail-wide"><span>Subject</span><strong>{request.subject}</strong></div>
            <div className="admin-support-detail-wide"><span>Customer message</span><p className="admin-support-message">{request.message}</p></div>
            <div><span>Last updated</span><strong>{dateLabel(request.updated_at)}</strong></div>
          </div>
          <form className="admin-support-edit-form" onSubmit={submit}>
            <h3>Respond to customer</h3>
            <label>Status<select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} disabled={saving}>{supportStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
            <label>Customer-visible response<textarea value={adminResponse} onChange={(event) => setAdminResponse(event.target.value)} rows={5} maxLength={4000} placeholder="Write a clear response or explain the next steps..." disabled={saving} /><small>{adminResponse.length}/4000 characters</small></label>
            {saveError && <p className="admin-support-error-text" role="alert">{saveError}</p>}
            {saveNotice && <p className="admin-support-success" role="status">{saveNotice}</p>}
            <footer><button type="button" className="admin-support-secondary" onClick={onClose} disabled={saving}>Close</button><button type="submit" className="admin-support-primary" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button></footer>
          </form>
        </>}
      </section>
    </div>
  )
}

export default function AdminSupport() {
  const [requests, setRequests] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [statusFilter, setStatusFilter] = useState('All')
  const [search, setSearch] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [selectedRequest, setSelectedRequest] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    let active = true
    listAdminSupportRequests()
       .then((items) => {
        if (!Array.isArray(items)) {
          throw new Error('Invalid support request response.')
        }
        if (active) setRequests(items)
      })
      .catch((loadError) => { if (active) setError(loadError.message || 'Support requests could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [loadAttempt])

  const counts = useMemo(() => getSupportRequestCounts(requests), [requests])
  const filteredRequests = useMemo(
    () => filterAdminSupportRequests(requests, statusFilter, search),
    [requests, statusFilter, search],
  )

  function retryLoad() {
    setError('')
    setLoading(true)
    setLoadAttempt((attempt) => attempt + 1)
  }

  async function openRequest(requestId) {
    setSelectedId(requestId)
    setSelectedRequest(null)
    setDetailLoading(true)
    setDetailError('')
    try {
      const request = await getAdminSupportRequest(requestId)
      setSelectedRequest(request)
    } catch (requestError) {
      setDetailError(requestError.message || 'Request details could not be loaded.')
    } finally {
      setDetailLoading(false)
    }
  }

  function closeDetails() {
    if (detailLoading) return
    setSelectedId(null)
    setSelectedRequest(null)
    setDetailError('')
  }

  function saveUpdatedRequest(updated) {
    setRequests((current) => current.map((request) => request.id === updated.id ? updated : request))
    setSelectedRequest(updated)
    setNotice(`${updated.request_number} was updated. The customer will see the response and status on their next visit or refresh.`)
  }

  const selectedIsOpen = selectedId !== null

  return (
    <main className="admin-support-page">
      <header className="admin-support-heading">
        <div className="support-heading-main">
          <span className="support-heading-icon material-symbols-outlined" aria-hidden="true">support_agent</span>
          <div>
            <p className="admin-support-eyebrow">MECHVO CUSTOMER CARE</p>
            <h1>Help &amp; Support</h1>
            <p>Manage customer enquiries and resolve support issues.</p>
          </div>
        </div>
        <button type="button" className="support-refresh" onClick={retryLoad} disabled={loading}>
          <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
          {loading ? 'Loading...' : 'Refresh'}
        </button>
      </header>
      {notice && <p className="admin-support-notice" role="status">{notice}<button type="button" onClick={() => setNotice('')} aria-label="Dismiss update message">×</button></p>}

      <section className="admin-support-summary" aria-label="Support request totals">
        {[
          ['Total requests', counts.total, 'All', 'inbox', 'total'],
          ['Open', counts.Open, 'Open', 'mail', 'open'],
          ['In Progress', counts['In Progress'], 'In Progress', 'schedule', 'progress'],
          ['Resolved', counts.Resolved, 'Resolved', 'task_alt', 'resolved'],
          ['Closed', counts.Closed, 'Closed', 'archive', 'closed'],
        ].map(([label, count, filter, icon, tone]) => (
          <button
            type="button"
            key={label}
            className={`support-stat support-stat-${tone}${statusFilter === filter ? ' is-selected' : ''}`}
            aria-pressed={statusFilter === filter}
            disabled={loading || Boolean(error)}
            onClick={() => setStatusFilter(filter)}
          >
            <span className="support-stat-top">
              <span>{label}</span>
              <span className="support-stat-icon material-symbols-outlined" aria-hidden="true">{icon}</span>
            </span>
            <strong>{loading || error ? '\u2014' : count}</strong>
          </button>
        ))}
      </section>

      <section className="admin-support-list-panel" aria-labelledby="admin-support-list-title">
        <header>
          <div>
            <h2 id="admin-support-list-title">Support inbox</h2>
            <p className="support-inbox-description">Review requests and keep customers updated.</p>
          </div>
          <span className="admin-support-record-count" aria-live="polite">
            {loading || error ? 'Requests' : `${filteredRequests.length} of ${requests.length} requests`}
          </span>
        </header>
        <div className="admin-support-filters">
          <div className="admin-support-search">
            <span className="material-symbols-outlined" aria-hidden="true">search</span>
            <input
              aria-label="Search support requests"
              placeholder="Search customer, reference or subject..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && <button type="button" className="support-clear-search" onClick={() => setSearch('')} aria-label="Clear search">
              <span className="material-symbols-outlined" aria-hidden="true">close</span>
            </button>}
          </div>
          <label>Status<select aria-label="Filter support requests by status" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}><option value="All">All statuses</option>{supportStatuses.map((status) => <option key={status}>{status}</option>)}</select></label>
        </div>
        {loading && <p className="admin-support-state" role="status">Loading support requests…</p>}
        {!loading && error && <div className="admin-support-error" role="alert"><p>{error}</p><button type="button" onClick={retryLoad}>Retry</button></div>}
        {!loading && !error && <>
          <div className="admin-support-table-wrap"><table><thead><tr><th>Request</th><th>Customer</th><th>Subject / Category</th><th>Submitted</th><th>Status</th><th>Details</th></tr></thead><tbody>
            {filteredRequests.map((request) => <tr key={request.id}><td><strong>{request.request_number}</strong></td><td><strong>{request.customer_name}</strong><small>{request.customer_email}</small></td><td><strong>{request.subject}</strong><small>{request.category}</small></td><td>{dateLabel(request.created_at)}</td><td><span className={statusClass(request.status)}>{request.status}</span></td><td><button className="admin-support-view" type="button" onClick={() => openRequest(request.id)}>View request <span className="material-symbols-outlined" aria-hidden="true">chevron_right</span></button></td></tr>)}
          </tbody></table></div>
          <div className="admin-support-mobile-list">{filteredRequests.map((request) => <article key={request.id}><header><div><strong>{request.request_number}</strong><small>{dateLabel(request.created_at)}</small></div><span className={statusClass(request.status)}>{request.status}</span></header><p><strong>{request.subject}</strong><br />{request.category}</p><div className="admin-support-mobile-customer">{request.customer_name}<small>{request.customer_email}</small></div><button className="admin-support-view" type="button" onClick={() => openRequest(request.id)}>View request</button></article>)}</div>
          {!filteredRequests.length && (
            <div className="admin-support-empty">
              <span className="material-symbols-outlined" aria-hidden="true">inbox</span>
              <h3>{requests.length ? 'No matching requests' : 'Your inbox is empty'}</h3>
              <p>{requests.length ? 'Try another search or status.' : 'Customer support requests will appear here.'}</p>
              {requests.length > 0 && <button type="button" className="admin-support-secondary" onClick={() => {
                setSearch('')
                setStatusFilter('All')
              }}>Clear filters</button>}
            </div>
          )}
        </>}
      </section>

      {selectedIsOpen && <RequestDetails key={selectedRequest?.id ?? selectedId} request={selectedRequest} loading={detailLoading} error={detailError} onRetry={() => openRequest(selectedId)} onClose={closeDetails} onSave={saveUpdatedRequest} />}
    </main>
  )
}
