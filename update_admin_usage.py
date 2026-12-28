from pathlib import Path
import re

path = Path("frontend/src/features/admin/AdminOperations.jsx")
source = path.read_text(encoding="utf-8")
original = source

def replace_once(old, new, label):
    global source
    count = source.count(old)
    if count != 1:
        raise RuntimeError(
            f"Stopped: expected 1 match for {label}, found {count}. Original file unchanged."
        )
    source = source.replace(old, new, 1)

# 1. Imports
replace_once(
    "import { useMemo, useState } from 'react'",
    "import { useEffect, useMemo, useState } from 'react'",
    "React imports",
)

replace_once(
"""import {
  calculateHours,
  formatOperationDate,
  operationStatuses,
  readOperations,
  saveOperations,
} from './adminOperationsData.js'
import './AdminOperations.css'""",
"""import {
  calculateHours,
  formatOperationDate,
  operationStatuses,
} from './adminOperationsData.js'
import {
  listActiveUsageBookings,
  listEquipmentUsageRecords,
  createEquipmentUsageRecord,
} from '../../api/equipmentUsage.js'
import './AdminOperations.css'""",
    "API imports",
)

# 2. Replace the old form
form_start = source.index("function DailyEntryForm(")
form_end = source.index("export default function AdminOperations()")

new_form = r'''function DailyEntryForm({ onCancel, onSave, bookings, saving }) {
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

'''

source = source[:form_start] + new_form + source[form_end:]

# 3. Replace main component state
replace_once(
"""export default function AdminOperations() {
  const [records, setRecords] = useState(readOperations)
  const [search, setSearch] = useState('')""",
"""export default function AdminOperations() {
  const [records, setRecords] = useState([])
  const [activeBookings, setActiveBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [search, setSearch] = useState('')""",
    "main state",
)

# 4. Add API loading
replace_once(
"""  const [notice, setNotice] = useState('')

  const filtered = useMemo(() => {""",
"""  const [notice, setNotice] = useState('')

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
    loadUsageData()
  }, [])

  const filtered = useMemo(() => {""",
    "API loading",
)

# 5. Replace localStorage save
replace_once(
"""  function addRecord(record) {
    const next = [record, ...records]
    setRecords(next)

    const saved = saveOperations(next)

    setShowForm(false)
    setNotice(
      saved
        ? 'Usage entry saved in this browser.'
        : 'Entry added for this session; browser storage was unavailable.',
    )
  }""",
"""  async function addRecord(payload) {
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
  }""",
    "database save",
)

# 6. Add button state
replace_once(
"""        <button
          className="operations-primary"
          onClick={() => {
            setNotice('')
            setShowForm(true)
          }}
        >
          + Add usage entry
        </button>""",
"""        <button
          className="operations-primary"
          disabled={loading || activeBookings.length === 0}
          onClick={() => {
            setNotice('')
            setShowForm(true)
          }}
        >
          + Add usage entry
        </button>""",
    "add button",
)

# 7. Replace demo banner and add loading/error messages
replace_once(
"""      <div className="operations-sample-banner">
        <span>DEMO DATA</span>
        {' '}These are sample records stored in this browser only.
        This page does not track equipment live or collect actual customer approvals.
      </div>""",
"""      <div className="operations-sample-banner">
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
      )}""",
    "demo banner",
)

# 8. Pass API data to form
replace_once(
"""            <DailyEntryForm
              onCancel={() => setShowForm(false)}
              onSave={addRecord}
            />""",
"""            <DailyEntryForm
              bookings={activeBookings}
              saving={saving}
              onCancel={() => setShowForm(false)}
              onSave={addRecord}
            />""",
    "form props",
)

# 9. Replace both booking references, allowing whitespace differences
source, reference_count = re.subn(
    r"\{record\.equipmentId\}\s*·\s*\{record\.bookingId\}",
    "{record.bookingId}",
    source,
)
if reference_count != 2:
    raise RuntimeError(
        f"Stopped: expected 2 booking references, found {reference_count}. Original file unchanged."
    )

# 10. Update footnote
replace_once(
"""      <p className="operations-footnote">
        Date filters show records from today, the last 7 days or the last 31 days.
        Entries are saved in this browser only when local storage is available.
      </p>""",
"""      <p className="operations-footnote">
        Date filters show records from today, the last 7 days or the last 31 days.
        Usage entries are saved in the MECHVO database. Records are manually entered,
        not collected through live equipment tracking.
      </p>""",
    "database footnote",
)

# Save only after every validation succeeds
if source == original:
    raise RuntimeError("No changes were prepared. Original file unchanged.")

path.write_text(source, encoding="utf-8")
print("SUCCESS: AdminOperations.jsx updated.")
print(f"Booking references corrected: {reference_count}")
print("The existing localStorage sample data is no longer used by this page.")
