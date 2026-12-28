import { useEffect, useMemo, useRef, useState } from 'react'
import { listBookings } from '../../api/bookings.js'
import {
  cancelMobilization,
  collectMobilization,
  completeMobilizationReturn,
  createMobilizationFromBooking,
  createMobilizationInspection,
  dispatchMobilization,
  getAdminMobilization,
  listAdminMobilizations,
  listMobilizationInspections,
  scheduleMobilizationReturn,
  updateMobilizationPlan,
  verifyMobilizationDelivery,
} from '../../api/adminMobilizations.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import {
  createInspectionIdempotencyKey,
  formatMobilizationDate,
  fromDateTimeLocal,
  getRequestedMobilizationBookingId,
  inspectionChecklistLabels,
  isEligibleMobilizationBooking,
  mobilizationStatuses,
  mobilizationStatusClass,
  mobilizationStatusLabel,
  runInspectionSaveOnce,
  toDateTimeLocal,
} from './adminMobilizationData.js'
import { getAdminBookingPermissions } from './adminBookingPermissions.js'
import './AdminMobilization.css'

const money = (value) => `$${Number(value || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const bookingReference = (id) => `BK-${id}`
const emptyRecords = []

function customerLabel(customer) {
  return [customer?.company_name, customer?.full_name].filter(Boolean).join(' · ') || 'Customer not recorded'
}

function latestInspection(inspections, type) {
  return inspections
    .filter((inspection) => inspection.inspection_type === type)
    .sort((left, right) => (
      new Date(right.inspected_at).getTime() - new Date(left.inspected_at).getTime()
      || right.id - left.id
    ))[0]
}

function dispatchInspectionReady(inspection) {
  return Boolean(
    inspection
    && inspection.result === 'pass'
    && inspection.checklist_items.length > 0
    && inspection.checklist_items.every((item) => ['pass', 'not_applicable'].includes(item.result)),
  )
}

function isAfter(value, reference) {
  return Boolean(value && reference && new Date(value).getTime() > new Date(reference).getTime())
}

function AssignmentForm({ bookings, mobilizations, onCancel, onCreate, bookingError, requestedBookingId }) {
  const eligibleBookings = bookings.filter((booking) => (
    isEligibleMobilizationBooking(booking, mobilizations)
  ))
  const [bookingId, setBookingId] = useState(() => String(
    eligibleBookings.find((booking) => Number(booking.id) === requestedBookingId)?.id
      || eligibleBookings[0]?.id
      || '',
  ))
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const booking = eligibleBookings.find((item) => String(item.id) === bookingId)

  async function submit(event) {
    event.preventDefault()
    if (!booking) {
      setError('Choose an approved or active booking with a confirmed delivery address and no existing mobilization.')
      return
    }

    setSubmitting(true)
    setError('')
    try {
      await onCreate(booking.id)
    } catch (requestError) {
      setError(requestError.message || 'The mobilization could not be created.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form className="admin-mobilization-assignment" onSubmit={submit}>
      <header>
        <div>
          <p className="mobilization-eyebrow">Booking-based creation</p>
          <h2>Create Mobilization</h2>
          <p>Equipment, customer, rental dates, and destination are taken from the selected booking.</p>
        </div>
        <button type="button" onClick={onCancel} aria-label="Close mobilization form">×</button>
      </header>
      {eligibleBookings.length ? (
        <>
          <div className="admin-mobilization-form-grid">
            <label className="mobilization-booking-select">
              Eligible booking *
              <select value={bookingId} onChange={(event) => setBookingId(event.target.value)} required>
                {eligibleBookings.map((item) => (
                  <option key={item.id} value={item.id}>
                    {bookingReference(item.id)} · {item.customer_name} · {item.equipment_name}
                  </option>
                ))}
              </select>
            </label>
            <div className="mobilization-assignment-site">
              <span>Customer and equipment from booking</span>
              <strong>{booking?.customer_name || 'Select an approved booking'}</strong>
              <small>{booking?.equipment_name || '—'} · {booking ? bookingReference(booking.id) : ''}</small>
            </div>
            <div className="mobilization-assignment-site">
              <span>Confirmed delivery address</span>
              <strong>{booking?.delivery_address || 'No confirmed delivery address'}</strong>
              <small>Rental dates: {booking ? `${formatMobilizationDate(booking.start_date)} – ${formatMobilizationDate(booking.end_date)}` : '—'}</small>
            </div>
          </div>
          {error && <p className="mobilization-form-error" role="alert">{error}</p>}
          <footer>
            <button type="button" onClick={onCancel} disabled={submitting}>Cancel</button>
            <button type="submit" disabled={!booking || submitting}>
              {submitting ? 'Creating…' : 'Create Mobilization'}
            </button>
          </footer>
        </>
      ) : (
        <div className="mobilization-no-assignment">
          <span className="material-symbols-outlined" aria-hidden="true">info</span>
          <div>
            <p>{bookingError || 'No eligible bookings are available.'}</p>
            <small>A booking must be approved or active, include a confirmed delivery address, and not already have a mobilization.</small>
          </div>
        </div>
      )}
    </form>
  )
}

function PlanningForm({ record, onSave, busy }) {
  const [form, setForm] = useState(() => ({
    delivery_contact_name: record.delivery_contact_name || '',
    delivery_contact_phone: record.delivery_contact_phone || '',
    transport_method: record.transport_method || '',
    carrier_name: record.carrier_name || '',
    vehicle_registration: record.vehicle_registration || '',
    delivery_instructions: record.delivery_instructions || '',
    driver_name: record.driver_name || '',
    operator_name: record.operator_name || '',
    scheduled_dispatch_at: toDateTimeLocal(record.scheduled_dispatch_at),
    scheduled_delivery_at: toDateTimeLocal(record.scheduled_delivery_at),
    scheduled_collection_at: toDateTimeLocal(record.scheduled_collection_at),
  }))

  function updateField(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  function submit(event) {
    event.preventDefault()
    const body = Object.fromEntries(
      Object.entries(form).map(([key, value]) => [
        key,
        key.startsWith('scheduled_') ? fromDateTimeLocal(value) : value.trim() || null,
      ]),
    )
    onSave(body)
  }

  return (
    <form className="mobilization-crew-form" onSubmit={submit}>
      <h3>Dispatch and delivery plan</h3>
      <div className="mobilization-plan-grid">
        <label>Driver name<input name="driver_name" value={form.driver_name} onChange={updateField} maxLength={150} /></label>
        <label>Operator name<input name="operator_name" value={form.operator_name} onChange={updateField} maxLength={150} /></label>
        <label>Delivery contact<input name="delivery_contact_name" value={form.delivery_contact_name} onChange={updateField} maxLength={150} /></label>
        <label>Contact phone<input name="delivery_contact_phone" value={form.delivery_contact_phone} onChange={updateField} maxLength={30} /></label>
        <label>Transport method<input name="transport_method" value={form.transport_method} onChange={updateField} maxLength={60} /></label>
        <label>Carrier<input name="carrier_name" value={form.carrier_name} onChange={updateField} maxLength={150} /></label>
        <label>Vehicle registration<input name="vehicle_registration" value={form.vehicle_registration} onChange={updateField} maxLength={40} /></label>
        <label>Planned dispatch<input type="datetime-local" name="scheduled_dispatch_at" value={form.scheduled_dispatch_at} onChange={updateField} /></label>
        <label>Planned delivery<input type="datetime-local" name="scheduled_delivery_at" value={form.scheduled_delivery_at} onChange={updateField} /></label>
        <label>Planned collection<input type="datetime-local" name="scheduled_collection_at" value={form.scheduled_collection_at} onChange={updateField} /></label>
        <label className="plan-wide">Delivery instructions<textarea name="delivery_instructions" value={form.delivery_instructions} onChange={updateField} rows={2} maxLength={4000} /></label>
      </div>
      <button type="submit" className="mobilization-progress-button" disabled={busy}>
        {busy ? 'Saving…' : 'Save planning details'}
      </button>
    </form>
  )
}

function InspectionForm({ type, onSave, busy, continueLabel }) {
  const items = inspectionChecklistLabels[type]
  const saveInFlight = useRef(false)
  const idempotencyKey = useRef('')
  const idempotencyPayload = useRef('')
  const [result, setResult] = useState('pass')
  const [observations, setObservations] = useState('')
  const [checklist, setChecklist] = useState(() => items.map((item) => ({
    ...item,
    result: 'pending',
    notes: '',
  })))
  const [damageCharge, setDamageCharge] = useState('0')
  const [otherCharge, setOtherCharge] = useState('0')
  const [error, setError] = useState('')

  function updateChecklist(index, field, value) {
    setChecklist((current) => current.map((item, itemIndex) => (
      itemIndex === index ? { ...item, [field]: value } : item
    )))
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || saveInFlight.current) return
    if (result === 'issues_found' && !observations.trim()) {
      setError('Describe the inspection findings before saving.')
      return
    }
    if (checklist.some((item) => item.result === 'fail' && !item.notes.trim())) {
      setError('Add a note for each failed checklist item.')
      return
    }
    if (
      type === 'dispatch'
      && result === 'pass'
      && checklist.some((item) => !['pass', 'not_applicable'].includes(item.result))
    ) {
      setError('A passing dispatch inspection requires every checklist item to pass or be not applicable.')
      return
    }

    if (!checklist.length || checklist.some((item) => item.result === 'pending')) {
      setError('Complete every checklist item before continuing.')
      return
    }

    if (result === 'pass' && checklist.some((item) => item.result === 'fail')) {
      setError('Select Issues found when a checklist item fails.')
      return
    }

    if (result === 'issues_found' && !observations.trim()) {
      setError('Describe the inspection issues in Observations.')
      return
    }

    const body = {
      result,
      observations: observations.trim() || null,
      checklist_items: checklist.map(({ item_code, label, result: itemResult, notes }) => ({
        item_code,
        label,
        result: itemResult,
        notes: notes.trim() || null,
      })),
    }
    if (type === 'return') {
      body.proposed_damage_charge = Number(damageCharge)
      body.proposed_other_charge = Number(otherCharge)
    }
    setError('')
    const payload = JSON.stringify(body)
    if (idempotencyPayload.current !== payload) {
      idempotencyKey.current = ''
      idempotencyPayload.current = payload
    }
    if (!idempotencyKey.current) {
      try {
        idempotencyKey.current = createInspectionIdempotencyKey()
      } catch (keyError) {
        setError(keyError.message)
        return
      }
    }
    const saveRequest = runInspectionSaveOnce(
      saveInFlight,
      () => onSave(body, idempotencyKey.current),
    )
    if (!saveRequest) return
    try {
      if (await saveRequest) {
        idempotencyKey.current = ''
        idempotencyPayload.current = ''
      }
    } catch (saveError) {
      setError(saveError.message || 'The inspection could not be saved.')
    }
  }

  const title = `${type[0].toUpperCase()}${type.slice(1)} inspection`
  return (
    <form className="mobilization-check-section" onSubmit={submit}>
      <h3>Record {title.toLowerCase()}</h3>
      <label className="inspection-result">
        Overall result
        <select value={result} onChange={(event) => setResult(event.target.value)}>
          <option value="pass">Pass</option>
          <option value="issues_found">Issues found</option>
        </select>
      </label>
      {checklist.map((item, index) => (
        <div className="mobilization-checklist-row" key={item.item_code}>
          <strong>{item.label}</strong>
          <select
            aria-label={`${item.label} result`}
            value={item.result}
            onChange={(event) => updateChecklist(index, 'result', event.target.value)}
          >
            <option value="pending">Pending</option>
            <option value="pass">Pass</option>
            <option value="fail">Fail</option>
            <option value="not_applicable">Not applicable</option>
          </select>
          {item.result === 'fail' && (
            <input
              aria-label={`Notes for ${item.label}`}
              placeholder="Explain the failed check"
              maxLength={2000}
              value={item.notes}
              onChange={(event) => updateChecklist(index, 'notes', event.target.value)}
            />
          )}
        </div>
      ))}
      <label className="inspection-observations">
        Observations{result === 'issues_found' ? ' *' : ''}
        <textarea value={observations} onChange={(event) => setObservations(event.target.value)} rows={3} maxLength={5000} />
      </label>
      {type === 'return' && (
        <div className="mobilization-return-fields inspection-charge-fields">
          <label>Proposed damage charge (INR)<input type="number" min="0" step="0.01" value={damageCharge} onChange={(event) => setDamageCharge(event.target.value)} /></label>
          <label>Proposed other charge (INR)<input type="number" min="0" step="0.01" value={otherCharge} onChange={(event) => setOtherCharge(event.target.value)} /></label>
          <small>Proposed only; recording an inspection does not apply or collect charges.</small>
        </div>
      )}
      {error && <p className="mobilization-form-error" role="alert">{error}</p>}
      <button type="submit" className="mobilization-save-return" disabled={busy}>
        {busy ? 'Processing...' : result === 'pass' && continueLabel ? continueLabel : `Save ${title}`}
      </button>
    </form>
  )
}

function StatusActionForm({ title, actionLabel, onSubmit, busy, disabled = false, children }) {
  const [note, setNote] = useState('')
  function submit(event) {
    event.preventDefault()
    onSubmit({ note: note.trim() || null })
  }
  return (
    <form className="mobilization-status-action" onSubmit={submit}>
      {children}
      <label>Transition note (optional)<textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={1000} /></label>
      <button type="submit" disabled={busy || disabled}>{busy ? 'Updating…' : actionLabel || title}</button>
    </form>
  )
}

function ReturnScheduleForm({ record, onSubmit, busy }) {
  const [scheduledAt, setScheduledAt] = useState(toDateTimeLocal(record.scheduled_collection_at))
  const [note, setNote] = useState('')
  function submit(event) {
    event.preventDefault()
    const timestamp = fromDateTimeLocal(scheduledAt)
    if (!timestamp) return
    onSubmit({ scheduled_collection_at: timestamp, note: note.trim() || null })
  }
  return (
    <form className="mobilization-status-action" onSubmit={submit}>
      <label>Planned collection date and time *
        <input type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} required />
      </label>
      <label>Transition note (optional)
        <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} maxLength={1000} />
      </label>
      <button type="submit" disabled={busy || !scheduledAt}>{busy ? 'Scheduling…' : 'Schedule Return'}</button>
    </form>
  )
}

function inspectionChecklistComplete(inspection) {
  const items = inspection?.checklist_items
  const required = inspectionChecklistLabels[inspection?.inspection_type]
  return Boolean(required?.length)
    && Array.isArray(items) && items.length > 0
    && required.every((check) =>
      items.some((item) =>
        item.item_code?.toLowerCase() === check.item_code
      )
    )
    && items.every((item) =>
      ['pass', 'fail', 'not_applicable'].includes(item.result)
    )
    && (
      inspection.result !== 'pass'
      || items.every((item) =>
        ['pass', 'not_applicable'].includes(item.result)
      )
    )
}

function MobilizationDetails({
  record,
  inspections,
  loading,
  error,
  onClose,
  onSavePlan,
  onCreateInspection,
  onTransition,
  onNotice,
}) {
  const [busyAction, setBusyAction] = useState('')
  const actionLock = useRef(false)
  const [actionError, setActionError] = useState('')
  const [confirmDeliveryWithIssues, setConfirmDeliveryWithIssues] = useState(false)

  async function runAction(action, successMessage) {
    if (actionLock.current) return false
    actionLock.current = true
    setBusyAction('saving')
    setActionError('')
    try {
      await action()
      onNotice(successMessage)
      return true
    } catch (requestError) {
      setActionError(requestError.message || 'The mobilization update could not be saved.')
      return false
    } finally {
      actionLock.current = false
      setBusyAction('')
    }
  }

  const dispatchInspection = latestInspection(inspections, 'dispatch')
  const deliveryInspection = latestInspection(inspections, 'delivery')
  const returnInspection = latestInspection(inspections, 'return')
  const deliveryIsCurrent = isAfter(deliveryInspection?.inspected_at, record.dispatched_at)
  const returnIsCurrent = isAfter(returnInspection?.inspected_at, record.collected_at)
  const dispatchReady = dispatchInspectionReady(dispatchInspection)
    && inspectionChecklistComplete(dispatchInspection)
  const deliveryChecklistReady = deliveryIsCurrent
    && inspectionChecklistComplete(deliveryInspection)
  const returnChecklistReady = returnIsCurrent
    && inspectionChecklistComplete(returnInspection)

  const deliveryReady = deliveryChecklistReady && (
    deliveryInspection?.result !== 'issues_found'
    || (confirmDeliveryWithIssues && Boolean(deliveryInspection.observations?.trim()))
  )
  const returnReady = returnChecklistReady
    && returnInspection?.result === 'pass'
  const readOnly = !getAdminBookingPermissions(record.booking.booking_status).canManageMobilization

  function doTransition(action, details = {}) {
    return onTransition(record.id, action, details)
  }

  return (
    <div className="admin-mobilization-overlay">
      <section className="admin-mobilization-drawer" aria-labelledby="mobilization-detail-title">
        <header className="admin-mobilization-drawer-heading">
          <div>
            <p className="mobilization-eyebrow">Live mobilization record</p>
            <h2 id="mobilization-detail-title">Mobilization #{record.id}</h2>
            <span className={mobilizationStatusClass(record.status)}>{mobilizationStatusLabel(record.status)}</span>
          </div>
          <button type="button" onClick={onClose} className="mobilization-back-button">Back to Mobilizations</button>
        </header>

        <div className="mobilization-detail-equipment">
          <EquipmentImage src={record.booking.equipment.image_url} alt={record.booking.equipment.name} />
          <div>
            <strong>{record.booking.equipment.name}</strong>
            <small>{record.booking.equipment.category} · Booking {bookingReference(record.booking_id)}</small>
          </div>
        </div>
        <dl className="mobilization-detail-grid">
          <div><dt>Customer</dt><dd>{customerLabel(record.booking.customer)}</dd></div>
          <div><dt>Booking status</dt><dd>{record.booking.booking_status.replaceAll('_', ' ')}</dd></div>
          <div><dt>Confirmed delivery destination</dt><dd>{record.destination_address}</dd></div>
          <div><dt>Rental dates</dt><dd>{formatMobilizationDate(record.booking.start_date)} – {formatMobilizationDate(record.booking.end_date)}</dd></div>
          <div><dt>Planned dispatch</dt><dd>{formatMobilizationDate(record.scheduled_dispatch_at, { hour: 'numeric', minute: '2-digit' })}</dd></div>
          <div><dt>Planned delivery</dt><dd>{formatMobilizationDate(record.scheduled_delivery_at, { hour: 'numeric', minute: '2-digit' })}</dd></div>
          <div><dt>Actual dispatch</dt><dd>{formatMobilizationDate(record.dispatched_at, { hour: 'numeric', minute: '2-digit' })}</dd></div>
          <div><dt>Actual delivery</dt><dd>{formatMobilizationDate(record.delivered_at, { hour: 'numeric', minute: '2-digit' })}</dd></div>
          <div><dt>Planned collection</dt><dd>{formatMobilizationDate(record.scheduled_collection_at, { hour: 'numeric', minute: '2-digit' })}</dd></div>
          <div><dt>Actual collection</dt><dd>{formatMobilizationDate(record.collected_at, { hour: 'numeric', minute: '2-digit' })}</dd></div>
          <div><dt>Return completed</dt><dd>{formatMobilizationDate(record.returned_at, { hour: 'numeric', minute: '2-digit' })}</dd></div>
        </dl>

        {actionError && <p className="mobilization-form-error mobilization-action-error" role="alert">{actionError}</p>}
        {error && <p className="mobilization-form-error mobilization-action-error" role="alert">{error}</p>}
        {loading ? (
          <p className="mobilization-loading" role="status">Loading inspection and status history…</p>
        ) : !error && (
          <>
            {readOnly && <p className="mobilization-check-warning" role="status">Booking completed; mobilization history is read-only.</p>}
            {!readOnly && (
              <details className="mobilization-step-details"
                open={record.status === 'pending_dispatch' && (!record.scheduled_dispatch_at || !record.scheduled_delivery_at)}>
                <summary>Delivery planning</summary>
                <PlanningForm
              record={record}
              busy={Boolean(busyAction)}
              onSave={(body) => runAction(
                () => onSavePlan(record.id, body),
                'Planning details saved.',
              )}
                />
              </details>
            )}

            {!readOnly && record.status === 'pending_dispatch' && (
              <>
                <details className="mobilization-step-details" open={!dispatchReady}>
                  <summary>{dispatchReady ? 'Inspection saved - recheck if needed' : 'Dispatch checklist'}</summary>
                  <InspectionForm
                    type="dispatch"
                    continueLabel="Save & Dispatch"
                    busy={Boolean(busyAction)}
                    onSave={(body, idempotencyKey) => runAction(
                      () => onCreateInspection(
                        record.id,
                        'dispatch',
                        body,
                        idempotencyKey,
                        body.result === 'pass' ? 'dispatch' : null,
                      ),
                      body.result === 'pass'
                        ? 'Mobilization marked dispatched.'
                        : 'Dispatch inspection saved.',
                    )}
                  />
                </details>
                {dispatchReady && (
                <StatusActionForm
                  title="Dispatch equipment"
                  actionLabel="Mark Dispatched"
                  busy={Boolean(busyAction)}
                  disabled={!dispatchReady}
                  onSubmit={({ note }) => runAction(
                    () => doTransition('dispatch', { note }),
                    'Mobilization marked dispatched.',
                  )}
                >
                  {!dispatchReady && (
                    <p className="mobilization-check-warning">Dispatch requires a current passing inspection with checklist items all passed or marked not applicable.</p>
                  )}
                </StatusActionForm>
                )}
                {record.booking.booking_status === 'cancellation_requested' ? (
                  <StatusActionForm
                    title="Approve pre-dispatch cancellation"
                    actionLabel="Approve Cancellation"
                    busy={Boolean(busyAction)}
                    onSubmit={({ note }) => runAction(
                      () => doTransition('cancel', { note }),
                      'Pre-dispatch cancellation approved.',
                    )}
                  />
                ) : (
                  <p className="mobilization-check-warning">Pre-dispatch cancellation is available only after the booking has a customer cancellation request.</p>
                )}
              </>
            )}

            {!readOnly && record.status === 'dispatched' && (
              <>
                <details className="mobilization-step-details" open={!deliveryChecklistReady}>
                  <summary>{deliveryChecklistReady ? 'Inspection saved - recheck if needed' : 'Delivery checklist'}</summary>
                  <InspectionForm
                    type="delivery"
                    continueLabel="Save & Verify Delivery"
                    busy={Boolean(busyAction)}
                    onSave={(body, idempotencyKey) => runAction(
                      () => onCreateInspection(
                        record.id,
                        'delivery',
                        body,
                        idempotencyKey,
                        body.result === 'pass' ? 'deliver' : null,
                      ),
                      body.result === 'pass'
                        ? 'Delivery verified.'
                        : 'Delivery inspection saved.',
                    )}
                  />
                </details>
                {deliveryInspection?.result === 'issues_found' && (
                  <label className="mobilization-confirm-issues">
                    <input
                      type="checkbox"
                      checked={confirmDeliveryWithIssues}
                      onChange={(event) => setConfirmDeliveryWithIssues(event.target.checked)}
                    />
                    I explicitly verify delivery despite the recorded inspection issues.
                  </label>
                )}
                {deliveryChecklistReady && (
                <StatusActionForm
                  title="Verify delivery"
                  actionLabel="Verify Delivery"
                  busy={Boolean(busyAction)}
                  disabled={!deliveryReady}
                  onSubmit={({ note }) => runAction(
                    () => doTransition('deliver', {
                      note,
                      confirm_delivery_with_issues: deliveryInspection?.result === 'issues_found'
                        && confirmDeliveryWithIssues,
                    }),
                    'Delivery verified.',
                  )}
                >
                  {!deliveryIsCurrent && <p className="mobilization-check-warning">Create a delivery inspection after dispatch before verifying delivery.</p>}
                  {deliveryInspection?.result === 'issues_found' && !deliveryInspection.observations && (
                    <p className="mobilization-check-warning">The delivery inspection must include observations before it can be verified.</p>
                  )}
                </StatusActionForm>
                )}
              </>
            )}

            {!readOnly && record.status === 'delivered' && (
              <section className="mobilization-status-panel">
                <h3>Schedule equipment return</h3>
                <ReturnScheduleForm
                  record={record}
                  busy={Boolean(busyAction)}
                  onSubmit={(body) => runAction(
                    () => doTransition('schedule-return', body),
                    'Return collection scheduled.',
                  )}
                />
              </section>
            )}

            {!readOnly && record.status === 'return_scheduled' && (
              <StatusActionForm
                title="Record collection"
                actionLabel="Mark Collected"
                busy={Boolean(busyAction)}
                onSubmit={({ note }) => runAction(
                  () => doTransition('collect', { note }),
                  'Equipment collection recorded.',
                )}
              >
                <p className="mobilization-check-warning">
                  Planned collection: {formatMobilizationDate(record.scheduled_collection_at, { hour: 'numeric', minute: '2-digit' })}
                </p>
              </StatusActionForm>
            )}

            {!readOnly && record.status === 'collected' && (
              <>
                <details className="mobilization-step-details" open={!returnReady}>
                  <summary>{returnChecklistReady ? 'Inspection saved - recheck if needed' : 'Return checklist'}</summary>
                  <InspectionForm
                    type="return"
                    continueLabel="Save & Complete Return"
                    busy={Boolean(busyAction)}
                    onSave={(body, idempotencyKey) => runAction(
                      () => onCreateInspection(
                        record.id,
                        'return',
                        body,
                        idempotencyKey,
                        body.result === 'pass' ? 'complete-return' : null,
                      ),
                      body.result === 'pass'
                        ? 'Return completed.'
                        : 'Return inspection saved.',
                    )}
                  />
                </details>
                {returnChecklistReady && (
                <StatusActionForm
                  title="Complete equipment return"
                  actionLabel="Record Return & Close Mobilization"
                  busy={Boolean(busyAction)}
                  disabled={!returnReady}
                  onSubmit={({ note }) => runAction(
                    () => doTransition('complete-return', { note }),
                    'Return completed.',
                  )}
                >
                  {!returnIsCurrent && <p className="mobilization-check-warning">Save a return inspection after collection before completing the return.</p>}
                  {returnInspection?.result === 'issues_found' && (
                    <p className="mobilization-check-warning">A passing reinspection is required before the return can be completed.</p>
                  )}
                </StatusActionForm>
                )}
              </>
            )}

            <details className="mobilization-history mobilization-step-details">
              <summary>Inspection history</summary>
              {!inspections.length ? <p>No inspections recorded.</p> : (
                <ol>
                  {inspections.map((inspection) => (
                    <li key={inspection.id}>
                      <i />
                      <div>
                        <strong>{inspection.inspection_type[0].toUpperCase() + inspection.inspection_type.slice(1)} · {inspection.result.replaceAll('_', ' ')}</strong>
                        <time>{formatMobilizationDate(inspection.inspected_at, { hour: 'numeric', minute: '2-digit' })} · {inspection.inspected_by.full_name}</time>
                        {inspection.observations && <p>{inspection.observations}</p>}
                        {inspection.checklist_items.map((item) => (
                          <small key={item.id}>{item.label}: {item.result.replaceAll('_', ' ')}{item.notes ? ` — ${item.notes}` : ''}</small>
                        ))}
                        {inspection.inspection_type === 'return' && (
                          <small>Proposed damage: {money(inspection.proposed_damage_charge)} · Proposed other: {money(inspection.proposed_other_charge)}</small>
                        )}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </details>
            <details className="mobilization-history mobilization-step-details">
              <summary>Mobilization status history</summary>
              {!record.status_history.length ? <p>No status events recorded.</p> : (
                <ol>
                  {record.status_history.map((event) => (
                    <li key={event.id}>
                      <i />
                      <div>
                        <strong>{mobilizationStatusLabel(event.status)}{event.note ? ` · ${event.note}` : ''}</strong>
                        <time>{formatMobilizationDate(event.created_at, { hour: 'numeric', minute: '2-digit' })} · {event.actor_name}</time>
                      </div>
                    </li>
                  ))}
                </ol>
              )}
            </details>
          </>
        )}
      </section>
    </div>
  )
}

function MobilizationCard({ record, onView }) {
  const equipment = record.booking.equipment
  const customer = record.booking.customer
  return (
    <article className="admin-mobilization-card">
      <div className="mobilization-card-top">
        <span className={mobilizationStatusClass(record.status)}>{mobilizationStatusLabel(record.status)}</span>
        <strong>Mobilization #{record.id}</strong>
      </div>
      <div className="mobilization-card-machine">
        <EquipmentImage src={equipment.image_url} alt={equipment.name} />
        <div>
          <h3>{equipment.name}</h3>
          <p>{equipment.category} · Booking {bookingReference(record.booking_id)}</p>
        </div>
      </div>
      <div className="mobilization-card-facts">
        <span><small>Customer</small><strong>{customerLabel(customer)}</strong></span>
        <span><small>Destination</small><strong>{record.destination_address}</strong></span>
        <span><small>Rental starts</small><strong>{formatMobilizationDate(record.booking.start_date)}</strong></span>
        <span><small>Rental ends</small><strong>{formatMobilizationDate(record.booking.end_date)}</strong></span>
      </div>
      <button type="button" onClick={() => onView(record.id)}>
        View Record <span aria-hidden="true">→</span>
      </button>
    </article>
  )
}

export default function AdminMobilization() {
  const [pageState, setPageState] = useState({ key: null, status: 'loading' })
  const [pageReload, setPageReload] = useState(0)
  const [status, setStatus] = useState('all')
  const [requestedBookingId] = useState(() => getRequestedMobilizationBookingId(window.location.search))
  const [search, setSearch] = useState(() => requestedBookingId ? bookingReference(requestedBookingId) : '')
  const [showAssignment, setShowAssignment] = useState(false)
  const [selectedId, setSelectedId] = useState(() => {
    const value = Number(new URLSearchParams(window.location.search).get('mobilizationId'))
    return Number.isSafeInteger(value) && value > 0 ? value : null
  })
  const [detailState, setDetailState] = useState({ key: null, status: 'loading' })
  const [detailReload, setDetailReload] = useState(0)
  const [message, setMessage] = useState('')
  const [mutationError, setMutationError] = useState('')

  const pageKey = String(pageReload)
  useEffect(() => {
    let active = true
    Promise.allSettled([
      Promise.resolve().then(listAdminMobilizations),
      Promise.resolve().then(listBookings),
    ]).then(([mobilizationResult, bookingResult]) => {
      if (!active) return
      if (requestedBookingId) {
        const matchingMobilization = mobilizationResult.status === 'fulfilled'
          ? mobilizationResult.value.find((record) => Number(record.booking_id) === requestedBookingId)
          : null
        if (matchingMobilization) {
          setSelectedId(matchingMobilization.id)
        } else if (
          mobilizationResult.status === 'fulfilled'
          && bookingResult.status === 'fulfilled'
          && bookingResult.value.some((booking) => (
            Number(booking.id) === requestedBookingId
            && isEligibleMobilizationBooking(booking, mobilizationResult.value)
          ))
        ) {
          setShowAssignment(true)
        }
      }
      setPageState({
        key: pageKey,
        status: mobilizationResult.status === 'fulfilled' ? 'ready' : 'error',
        records: mobilizationResult.status === 'fulfilled' ? mobilizationResult.value : [],
        bookings: bookingResult.status === 'fulfilled' ? bookingResult.value : [],
        bookingError: bookingResult.status === 'rejected'
          ? bookingResult.reason.message || 'Eligible bookings could not be loaded.'
          : '',
        error: mobilizationResult.status === 'rejected'
          ? mobilizationResult.reason.message || 'Mobilizations could not be loaded.'
          : '',
      })
    })
    return () => { active = false }
  }, [pageKey, requestedBookingId])

  const currentPage = pageState.key === pageKey ? pageState : { status: 'loading' }
  const loading = currentPage.status === 'loading'
  const error = currentPage.status === 'error' ? currentPage.error : ''
  const records = currentPage.status === 'ready' ? currentPage.records : emptyRecords
  const bookings = currentPage.status === 'ready' ? currentPage.bookings : emptyRecords
  const bookingError = currentPage.status === 'ready' ? currentPage.bookingError : ''
  const availableBookings = useMemo(() => bookings.filter((booking) => (
    isEligibleMobilizationBooking(booking, records)
  )), [bookings, records])

  const detailKey = selectedId === null ? null : `${selectedId}:${detailReload}`
  useEffect(() => {
    if (selectedId === null) return undefined
    let active = true
    Promise.all([
      Promise.resolve().then(() => getAdminMobilization(selectedId)),
      Promise.resolve().then(() => listMobilizationInspections(selectedId)),
    ]).then(([record, inspections]) => {
      if (active) setDetailState({ key: detailKey, status: 'ready', record, inspections })
    }).catch((detailError) => {
      if (active) setDetailState({
        key: detailKey,
        status: 'error',
        error: detailError.message || 'Mobilization details could not be loaded.',
      })
    })
    return () => { active = false }
  }, [detailKey, selectedId])

  const currentDetail = detailState.key === detailKey ? detailState : { status: 'loading' }
  const counts = useMemo(() => records.reduce((result, record) => {
    result[record.status] = (result[record.status] || 0) + 1
    return result
  }, {}), [records])
  const filteredRecords = useMemo(() => {
    const term = search.trim().toLowerCase()
    return records.filter((record) => {
      const matchesStatus = status === 'all' || record.status === status
      const searchable = [
        record.id,
        record.booking_id,
        record.booking.customer.full_name,
        record.booking.customer.company_name,
        record.booking.equipment.name,
        record.booking.equipment.category,
        record.destination_address,
        record.driver_name,
        record.operator_name,
      ]
      const matchesSearch = !term || searchable.some((value) => String(value || '').toLowerCase().includes(term))
      return matchesStatus && matchesSearch
    })
  }, [records, search, status])

  function retryPageLoad() {
    setPageReload((current) => current + 1)
  }

  function setNotice(text) {
    setMessage(text)
    setMutationError('')
  }

  function replaceRecord(updated) {
    setPageState((current) => current.status === 'ready'
      ? {
          ...current,
          records: current.records.map((record) => record.id === updated.id ? updated : record),
        }
      : current)
    setDetailReload((current) => current + 1)
  }

  async function createFromBooking(bookingId) {
    const booking = bookings.find((item) => item.id === bookingId)
    if (
      !booking
      || booking.booking_status !== 'approved'
      || !booking.delivery_address?.trim()
      || records.some((record) => record.booking_id === bookingId)
    ) {
      throw new Error('Choose an approved or eligible active booking with a confirmed delivery address that has no existing mobilization.')
    }
    const created = await createMobilizationFromBooking(bookingId)
    setPageState((current) => current.status === 'ready'
      ? { ...current, records: [created, ...current.records] }
      : current)
    setShowAssignment(false)
    window.location.assign(`/admin/mobilization?mobilizationId=${encodeURIComponent(created.id)}`)
    setMessage(`Mobilization #${created.id} created from booking ${bookingReference(bookingId)}.`)
    setMutationError('')
  }

  async function savePlan(mobilizationId, changes) {
    const updated = await updateMobilizationPlan(mobilizationId, changes)
    replaceRecord(updated)
    setNotice('Planning details saved.')
    return updated
  }

  async function saveInspection(mobilizationId, type, details, idempotencyKey, advanceAction = null) {
    const inspection = await createMobilizationInspection(
      mobilizationId,
      type,
      details,
      idempotencyKey,
    )
    if (advanceAction) {
      try {
        await performTransition(
          mobilizationId,
          advanceAction,
          advanceAction === 'deliver'
            ? { note: null, confirm_delivery_with_issues: false }
            : { note: null },
        )
      } catch (transitionError) {
        setMessage('Inspection saved. The status update needs to be retried.')
        setMutationError(transitionError.message || 'Status update failed.')
        setDetailReload((current) => current + 1)
        throw transitionError
      }
    } else {
      setDetailReload((current) => current + 1)
      setNotice(`${type[0].toUpperCase()}${type.slice(1)} inspection saved.`)
    }

    return inspection
  }

  async function performTransition(mobilizationId, action, details) {
    const actions = {
      dispatch: dispatchMobilization,
      deliver: verifyMobilizationDelivery,
      'schedule-return': scheduleMobilizationReturn,
      collect: collectMobilization,
      'complete-return': completeMobilizationReturn,
      cancel: cancelMobilization,
    }
    const updated = await actions[action](mobilizationId, details)
    replaceRecord(updated)
    return updated
  }

  const tabs = [{ value: 'all', label: 'All Records' }, ...mobilizationStatuses]

  if (selectedId !== null) {
    return (
      <section className="admin-mobilization-record-page" aria-label="Mobilization record">
        {currentDetail.status !== 'ready' && (
          <a className="mobilization-back-button" href="/admin/mobilization">
            Back to Mobilizations
          </a>
        )}
        {message && <p className="admin-mobilization-message" role="status">{message}</p>}
        {mutationError && <p className="admin-mobilization-error" role="alert">{mutationError}</p>}
      {selectedId !== null && currentDetail.status === 'loading' && (
        <div className="admin-mobilization-overlay" role="presentation">
          <section className="admin-mobilization-drawer" role="region" aria-label="Loading mobilization details">
            <p className="mobilization-loading" role="status">Loading mobilization details…</p>
          </section>
        </div>
      )}
      {selectedId !== null && currentDetail.status === 'error' && (
        <div className="admin-mobilization-overlay" role="presentation">
          <section className="admin-mobilization-drawer" role="region" aria-label="Mobilization details error">
            <button type="button" onClick={() => window.location.assign('/admin/mobilization')} aria-label="Close mobilization details">×</button>
            <p className="mobilization-form-error" role="alert">{currentDetail.error}</p>
            <button type="button" onClick={() => setDetailReload((current) => current + 1)}>Try again</button>
          </section>
        </div>
      )}
      {selectedId !== null && currentDetail.status === 'ready' && (
        <MobilizationDetails
          key={selectedId}
          record={currentDetail.record}
          inspections={currentDetail.inspections}
          loading={false}
          onClose={() => window.location.assign('/admin/mobilization')}
          onSavePlan={savePlan}
          onCreateInspection={saveInspection}
          onTransition={performTransition}
          onNotice={setNotice}
        />
      )}
      </section>
    )
  }

  return (
    <section className="admin-mobilization-page" aria-labelledby="admin-mobilization-title">
      <div className="admin-mobilization-breadcrumb">
        <span>Fleet Operations</span><span>/</span><strong>Equipment Logistics</strong>
        <span className="admin-mobilization-live"><i />Live mobilization records</span>
      </div>
      <header className="admin-mobilization-heading">
        <div>
          <p className="mobilization-eyebrow">Fleet logistics · Field dispatch</p>
          <h1 id="admin-mobilization-title">Mobilization &amp; Returns</h1>
          <p>Manage equipment delivery, collection and return inspections.</p>
        </div>
        <button type="button" onClick={() => setShowAssignment((current) => !current)} disabled={loading || Boolean(error)}>
          <span className="material-symbols-outlined" aria-hidden="true">local_shipping</span>
          {showAssignment ? 'Close Form' : 'Create Mobilization'}
        </button>
      </header>

      <section className="admin-mobilization-metrics" aria-label="Mobilization status counts">
        {mobilizationStatuses.map((item) => (
          <article key={item.value}>
            <span>{item.label}</span>
            <strong>{counts[item.value] || 0}</strong>
            <i className="material-symbols-outlined" aria-hidden="true">{item.icon}</i>
          </article>
        ))}
      </section>

      {message && <p className="admin-mobilization-message" role="status">{message}<button type="button" onClick={() => setMessage('')} aria-label="Dismiss message">×</button></p>}
      {mutationError && <p className="admin-mobilization-error" role="alert">{mutationError}</p>}
      {showAssignment && (
        <AssignmentForm
          bookings={availableBookings}
          mobilizations={records}
          bookingError={bookingError}
          requestedBookingId={requestedBookingId}
          onCancel={() => setShowAssignment(false)}
          onCreate={createFromBooking}
        />
      )}

      <section className="admin-mobilization-toolbar" aria-label="Search and status filters">
        <div className="admin-mobilization-tabs" role="tablist" aria-label="Filter mobilization records">
          {tabs.map((tab) => (
            <button
              type="button"
              role="tab"
              aria-selected={status === tab.value}
              className={status === tab.value ? 'selected' : ''}
              key={tab.value}
              onClick={() => setStatus(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <label className="admin-mobilization-search">
          <span className="material-symbols-outlined" aria-hidden="true">search</span>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search equipment, booking, customer, or site…" aria-label="Search mobilization records" />
        </label>
      </section>

      <section className="admin-mobilization-list">
        <header>
          <div><h2>Mobilization records</h2><p>{loading ? 'Loading live records…' : `Showing ${filteredRecords.length} of ${records.length} mobilizations`}</p></div>
          <span>Connected to MECHVO API</span>
        </header>
        {loading && <p className="mobilization-loading" role="status">Loading mobilizations and approved bookings…</p>}
        {!loading && error && (
          <div className="mobilization-empty" role="alert">
            <h3>Mobilizations could not be loaded</h3>
            <p>{error}</p>
            <button type="button" onClick={retryPageLoad}>Try again</button>
          </div>
        )}
        {!loading && !error && filteredRecords.length > 0 && (
          <>
            <div className="admin-mobilization-table-wrap">
              <table className="admin-mobilization-table">
                <thead>
                  <tr>
                    <th>Equipment</th>
                    <th>Booking ID</th>
                    <th>Customer</th>
                    <th>Destination</th>
                    <th>Rental dates</th>
                    <th>Current status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRecords.map((record) => {
                    const equipment = record.booking.equipment
                    return (
                      <tr key={record.id}>
                        <td>
                          <div className="mobilization-table-equipment">
                            <EquipmentImage src={equipment.image_url} alt={equipment.name} />
                            <span>
                              <strong>{equipment.name}</strong>
                              <small>{equipment.category}</small>
                            </span>
                          </div>
                        </td>
                        <td>
                          <strong>{bookingReference(record.booking_id)}</strong>
                          <small>Mobilization #{record.id}</small>
                        </td>
                        <td>{customerLabel(record.booking.customer)}</td>
                        <td>{record.destination_address}</td>
                        <td>
                          {formatMobilizationDate(record.booking.start_date)}
                          {' – '}
                          {formatMobilizationDate(record.booking.end_date)}
                        </td>
                        <td>
                          <span className={mobilizationStatusClass(record.status)}>
                            {mobilizationStatusLabel(record.status)}
                          </span>
                        </td>
                        <td>
                          <button
                            className="mobilization-view-record"
                            type="button"
                            onClick={() => window.location.assign(`/admin/mobilization?mobilizationId=${encodeURIComponent(record.id)}`)}
                          >
                            View Record
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            <div className="admin-mobilization-mobile-list">
              {filteredRecords.map((record) => (
                <MobilizationCard key={record.id} record={record} onView={(id) => window.location.assign(`/admin/mobilization?mobilizationId=${encodeURIComponent(id)}`)} />
              ))}
            </div>
          </>
        )}
        {!loading && !error && filteredRecords.length === 0 && (
          <div className="mobilization-empty">
            <span className="material-symbols-outlined" aria-hidden="true">local_shipping</span>
            <h3>{records.length ? 'No records match' : 'No mobilizations yet'}</h3>
            <p>{records.length ? 'Try another status or search term.' : 'Create a mobilization from an approved booking with a confirmed delivery address.'}</p>
          </div>
        )}
      </section>


    </section>
  )
}
