import { useEffect, useMemo, useState } from 'react'
import {
  calculateHours,
  formatOperationDate,
  operationStatuses,
} from './adminOperationsData.js'
import {
  listActiveUsageBookings,
  listEquipmentUsageRecords,
  createEquipmentUsageRecord,
} from '../../api/equipmentUsage.js'
import './AdminOperations.css'

const hours = (value) => `${Number(value || 0).toFixed(1)} h`

const today = () => {
  const date = new Date()
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

const statusClass = (value) =>
  `operations-status operations-${String(value || 'Working').toLowerCase()}`

function DailyEntryForm({ onCancel, onSave, bookings, saving }) {
  const firstBooking = bookings[0]

  const [values, setValues] = useState({
    bookingId: firstBooking ? String(firstBooking.id) : '',
    operator: '',
    workingDate: firstBooking?.start_date || today(),
    site: firstBooking?.site || '',
    startTime: '08:00',
    endTime: '17:00',
    idleHours: '0',
    breakdownHours: '0',
    fuelLiters: '0',
    status: 'Working',
    breakdownDescription: '',
    activityNotes: '',
  })

  const [error, setError] = useState('')

  const selectedBooking = bookings.find(
    (booking) => String(booking.id) === values.bookingId,
  )

  const shiftHours = calculateHours(values.startTime, values.endTime)
  const idle = Number(values.idleHours || 0)
  const breakdown = Number(values.breakdownHours || 0)
  const workingHours = Math.max(0, shiftHours - idle - breakdown)

  const update = (key) => (event) => {
    const value = event.target.value

    setValues((current) => {
      if (key === 'bookingId') {
        const booking = bookings.find((item) => String(item.id) === value)
        return {
          ...current,
          bookingId: value,
          workingDate: booking?.start_date || today(),
          site: booking?.site || '',
        }
      }
      return { ...current, [key]: value }
    })
    setError('')
  }

  async function submit(event) {
    event.preventDefault()

    const fuel = Number(values.fuelLiters)
    const idleValue = Number(values.idleHours)
    const breakdownValue = Number(values.breakdownHours)

    if (!selectedBooking) {
      setError('Please select an active booking.')
      return
    }

    if (!values.startTime || !values.endTime || shiftHours <= 0) {
      setError('Please enter a valid start time and end time.')
      return
    }

    if (
      !Number.isFinite(fuel) || !Number.isFinite(idleValue) ||
      !Number.isFinite(breakdownValue) || fuel < 0 ||
      idleValue < 0 || breakdownValue < 0
    ) {
      setError('Fuel and hour values must be zero or greater.')
      return
    }

    if (idleValue + breakdownValue > shiftHours) {
      setError('Idle and breakdown hours cannot exceed shift duration.')
      return
    }

    if (
      values.workingDate < selectedBooking.start_date ||
      values.workingDate > selectedBooking.end_date
    ) {
      setError('Work date must be within the selected booking dates.')
      return
    }

    if (
      values.status === 'Breakdown' &&
      !values.breakdownDescription.trim()
    ) {
      setError('Please enter a breakdown note.')
      return
    }

    try {
      await onSave({
        booking_id: Number(values.bookingId),
        work_date: values.workingDate,
        operator_name: values.operator.trim() || null,
        site: values.site.trim() || null,
        start_time: values.startTime,
        end_time: values.endTime,
        idle_hours: idleValue,
        breakdown_hours: breakdownValue,
        fuel_liters: fuel,
        status: values.status,
        breakdown_note: values.breakdownDescription.trim() || null,
        activity_notes: values.activityNotes.trim() || null,
      })
    } catch (saveError) {
      setError(saveError.message || 'Could not save the usage entry.')
    }
  }

  return (
    <form className="operations-form" onSubmit={submit}>
      <header>
        <div>
          <span className="operations-eyebrow">NEW USAGE RECORD</span>
          <h2>Add equipment usage</h2>
          <p>Enter daily equipment activity for an active demo booking.</p>
        </div>
        <button
          type="button"
          className="operations-close"
          onClick={onCancel}
          aria-label="Close form"
          disabled={saving}
        >
          ×
        </button>
      </header>

      {bookings.length === 0 ? (
        <p className="operations-empty">
          No active bookings are currently available for usage logging.
        </p>
      ) : (
        <>
          <div className="operations-form-grid">
            <label className="operations-wide">
              Active booking
              <select value={values.bookingId} onChange={update('bookingId')} required>
                {bookings.map((booking) => (
                  <option key={booking.id} value={booking.id}>
                    {booking.booking_code} — {booking.customer_name} — {booking.equipment_name}
                  </option>
                ))}
              </select>
            </label>

            {selectedBooking && (
              <p className="operations-notice operations-wide">
                <strong>Equipment:</strong> {selectedBooking.equipment_name}
                {' '}· <strong>Customer:</strong> {selectedBooking.customer_name}
              </p>
            )}

            <label>
              Operator
              <input value={values.operator} onChange={update('operator')} placeholder="Operator name (optional)" />
            </label>

            <label>
              Working date
              <input
                type="date"
                value={values.workingDate}
                min={selectedBooking?.start_date}
                max={selectedBooking?.end_date}
                onChange={update('workingDate')}
                required
              />
            </label>

            <label className="operations-wide">
              Site location
              <input value={values.site} onChange={update('site')} placeholder="Work site" />
            </label>

            <label>
              Start time
              <input type="time" value={values.startTime} onChange={update('startTime')} required />
            </label>

            <label>
              End time
              <input type="time" value={values.endTime} onChange={update('endTime')} required />
            </label>

            <label>
              Idle hours
              <input type="number" min="0" step="0.25" value={values.idleHours} onChange={update('idleHours')} />
            </label>

            <label>
              Breakdown hours
              <input type="number" min="0" step="0.25" value={values.breakdownHours} onChange={update('breakdownHours')} />
            </label>

            <label>
              Fuel used (litres)
              <input type="number" min="0" step="0.1" value={values.fuelLiters} onChange={update('fuelLiters')} />
            </label>

            <label>
              Operation status
              <select value={values.status} onChange={update('status')}>
                {operationStatuses.map((status) => (
                  <option key={status} value={status}>{status}</option>
                ))}
              </select>
            </label>

            <label className="operations-wide">
              Breakdown note
              <textarea value={values.breakdownDescription} onChange={update('breakdownDescription')} rows="2" placeholder="Enter details if equipment broke down" />
            </label>

            <label className="operations-wide">
              Daily activity
              <textarea value={values.activityNotes} onChange={update('activityNotes')} rows="2" placeholder="Describe the work completed" />
            </label>
          </div>

          <p className="operations-notice">
            Calculated working hours: <strong>{hours(workingHours)}</strong>
            {' '}· Shift duration: {hours(shiftHours)}
          </p>
        </>
      )}

      {error && <p className="operations-error" role="alert">{error}</p>}

      <footer>
        <button type="button" className="operations-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="submit" className="operations-primary" disabled={saving || bookings.length === 0}>
          {saving ? 'Saving...' : 'Save usage entry'}
        </button>
      </footer>
    </form>
  )
}

export default function AdminOperations() {
  const [records, setRecords] = useState([])
  const [activeBookings, setActiveBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('All')
  const [period, setPeriod] = useState('Daily')
  const [showForm, setShowForm] = useState(false)
  const [notice, setNotice] = useState('')

  async function loadUsageData() {
    setLoadError('')
    try {
      const [bookingData, recordData] = await Promise.all([
        listActiveUsageBookings(),
        listEquipmentUsageRecords(),
      ])

      setActiveBookings(Array.isArray(bookingData) ? bookingData : [])
      setRecords(
        (Array.isArray(recordData) ? recordData : []).map((record) => ({
          id: record.id,
          bookingId: `BK-${record.booking_id}`,
          equipment: record.equipment_name,
          equipmentId: '',
          workingDate: record.work_date,
          operator: record.operator_name,
          site: record.site,
          startTime: record.start_time,
          endTime: record.end_time,
          workingHours: Number(record.working_hours),
          idleHours: Number(record.idle_hours),
          breakdownHours: Number(record.breakdown_hours),
          fuelLiters: Number(record.fuel_liters),
          status: record.status,
          breakdownDescription: record.breakdown_note,
          activityNotes: record.activity_notes,
        })),
      )
    } catch (error) {
      setLoadError(error.message || 'Could not load equipment usage data.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true

    const timer = setTimeout(() => {
      if (active) void loadUsageData()
    }, 0)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])

  const filtered = useMemo(() => {
    const now = new Date()
    now.setHours(0, 0, 0, 0)

    const query = search.trim().toLowerCase()

    return records.filter((record) => {
      const date = new Date(`${record.workingDate}T00:00:00`)
      const age = Math.floor((now - date) / 86400000)

      const inPeriod =
        period === 'All Dates'
          ? true
          : period === 'Daily'
            ? age === 0
            : period === 'Weekly'
              ? age >= 0 && age < 7
              : age >= 0 && age < 31

      const matchesStatus =
        status === 'All' ||
        String(record.status).toLowerCase() === status.toLowerCase()

      const matchesSearch =
        !query ||
        [
          record.equipment,
          record.equipmentId,
          record.bookingId,
          record.operator,
        ].some((value) =>
          String(value || '').toLowerCase().includes(query),
        )

      return inPeriod && matchesStatus && matchesSearch
    })
  }, [records, search, status, period])

  const totals = useMemo(
    () =>
      filtered.reduce(
        (result, item) => ({
          working:
            result.working +
            Number(
              item.workingHours ??
                Math.max(
                  0,
                  calculateHours(item.startTime, item.endTime) -
                    Number(item.idleHours || 0) -
                    Number(item.breakdownHours || 0),
                ),
            ),
          idle: result.idle + Number(item.idleHours || 0),
          breakdown:
            result.breakdown + Number(item.breakdownHours || 0),
        }),
        { working: 0, idle: 0, breakdown: 0 },
      ),
    [filtered],
  )

  async function addRecord(payload) {
    setSaving(true)
    setNotice('')
    try {
      await createEquipmentUsageRecord(payload)
      await loadUsageData()
      setShowForm(false)
      setNotice('Usage entry saved successfully in the MECHVO database.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="admin-operations-page">
      <div className="admin-operations-heading">
        <div>
          <p className="operations-eyebrow">ADMIN PORTAL / EQUIPMENT</p>
          <h1>Equipment Usage Log</h1>
          <p>
            A simple record of equipment working hours, downtime and fuel usage.
          </p>
        </div>

        <button
          className="operations-primary"
          disabled={loading || activeBookings.length === 0}
          onClick={() => {
            setNotice('')
            setShowForm(true)
          }}
        >
          + Add usage entry
        </button>
      </div>

      <div className="operations-sample-banner">
        <span>DEMO WORKFLOW</span>
        {' '}Usage records are saved in the MECHVO database for active demo bookings.
        Entries are manually recorded; this is not live equipment tracking.
      </div>

      {loading && (
        <p className="operations-notice" role="status">
          Loading equipment usage records...
        </p>
      )}

      {loadError && (
        <p className="operations-error" role="alert">{loadError}</p>
      )}

      {notice && (
        <p className="operations-notice" role="status">
          {notice}
        </p>
      )}

      <section className="operations-summary" aria-label="Usage summaries">
        <article>
          <span>Working hours</span>
          <strong>{hours(totals.working)}</strong>
          <small>For selected period</small>
        </article>
        <article>
          <span>Idle hours</span>
          <strong>{hours(totals.idle)}</strong>
          <small>For selected period</small>
        </article>
        <article>
          <span>Breakdown hours</span>
          <strong>{hours(totals.breakdown)}</strong>
          <small>For selected period</small>
        </article>
        <article>
          <span>Total entries</span>
          <strong>{filtered.length}</strong>
          <small>Matching usage records</small>
        </article>
      </section>

      {showForm && (
        <div
          className="operations-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowForm(false)
            }
          }}
        >
          <div
            className="operations-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Add equipment usage"
          >
            <DailyEntryForm
              bookings={activeBookings}
              saving={saving}
              onCancel={() => setShowForm(false)}
              onSave={addRecord}
            />
          </div>
        </div>
      )}

      <section className="operations-list-panel">
        <header className="operations-list-header">
          <div>
            <span className="operations-eyebrow">EQUIPMENT ACTIVITY</span>
            <h2>Usage history</h2>
          </div>

          <div className="operations-period-tabs" aria-label="Date filter">
            {['Daily', 'Weekly', 'Monthly', 'All Dates'].map((item) => (
              <button
                key={item}
                className={period === item ? 'active' : ''}
                onClick={() => setPeriod(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </header>

        <div className="operations-toolbar">
          <label className="operations-search">
            <span aria-hidden="true">⌕</span>
            <input
              aria-label="Search equipment usage"
              placeholder="Search equipment, ID, booking or operator"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>

          <div
            className="operations-status-tabs"
            aria-label="Filter by equipment status"
          >
            {['All', ...operationStatuses].map((item) => (
              <button
                key={item}
                className={status === item ? 'active' : ''}
                onClick={() => setStatus(item)}
              >
                {item}
              </button>
            ))}
          </div>
        </div>

        <div className="operations-table-wrap">
          <table>
            <thead>
              <tr>
                <th>Equipment / Booking</th>
                <th>Date / Operator</th>
                <th>Hours (work / idle / down)</th>
                <th>Fuel</th>
                <th>Status</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map((record) => {
                const workHours =
                  record.workingHours ??
                  Math.max(
                    0,
                    calculateHours(record.startTime, record.endTime) -
                      Number(record.idleHours || 0) -
                      Number(record.breakdownHours || 0),
                  )

                return (
                  <tr key={record.id}>
                    <td>
                      <strong>{record.equipment}</strong>
                      <small>
                        {record.bookingId}
                      </small>
                    </td>
                    <td>
                      <strong>{formatOperationDate(record.workingDate)}</strong>
                      <small>{record.operator || '—'}</small>
                    </td>
                    <td>
                      <strong>{hours(workHours)}</strong>
                      <small>
                        {hours(record.idleHours)} idle ·{' '}
                        {hours(record.breakdownHours)} down
                      </small>
                    </td>
                    <td>{Number(record.fuelLiters || 0).toLocaleString('en-IN')} L</td>
                    <td>
                      <span className={statusClass(record.status)}>
                        {record.status}
                      </span>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {filtered.length === 0 && (
            <p className="operations-empty">
              No usage entries match the selected filters.
            </p>
          )}
        </div>

        <div className="operations-mobile-cards">
          {filtered.map((record) => {
            const workHours =
              record.workingHours ??
              Math.max(
                0,
                calculateHours(record.startTime, record.endTime) -
                  Number(record.idleHours || 0) -
                  Number(record.breakdownHours || 0),
              )

            return (
              <article key={record.id}>
                <div className="operations-card-top">
                  <div>
                    <strong>{record.equipment}</strong>
                    <small>
                      {record.bookingId}
                    </small>
                  </div>
                  <span className={statusClass(record.status)}>
                    {record.status}
                  </span>
                </div>

                <p>{record.site || 'Site not entered'}</p>

                <div className="operations-card-facts">
                  <span>{formatOperationDate(record.workingDate)}</span>
                  <span>{record.operator || '—'}</span>
                  <span>Work {hours(workHours)}</span>
                  <span>Idle {hours(record.idleHours)}</span>
                  <span>Down {hours(record.breakdownHours)}</span>
                  <span>Fuel {Number(record.fuelLiters || 0)} L</span>
                </div>

                {record.breakdownDescription && (
                  <small className="operations-breakdown-note">
                    Breakdown: {record.breakdownDescription}
                  </small>
                )}

                {record.activityNotes && (
                  <small className="operations-breakdown-note">
                    Activity: {record.activityNotes}
                  </small>
                )}
              </article>
            )
          })}
        </div>
      </section>

      <p className="operations-footnote">
        Date filters show today's records, the last 7 days, the last 31 days, or all past and future records.
        Usage entries are saved in the MECHVO database. Records are manually entered,
        not collected through live equipment tracking.
      </p>
    </main>
  )
}



