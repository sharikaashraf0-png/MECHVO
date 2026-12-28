import AdminPredictiveMaintenance from './AdminPredictiveMaintenance.jsx'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { listEquipment } from '../../api/equipment.js'
import {
  createAdminBreakdownReport,
  createAdminMaintenance,
  getAdminMaintenance,
  listAdminBreakdownReports,
  listAdminMaintenance,
  updateAdminBreakdownReport,
  updateAdminMaintenance,
  updateAdminMaintenanceStatus,
} from '../../api/adminMaintenance.js'
import {
  breakdownTransitions,
  calculateMaintenanceSummary,
  filterMaintenanceRecords,
  formatBreakdownStatus,
  formatMaintenanceDate,
  formatMaintenanceStatus,
  getMaintenanceTransitions,
  localDate,
  maintenanceStatuses,
  maintenanceTypes,
  normalizeStatus,
  toBreakdownView,
  toMaintenancePayload,
  toMaintenanceView,
} from './adminMaintenanceData.js'
import './AdminMaintenance.css'
import './AdminMaintenanceIntegration.css'
import './AdminMaintenanceModern.css'

const statusClass = (status) => `maintenance-status maintenance-${String(status).toLowerCase().replaceAll(' ', '-')}`

function MaintenanceForm({ equipment, record, onClose, onSave }) {
  const [values, setValues] = useState({
    equipmentId: String(record?.equipmentId || equipment[0]?.id || ''),
    type: record?.type || maintenanceTypes[0],
    serviceDate: record?.serviceDate || localDate(),
    nextServiceDate: record?.nextServiceDate || '',
    operatingHours: record?.operatingHours ?? '',
    cost: String(record?.cost ?? ''),
    servicePersonnel: record?.servicePersonnel || '',
    description: record?.description || '',
  })
  const [message, setMessage] = useState('')
  const [saving, setSaving] = useState(false)

  function update(key) {
    return (event) => {
      setValues((current) => ({ ...current, [key]: event.target.value }))
      setMessage('')
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (values.nextServiceDate && values.nextServiceDate < values.serviceDate) {
      setMessage('Next service date must be on or after the service date.')
      return
    }
    setSaving(true)
    setMessage('')
    try {
      await onSave(toMaintenancePayload(values))
    } catch (error) {
      setMessage(error.message || 'The maintenance record could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="maintenance-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="maintenance-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="maintenance-form-title">
        <header>
          <div>
            <span className="maintenance-eyebrow">DATABASE SERVICE RECORD</span>
            <h2 id="maintenance-form-title">{record ? 'Edit maintenance' : 'Schedule maintenance'}</h2>
            <p>Changes are saved to the MECHVO maintenance service.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close form">×</button>
        </header>
        <div className="maintenance-form-grid">
          <label>Equipment *
            <select value={values.equipmentId} onChange={update('equipmentId')} required>
              {equipment.map((item) => <option key={item.id} value={item.id}>{item.name} · #{item.id}</option>)}
            </select>
          </label>
          <label>Service type *
            <select value={values.type} onChange={update('type')} required>
              {maintenanceTypes.map((type) => <option key={type}>{type}</option>)}
            </select>
          </label>
          <label>Service date *
            <input type="date" value={values.serviceDate} onChange={update('serviceDate')} required />
          </label>
          <label>Next service date
            <input type="date" min={values.serviceDate} value={values.nextServiceDate} onChange={update('nextServiceDate')} />
          </label>
          <label>Operating hours
            <input type="number" min="0" step="0.1" value={values.operatingHours} onChange={update('operatingHours')} />
          </label>
          <label>Actual cost (INR) *
            <input type="number" min="0" step="0.01" value={values.cost} onChange={update('cost')} required />
          </label>
          <label className="maintenance-wide">Assigned service personnel
            <input maxLength="150" value={values.servicePersonnel} onChange={update('servicePersonnel')} />
          </label>
          <label className="maintenance-wide">Service description *
            <textarea rows="3" maxLength="5000" value={values.description} onChange={update('description')} required />
          </label>
        </div>
        {message && <p className="maintenance-error" role="alert">{message}</p>}
        <footer>
          <button type="button" className="maintenance-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="maintenance-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save maintenance record'}</button>
        </footer>
      </form>
    </div>
  )
}

function BreakdownReportForm({ equipment, report, pendingStatus, onClose, onSave }) {
  const [values, setValues] = useState({
    equipmentId: String(report?.equipmentId || equipment[0]?.id || ''),
    description: report?.description || '',
    reportedAt: report?.reportedAt || localDate(),
    servicePersonnel: report?.servicePersonnel || '',
  })
  const [message, setMessage] = useState(
    pendingStatus === 'assigned'
      ? 'Add assigned service personnel before moving this report to Assigned.'
      : '',
  )
  const [saving, setSaving] = useState(false)
  const requiresPersonnel = pendingStatus === 'assigned' || (
    report && ['assigned', 'in_progress'].includes(normalizeStatus(report.status))
  )

  function update(key) {
    return (event) => {
      setValues((current) => ({ ...current, [key]: event.target.value }))
      setMessage('')
    }
  }

  async function submit(event) {
    event.preventDefault()
    const personnel = values.servicePersonnel.trim()
    if (pendingStatus === 'assigned' && !personnel) {
      setMessage('Add assigned service personnel before moving this report to Assigned.')
      return
    }
    if (report && ['assigned', 'in_progress'].includes(normalizeStatus(report.status)) && !personnel) {
      setMessage('Assigned service personnel cannot be cleared while a breakdown report is assigned or in progress.')
      return
    }
    setSaving(true)
    setMessage('')
    const details = {
      incident_description: values.description.trim(),
      reported_at: values.reportedAt,
      assigned_service_personnel: personnel || null,
    }
    if (!report) details.equipment_id = Number(values.equipmentId)
    if (pendingStatus) details.status = pendingStatus
    try {
      await onSave(details)
    } catch (error) {
      setMessage(error.message || 'The breakdown report could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="maintenance-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <form className="maintenance-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="breakdown-form-title">
        <header>
          <div>
            <span className="maintenance-eyebrow">EQUIPMENT INCIDENT</span>
            <h2 id="breakdown-form-title">{report ? 'Edit breakdown report' : 'Report equipment breakdown'}</h2>
            <p>Incident details are recorded against the selected equipment.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close form">×</button>
        </header>
        <div className="maintenance-form-grid">
          <label>Equipment *
            <select value={values.equipmentId} onChange={update('equipmentId')} required disabled={Boolean(report)}>
              {equipment.map((item) => <option key={item.id} value={item.id}>{item.name} · #{item.id}</option>)}
            </select>
          </label>
          <label>Incident date *
            <input type="date" value={values.reportedAt} onChange={update('reportedAt')} required />
          </label>
          <label className="maintenance-wide">Incident description *
            <textarea rows="3" maxLength="5000" value={values.description} onChange={update('description')} required />
          </label>
          <label className="maintenance-wide">{requiresPersonnel ? 'Assigned service personnel *' : 'Assigned service personnel'}
            <input maxLength="150" value={values.servicePersonnel} onChange={update('servicePersonnel')} required={Boolean(requiresPersonnel)} />
          </label>
        </div>
        {message && <p className="maintenance-error" role="alert">{message}</p>}
        <footer>
          <button type="button" className="maintenance-secondary" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="maintenance-primary" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save breakdown report'}</button>
        </footer>
      </form>
    </div>
  )
}

function MaintenanceStatusSelect({ record, displayStatus, updatingId, onChange }) {
  const currentStatus = normalizeStatus(record.status)
  const transitions = getMaintenanceTransitions(currentStatus)
  return (
    <select
      aria-label={`Update ${record.equipment} maintenance status`}
      value={currentStatus}
      disabled={transitions.length === 0 || updatingId === record.id}
      onChange={(event) => onChange(record, event.target.value)}
    >
      <option value={currentStatus}>{displayStatus}</option>
      {transitions.map((status) => (
        <option key={status} value={status}>{formatMaintenanceStatus(status, '')}</option>
      ))}
    </select>
  )
}

function MaintenanceDetails({ state, onClose }) {
  return (
    <div className="maintenance-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="maintenance-dialog maintenance-detail" role="dialog" aria-modal="true" aria-labelledby="maintenance-detail-title">
        <header>
          <div>
            <span className="maintenance-eyebrow">MAINTENANCE RECORD</span>
            <h2 id="maintenance-detail-title">{state.record?.equipment || (state.loading ? 'Loading details' : 'Details unavailable')}</h2>
            {state.record && <p>Equipment #{state.record.equipmentId} · Record #{state.record.id}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close details">×</button>
        </header>
        {state.loading ? (
          <p className="maintenance-empty" role="status">Loading maintenance details…</p>
        ) : state.error ? (
          <p className="maintenance-error" role="alert">{state.error}</p>
        ) : state.record && (
          <>
            <dl>
              <div><dt>Service date</dt><dd>{formatMaintenanceDate(state.record.serviceDate)}</dd></div>
              <div><dt>Next service</dt><dd>{formatMaintenanceDate(state.record.nextServiceDate)}</dd></div>
              <div><dt>Type / status</dt><dd>{state.record.type} · {formatMaintenanceStatus(state.record.status, state.record.serviceDate)}</dd></div>
              <div><dt>Operating hours</dt><dd>{state.record.operatingHours === '' || state.record.operatingHours == null ? 'Not recorded' : `${Number(state.record.operatingHours).toLocaleString()} hours`}</dd></div>
              <div><dt>Actual cost (INR)</dt><dd>{money(state.record.cost)}</dd></div>
              <div><dt>Service personnel</dt><dd>{state.record.servicePersonnel || 'Not assigned'}</dd></div>
              <div className="maintenance-detail-wide"><dt>Service description</dt><dd>{state.record.description}</dd></div>
            </dl>
            <footer><button type="button" className="maintenance-primary" onClick={onClose}>Close</button></footer>
          </>
        )}
      </section>
    </div>
  )
}

function BreakdownReportDetails({ report, onClose }) {
  return (
    <div className="maintenance-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="maintenance-dialog maintenance-detail" role="dialog" aria-modal="true" aria-labelledby="breakdown-detail-title">
        <header>
          <div>
            <span className="maintenance-eyebrow">BREAKDOWN REPORT · #{report.id}</span>
            <h2 id="breakdown-detail-title">{report.equipment}</h2>
            <p>Equipment #{report.equipmentId} · {formatMaintenanceDate(report.reportedAt)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close report">×</button>
        </header>
        <dl>
          <div><dt>Status</dt><dd>{formatBreakdownStatus(report.status)}</dd></div>
          <div><dt>Assigned service personnel</dt><dd>{report.servicePersonnel || 'Not assigned'}</dd></div>
          <div className="maintenance-detail-wide"><dt>Incident</dt><dd>{report.description}</dd></div>
        </dl>
        <footer><button type="button" className="maintenance-primary" onClick={onClose}>Close</button></footer>
      </section>
    </div>
  )
}

export default function AdminMaintenance() {
  const [equipment, setEquipment] = useState([])
  const [records, setRecords] = useState([])
  const [assessmentVersion, setAssessmentVersion] = useState(0)
  const [reports, setReports] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('all')
  const [equipmentFilter, setEquipmentFilter] = useState('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [form, setForm] = useState(null)
  const [detail, setDetail] = useState(null)
  const [selectedReport, setSelectedReport] = useState(null)
  const [updatingId, setUpdatingId] = useState(null)
  const [updatingReportId, setUpdatingReportId] = useState(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError('')
    try {
      const [equipmentRecords, maintenanceRecords, breakdownRecords] = await Promise.all([
        listEquipment(),
        listAdminMaintenance(),
        listAdminBreakdownReports(),
      ])
      setEquipment(equipmentRecords.map((item) => ({ id: item.id, name: item.name })))
      setRecords(maintenanceRecords.map(toMaintenanceView))
      setReports(breakdownRecords.map(toBreakdownView))
      setAssessmentVersion((value) => value + 1)
    } catch (error) {
      setEquipment([])
      setRecords([])
      setReports([])
      setLoadError(error.message || 'Maintenance data could not be loaded.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    Promise.resolve().then(loadData)
  }, [loadData])

  const filtered = useMemo(() => filterMaintenanceRecords(records, {
    search,
    status: filter,
    equipmentId: equipmentFilter === 'all' ? '' : equipmentFilter,
    dateFrom,
    dateTo,
  }), [records, search, filter, equipmentFilter, dateFrom, dateTo])
  const summary = useMemo(() => calculateMaintenanceSummary(equipment, records), [equipment, records])


  async function saveMaintenance(details) {
    const saved = form.record
      ? await updateAdminMaintenance(form.record.id, details)
      : await createAdminMaintenance(details)
    setForm(null)
    setNotice(form.record ? 'Maintenance record updated.' : 'Maintenance scheduled.')
    setActionError('')
    await loadData()
    return saved
  }

  async function changeMaintenanceStatus(record, nextStatus) {
    if (!getMaintenanceTransitions(record.status).includes(nextStatus)) return
    setUpdatingId(record.id)
    setActionError('')
    setNotice('')
    try {
      await updateAdminMaintenanceStatus(record.id, nextStatus)
      setNotice(`Maintenance status updated to ${formatMaintenanceStatus(nextStatus, record.serviceDate)}.`)
      await loadData()
    } catch (error) {
      setActionError(error.message || 'Maintenance status could not be updated.')
    } finally {
      setUpdatingId(null)
    }
  }

  async function openMaintenanceDetails(record) {
    setDetail({ loading: true, error: '', record: null })
    try {
      const current = await getAdminMaintenance(record.id)
      setDetail({ loading: false, error: '', record: toMaintenanceView(current) })
    } catch (error) {
      setDetail({ loading: false, error: error.message || 'Maintenance details could not be loaded.', record: null })
    }
  }

  async function saveBreakdown(details) {
    const editingReport = form?.report || selectedReport
    if (editingReport) {
      await updateAdminBreakdownReport(editingReport.id, details)
    } else {
      await createAdminBreakdownReport(details)
    }
    setForm(null)
    setSelectedReport(null)
    setNotice(editingReport ? 'Breakdown report updated.' : 'Breakdown report recorded.')
    setActionError('')
    await loadData()
  }

  async function changeBreakdownStatus(report, nextStatus) {
    setUpdatingReportId(report.id)
    setActionError('')
    setNotice('')
    const changes = { status: nextStatus }
    if (nextStatus === 'assigned' && !report.servicePersonnel) {
      setSelectedReport(report)
      setForm({ type: 'breakdown', report, pendingStatus: 'assigned' })
      setUpdatingReportId(null)
      setActionError('Add assigned service personnel before moving this report to Assigned.')
      return
    }
    try {
      await updateAdminBreakdownReport(report.id, changes)
      setNotice(`Breakdown report status updated to ${formatBreakdownStatus(nextStatus)}.`)
      await loadData()
    } catch (error) {
      setActionError(error.message || 'Breakdown report status could not be updated.')
    } finally {
      setUpdatingReportId(null)
    }
  }

  const canCreate = !loading && !loadError && equipment.length > 0

  return (
    <main className="admin-maintenance-page">
      <div className="maintenance-heading">
        <div>
          <p className="maintenance-eyebrow">FLEET OPERATIONS / ASSET HEALTH</p>
          <h1>Maintenance &amp; Asset Health</h1>
          <p>Monitor fleet health, plan service and manage equipment incidents.</p>
        </div>
        <div className="maintenance-heading-actions">
          <button className="maintenance-secondary" type="button" onClick={() => { setSelectedReport(null); setForm({ type: 'breakdown' }) }} disabled={!canCreate}>⚠ Report breakdown</button>
          <button className="maintenance-primary" type="button" onClick={() => setForm({ type: 'schedule' })} disabled={!canCreate}>＋ Schedule maintenance</button>
        </div>
      </div>

      {loading && <p className="maintenance-notice" role="status">Loading equipment, maintenance records, and breakdown reports…</p>}
      {loadError && (
        <div className="maintenance-error" role="alert">
          <p>Maintenance data could not be loaded: {loadError}</p>
          <button className="maintenance-secondary" type="button" onClick={loadData}>Retry</button>
        </div>
      )}
      {actionError && <p className="maintenance-error" role="alert">{actionError}</p>}
      {notice && <p className="maintenance-notice" role="status">{notice}</p>}
      {!loading && !loadError && equipment.length === 0 && (
        <p className="maintenance-empty" role="status">No equipment records are available. Add equipment before scheduling service or reporting a breakdown.</p>
      )}

      <section className="maintenance-summary" aria-label="Database-backed maintenance statistics">
        <article><span>Total equipment</span><strong>{loading || loadError ? '—' : summary.totalEquipment}</strong><small>Live equipment records</small></article>
        <article><span>Under maintenance</span><strong>{loading || loadError ? '—' : summary.underMaintenance}</strong><small>Equipment with active service</small></article>
        <article><span>Upcoming service</span><strong>{loading || loadError ? '—' : summary.upcoming}</strong><small>Scheduled in the next 7 days</small></article>
        <article><span>Overdue service</span><strong>{loading || loadError ? '—' : summary.overdue}</strong><small>Scheduled service before today</small></article>
      </section>

      <AdminPredictiveMaintenance refreshVersion={assessmentVersion} />

      <section className="maintenance-breakdown-section">
        <header>
          <div><h2>Equipment Breakdown Reports</h2><p>Live incident reports linked to equipment records.</p></div>
          <button className="maintenance-dark-button" type="button" onClick={() => { setSelectedReport(null); setForm({ type: 'breakdown' }) }} disabled={!canCreate}>＋ Log breakdown</button>
        </header>
        {!loading && !loadError && reports.length === 0 && <p className="maintenance-empty">No breakdown reports have been recorded.</p>}
        <div className="maintenance-breakdown-grid">
          {reports.map((report) => {
            const transitions = breakdownTransitions[report.status] || []
            return (
              <article key={report.id}>
                <div><strong>{report.equipment}</strong><span className={statusClass(formatBreakdownStatus(report.status))}>{formatBreakdownStatus(report.status)}</span></div>
                <small>#{report.equipmentId} · {formatMaintenanceDate(report.reportedAt)}</small>
                <p>{report.description}</p>
                <footer>
                  <span>Assigned: {report.servicePersonnel || 'Unassigned'}</span>
                  <button type="button" onClick={() => setDetail({ report })}>View report</button>
                  <button type="button" onClick={() => { setSelectedReport(report); setForm({ type: 'breakdown', report }) }}>Edit</button>
                  {transitions.length > 0 && <select
                    aria-label={`Update breakdown report ${report.id} status`}
                    value={report.status}
                    disabled={updatingReportId === report.id || transitions.length === 0}
                    onChange={(event) => changeBreakdownStatus(report, event.target.value)}
                  >
                    <option value={report.status}>{formatBreakdownStatus(report.status)}</option>
                    {transitions.map((status) => <option key={status} value={status}>{formatBreakdownStatus(status)}</option>)}
                  </select>}
                </footer>
              </article>
            )
          })}
        </div>
      </section>

      <section className="maintenance-records">
        <header>
          <div><span className="maintenance-eyebrow">SERVICE LOGS</span><h2>Maintenance records</h2></div>
          <label className="maintenance-search">⌕<input aria-label="Search equipment or service details" placeholder="Search equipment or service" value={search} onChange={(event) => setSearch(event.target.value)} /></label>
        </header>
        <div className="maintenance-tabs">
          <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>All ({records.length})</button>
          {maintenanceStatuses.map((status) => (
            <button type="button" key={status} className={filter === status ? 'active' : ''} onClick={() => setFilter(status)}>
              {formatMaintenanceStatus(status, '')} ({records.filter((item) => formatMaintenanceStatus(item.status, item.serviceDate) === formatMaintenanceStatus(status, '')).length})
            </button>
          ))}
        </div>
        <div className="maintenance-date-filters">
          <label>Equipment
            <select value={equipmentFilter} onChange={(event) => setEquipmentFilter(event.target.value)}>
              <option value="all">All equipment</option>
              {equipment.map((item) => <option key={item.id} value={item.id}>{item.name} · #{item.id}</option>)}
            </select>
          </label>
          <label>Service date from<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
          <label>Service date to<input type="date" value={dateTo} min={dateFrom || undefined} onChange={(event) => setDateTo(event.target.value)} /></label>
          {(dateFrom || dateTo) && <button type="button" className="maintenance-secondary" onClick={() => { setDateFrom(''); setDateTo('') }}>Clear dates</button>}
        </div>
        {loading ? (
          <p className="maintenance-empty" role="status">Loading maintenance records…</p>
        ) : !loadError && filtered.length === 0 ? (
          <p className="maintenance-empty">{records.length === 0 ? 'No maintenance records have been recorded.' : 'No records match this search, date range, or status filter.'}</p>
        ) : !loadError && (
          <>
            <div className="maintenance-table-wrap">
              <table>
                <thead><tr><th>Equipment name &amp; ID</th><th>Service date</th><th>Service details</th><th>Actual cost (INR)</th><th>Status</th><th>Actions</th></tr></thead>
                <tbody>
                  {filtered.map((record) => {
                    const displayStatus = formatMaintenanceStatus(record.status, record.serviceDate)
                    return (
                      <tr key={record.id}>
                        <td><strong>{record.equipment}</strong><small>#{record.equipmentId}</small></td>
                        <td>{formatMaintenanceDate(record.serviceDate)}<small>Next: {formatMaintenanceDate(record.nextServiceDate)}</small></td>
                        <td>{record.description}<small>{record.type} · {record.operatingHours === '' || record.operatingHours == null ? 'Hours not recorded' : `${Number(record.operatingHours).toLocaleString()} operating hours`}</small></td>
                        <td>{money(record.cost)}</td>
                        <td><span className={statusClass(displayStatus)}>{displayStatus}</span></td>
                        <td><div className="maintenance-row-actions">
                          <button type="button" onClick={() => openMaintenanceDetails(record)}>View</button>
                          <button type="button" onClick={() => setForm({ type: 'edit', record })}>Edit</button>
                          {getMaintenanceTransitions(record.status).length > 0 && (<MaintenanceStatusSelect
                            record={record}
                            displayStatus={displayStatus}
                            updatingId={updatingId}
                            onChange={changeMaintenanceStatus}
                          />)}
                        </div></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="maintenance-mobile-list">
              {filtered.map((record) => {
                const displayStatus = formatMaintenanceStatus(record.status, record.serviceDate)
                return (
                  <article key={record.id}>
                    <header><div><strong>{record.equipment}</strong><small>#{record.equipmentId} · {record.type}</small></div><span className={statusClass(displayStatus)}>{displayStatus}</span></header>
                    <p>{record.description}</p>
                    <dl>
                      <div><dt>Service</dt><dd>{formatMaintenanceDate(record.serviceDate)}</dd></div>
                      <div><dt>Next service</dt><dd>{formatMaintenanceDate(record.nextServiceDate)}</dd></div>
                      <div><dt>Operating hours</dt><dd>{record.operatingHours === '' || record.operatingHours == null ? 'Not recorded' : Number(record.operatingHours).toLocaleString()}</dd></div>
                      <div><dt>Actual cost (INR)</dt><dd>{money(record.cost)}</dd></div>
                    </dl>
                    <footer>
                      <button type="button" onClick={() => openMaintenanceDetails(record)}>View</button>
                      <button type="button" onClick={() => setForm({ type: 'edit', record })}>Edit</button>
                      {getMaintenanceTransitions(record.status).length > 0 && (<MaintenanceStatusSelect
                        record={record}
                        displayStatus={displayStatus}
                        updatingId={updatingId}
                        onChange={changeMaintenanceStatus}
                      />)}
                    </footer>
                  </article>
                )
              })}
            </div>
          </>
        )}
      </section>

      {form?.type === 'breakdown' && (
        <BreakdownReportForm
          equipment={equipment}
          report={form.report}
          pendingStatus={form.pendingStatus}
          onClose={() => { setForm(null); setSelectedReport(null) }}
          onSave={saveBreakdown}
        />
      )}
      {(form?.type === 'schedule' || form?.type === 'edit') && (
        <MaintenanceForm
          equipment={equipment}
          record={form.record}
          onClose={() => setForm(null)}
          onSave={saveMaintenance}
        />
      )}
      {detail?.report && <BreakdownReportDetails report={detail.report} onClose={() => setDetail(null)} />}
      {detail && !detail.report && <MaintenanceDetails state={detail} onClose={() => setDetail(null)} />}
    </main>
  )
}


function money(amount) {
  if (amount == null || amount === '') return 'Not recorded'
  const value = Number(amount)
  if (!Number.isFinite(value)) return 'Invalid amount'
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
  }).format(value)
}
