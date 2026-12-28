import { useMemo, useState } from 'react'
import { approvalStatuses, calculateHours, formatOperationDate, operationStatuses, readOperations, saveOperations } from './adminOperationsData.js'
import './AdminOperations.css'

const hours = (value) => `${Number(value || 0).toFixed(1)} h`
const today = () => new Date().toISOString().slice(0, 10)
const statusClass = (value) => `operations-status operations-${value.toLowerCase()}`
let operationsSequence = 0
function createOperationId() { return `OPS-${Date.now()}-${++operationsSequence}` }

function DailyEntryForm({ onCancel, onSave }) {
  const [values, setValues] = useState({ bookingId: 'BK-8829', equipment: 'CAT D6T Dozer (3D GPS)', equipmentId: 'DZ-308', customer: 'Sonia Kowalski', operator: '', operatorPhone: '', workingDate: today(), site: '', startTime: '08:00', endTime: '17:00', overtimeHours: '0', fuelLiters: '0', idleHours: '0', breakdownHours: '0', breakdownDescription: '', remarks: '', activityNotes: '', status: 'Working', approval: 'Pending' })
  const [error, setError] = useState('')
  const workingHours = calculateHours(values.startTime, values.endTime)
  const update = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }))

  function submit(event) {
    event.preventDefault()
    if (Number(values.overtimeHours) < 0 || Number(values.fuelLiters) < 0 || Number(values.idleHours) < 0 || Number(values.breakdownHours) < 0) { setError('Hours and fuel values must be zero or greater.'); return }
    onSave({ ...values, overtimeHours: Number(values.overtimeHours), fuelLiters: Number(values.fuelLiters), idleHours: Number(values.idleHours), breakdownHours: Number(values.breakdownHours), workingHours, id: createOperationId() })
  }

  return <form className="operations-form" onSubmit={submit}>
    <header><div><span className="operations-eyebrow">SAMPLE TIMESHEET ENTRY</span><h2>Daily equipment operations</h2><p>This entry stays in this browser demo.</p></div><button type="button" className="operations-close" onClick={onCancel} aria-label="Close form">×</button></header>
    <div className="operations-form-grid">
      <label>Booking ID<input value={values.bookingId} onChange={update('bookingId')} required /></label><label>Equipment name<input value={values.equipment} onChange={update('equipment')} required /></label><label>Equipment ID<input value={values.equipmentId} onChange={update('equipmentId')} required /></label><label>Customer<input value={values.customer} onChange={update('customer')} required /></label>
      <label>Working date<input type="date" value={values.workingDate} onChange={update('workingDate')} required /></label><label>Site location<input value={values.site} onChange={update('site')} required /></label><label>Operator name<input value={values.operator} onChange={update('operator')} required /></label><label>Operator contact<input value={values.operatorPhone} onChange={update('operatorPhone')} /></label>
      <label>Start time<input type="time" value={values.startTime} onChange={update('startTime')} required /></label><label>End time<input type="time" value={values.endTime} onChange={update('endTime')} required /><small>Working hours calculated: <b>{hours(workingHours)}</b></small></label><label>Overtime hours<input type="number" min="0" step="0.25" value={values.overtimeHours} onChange={update('overtimeHours')} /></label><label>Fuel used (litres)<input type="number" min="0" step="0.1" value={values.fuelLiters} onChange={update('fuelLiters')} /></label>
      <label>Idle hours<input type="number" min="0" step="0.25" value={values.idleHours} onChange={update('idleHours')} /></label><label>Breakdown downtime (hours)<input type="number" min="0" step="0.25" value={values.breakdownHours} onChange={update('breakdownHours')} /></label><label>Operation status<select value={values.status} onChange={update('status')}>{operationStatuses.map((status) => <option key={status}>{status}</option>)}</select></label><label>Customer timesheet approval<select value={values.approval} onChange={update('approval')}>{approvalStatuses.map((status) => <option key={status}>{status}</option>)}</select><small>Sample approval state only</small></label>
      <label className="operations-wide">Breakdown description<textarea value={values.breakdownDescription} onChange={update('breakdownDescription')} rows="2" /></label><label className="operations-wide">Daily activity notes<textarea value={values.activityNotes} onChange={update('activityNotes')} rows="2" required /></label><label className="operations-wide">Remarks<textarea value={values.remarks} onChange={update('remarks')} rows="2" /></label>
    </div>
    {error && <p className="operations-error" role="alert">{error}</p>}<footer><button type="button" className="operations-secondary" onClick={onCancel}>Cancel</button><button type="submit" className="operations-primary">Save sample timesheet</button></footer>
  </form>
}

export default function AdminOperations() {
  const [records, setRecords] = useState(readOperations)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('All')
  const [period, setPeriod] = useState('Daily')
  const [showForm, setShowForm] = useState(false)
  const [notice, setNotice] = useState('')
  const filtered = useMemo(() => {
    const now = new Date(); now.setHours(0, 0, 0, 0)
    const query = search.trim().toLowerCase()
    return records.filter((record) => {
      const date = new Date(`${record.workingDate}T00:00:00`)
      const age = Math.floor((now - date) / 86400000)
      const inPeriod = period === 'Daily' ? age === 0 : period === 'Weekly' ? age >= 0 && age < 7 : age >= 0 && age < 31
      const matchesStatus = status === 'All' || record.status.toLowerCase() === status.toLowerCase()
      const matchesSearch = !query || [record.equipment, record.equipmentId, record.bookingId, record.operator, record.customer].some((value) => String(value || '').toLowerCase().includes(query))
      return inPeriod && matchesStatus && matchesSearch
    })
  }, [records, search, status, period])
  const totals = records.reduce((result, item) => ({ working: result.working + Number(item.workingHours || calculateHours(item.startTime, item.endTime)), idle: result.idle + Number(item.idleHours || 0), breakdown: result.breakdown + Number(item.breakdownHours || 0) }), { working: 0, idle: 0, breakdown: 0 })

  function addRecord(record) {
    const next = [record, ...records]
    setRecords(next); const saved = saveOperations(next)
    setShowForm(false); setNotice(saved ? 'Sample timesheet added and saved in this browser.' : 'Sample timesheet added for this session; browser storage was unavailable.')
  }

  return <main className="admin-operations-page">
    <div className="admin-operations-heading"><div><p className="operations-eyebrow">ADMIN PORTAL / OPERATIONS</p><h1>Rental Operations &amp; Timesheets</h1><p>Record daily work, downtime, fuel use and sample customer timesheet status.</p></div><button className="operations-primary" onClick={() => { setNotice(''); setShowForm((current) => !current) }}>＋ Add daily entry</button></div>
    <div className="operations-sample-banner"><span>DEMO DATA</span> Operation and approval records are examples. This page does not track equipment live or request actual customer approval.</div>
    {notice && <p className="operations-notice" role="status">{notice}</p>}
    <section className="operations-summary" aria-label="Timesheet summaries"><article><span>Total working hours</span><strong>{hours(totals.working)}</strong><small>Across sample entries</small></article><article><span>Total idle hours</span><strong>{hours(totals.idle)}</strong><small>Across sample entries</small></article><article><span>Breakdown downtime</span><strong>{hours(totals.breakdown)}</strong><small>Across sample entries</small></article><article><span>Active rental machines</span><strong>{records.filter((item) => item.status !== 'Completed').length}</strong><small>Sample operation records</small></article></section>
    {showForm && <DailyEntryForm onCancel={() => setShowForm(false)} onSave={addRecord} />}
    <section className="operations-list-panel"><header className="operations-list-header"><div><span className="operations-eyebrow">OPERATIONS LOG</span><h2>Equipment &amp; timesheet history</h2></div><div className="operations-period-tabs" aria-label="Timesheet period">{['Daily', 'Weekly', 'Monthly'].map((item) => <button key={item} className={period === item ? 'active' : ''} onClick={() => setPeriod(item)}>{item}</button>)}</div></header>
      <div className="operations-toolbar"><label className="operations-search"><span aria-hidden="true">⌕</span><input aria-label="Search operations" placeholder="Search equipment, booking, operator or customer" value={search} onChange={(event) => setSearch(event.target.value)} /></label><div className="operations-status-tabs" aria-label="Filter by operation status">{['All', ...operationStatuses].map((item) => <button key={item} className={status === item ? 'active' : ''} onClick={() => setStatus(item)}>{item}</button>)}</div></div>
      <div className="operations-table-wrap"><table><thead><tr><th>Equipment / Booking</th><th>Customer / Site</th><th>Date &amp; operator</th><th>Hours (work / idle / down)</th><th>Fuel</th><th>Operation</th><th>Timesheet approval</th></tr></thead><tbody>{filtered.map((record) => <tr key={record.id}><td><strong>{record.equipment}</strong><small>{record.equipmentId} · {record.bookingId}</small></td><td><strong>{record.customer}</strong><small>{record.site || 'Site not entered'}</small></td><td><strong>{formatOperationDate(record.workingDate)}</strong><small>{record.operator || 'Operator not entered'}</small></td><td><strong>{hours(record.workingHours ?? calculateHours(record.startTime, record.endTime))}</strong><small>{hours(record.idleHours)} idle · {hours(record.breakdownHours)} down</small></td><td>{Number(record.fuelLiters || 0).toLocaleString()} L</td><td><span className={statusClass(record.status)}>{record.status}</span></td><td><span className={`operations-approval operations-approval-${record.approval.toLowerCase()}`}>{record.approval}</span></td></tr>)}</tbody></table>{filtered.length === 0 && <p className="operations-empty">No sample timesheet entries match these filters.</p>}</div>
      <div className="operations-mobile-cards">{filtered.map((record) => <article key={record.id}><div className="operations-card-top"><div><strong>{record.equipment}</strong><small>{record.equipmentId} · {record.bookingId}</small></div><span className={statusClass(record.status)}>{record.status}</span></div><p>{record.customer} · {record.site || 'Site not entered'}</p><div className="operations-card-facts"><span>{formatOperationDate(record.workingDate)}</span><span>{record.operator || 'Operator not entered'}</span><span>Work {hours(record.workingHours ?? calculateHours(record.startTime, record.endTime))}</span><span>Idle {hours(record.idleHours)} · Down {hours(record.breakdownHours)}</span><span>Fuel {Number(record.fuelLiters || 0)} L</span><span>Approval: {record.approval}</span></div>{record.breakdownDescription && <small className="operations-breakdown-note">Breakdown: {record.breakdownDescription}</small>}</article>)}</div>
    </section>
    <p className="operations-footnote">Daily, weekly and monthly views filter sample timesheets by their working date. Records are stored in this browser only when localStorage is available.</p>
  </main>
}
