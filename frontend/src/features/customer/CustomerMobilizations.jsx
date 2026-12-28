import { useEffect, useRef, useState } from 'react'
import { getAccessToken } from '../../api/auth.js'
import {
  acknowledgeCustomerDelivery,
  getCustomerMobilization,
  listCustomerMobilizations,
} from '../../api/customerMobilizations.js'
import './CustomerMobilizations.css'

const acknowledgedStatuses = new Set([
  'delivered',
  'return_scheduled',
  'collected',
  'returned',
])

function formatStatus(status) {
  return String(status || 'unknown')
    .replaceAll('_', ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase())
}

function formatDate(value, options = {}) {
  if (!value) return 'Not recorded'
  const dateValue = value.length === 10 ? `${value}T12:00:00` : value
  const date = new Date(dateValue)
  if (Number.isNaN(date.getTime())) return 'Not recorded'
  return new Intl.DateTimeFormat('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    ...options,
  }).format(date)
}

function Milestone({ title, planned, actual }) {
  return (
    <div className="customer-mobilization-milestone">
      <span className="customer-mobilization-milestone-icon" aria-hidden="true">
        <span className="material-symbols-outlined">local_shipping</span>
      </span>
      <div>
        <strong>{title}</strong>
        <span>Planned: {formatDate(planned)}</span>
        <span className={actual ? 'is-complete' : ''}>
          Actual: {formatDate(actual)}
        </span>
      </div>
    </div>
  )
}

function InspectionSummary({ title, inspection }) {
  if (!inspection) return null

  return (
    <div className="customer-mobilization-inspection">
      <span className="material-symbols-outlined" aria-hidden="true">
        fact_check
      </span>
      <div>
        <strong>{title}: {formatStatus(inspection.result)}</strong>
        <span>Inspected {formatDate(inspection.inspected_at, { hour: 'numeric', minute: '2-digit' })}</span>
      </div>
    </div>
  )
}

function MobilizationCard({ mobilization }) {
  const submissionLock = useRef(false)
  const [outcome, setOutcome] = useState('received')
  const [comment, setComment] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [acknowledgment, setAcknowledgment] = useState(null)
  const [actionError, setActionError] = useState('')
  const deliveryVerified = acknowledgedStatuses.has(mobilization.status)
    && Boolean(mobilization.delivered_at)
    && Boolean(mobilization.delivery_inspection)
  const isAcknowledged = acknowledgment?.mobilization_id === mobilization.id

  async function submitAcknowledgment(event) {
    event.preventDefault()
    if (submissionLock.current || isAcknowledged) return

    const trimmedComment = comment.trim()
    if (outcome === 'received_with_issues' && !trimmedComment) {
      setActionError('Add a comment describing the delivery issue.')
      return
    }

    submissionLock.current = true
    setSubmitting(true)
    setActionError('')
    try {
      const saved = await acknowledgeCustomerDelivery(mobilization.id, {
        outcome,
        comment: trimmedComment || null,
      })
      setAcknowledgment(saved)
      setComment(saved.comment || '')
    } catch (requestError) {
      const message = requestError.message || 'The delivery acknowledgment could not be saved.'
      if (message.toLowerCase().includes('already has an acknowledgment')) {
        setAcknowledgment({ mobilization_id: mobilization.id })
        setActionError('This delivery already has an acknowledgment on record.')
      } else {
        setActionError(message)
      }
    } finally {
      submissionLock.current = false
      setSubmitting(false)
    }
  }

  return (
    <article className="customer-mobilization-card">
      <header className="customer-mobilization-card-header">
        <div>
          <span className="customer-mobilization-kicker">
            Booking {mobilization.booking.booking_number}
          </span>
          <h2>{mobilization.booking.equipment_name}</h2>
          <p>
            Rental {formatDate(mobilization.booking.start_date)} – {formatDate(mobilization.booking.end_date)}
          </p>
        </div>
        <span className={`customer-mobilization-status status-${mobilization.status.replaceAll('_', '-')}`}>
          {formatStatus(mobilization.status)}
        </span>
      </header>

      <div className="customer-mobilization-destination">
        <span className="material-symbols-outlined" aria-hidden="true">location_on</span>
        <div><small>Delivery destination</small><strong>{mobilization.destination_address}</strong></div>
      </div>

      <div className="customer-mobilization-timeline" aria-label="Rental milestones">
        <Milestone
          title="Dispatch"
          planned={mobilization.scheduled_dispatch_at}
          actual={mobilization.dispatched_at}
        />
        <Milestone
          title="Delivery"
          planned={mobilization.scheduled_delivery_at}
          actual={mobilization.delivered_at}
        />
        <Milestone
          title="Collection"
          planned={mobilization.scheduled_collection_at}
          actual={mobilization.collected_at}
        />
        <Milestone title="Return completed" actual={mobilization.returned_at} />
      </div>

      {(mobilization.delivery_inspection || mobilization.return_inspection) && (
        <section className="customer-mobilization-inspections" aria-label="Inspection summaries">
          <InspectionSummary title="Delivery inspection" inspection={mobilization.delivery_inspection} />
          <InspectionSummary title="Return inspection" inspection={mobilization.return_inspection} />
        </section>
      )}

      {deliveryVerified && (
        <section className="customer-mobilization-acknowledgment" aria-labelledby={`ack-title-${mobilization.id}`}>
          <div className="customer-mobilization-ack-heading">
            <span className="material-symbols-outlined" aria-hidden="true">task_alt</span>
            <div>
              <h3 id={`ack-title-${mobilization.id}`}>Delivery acknowledgment</h3>
              <p>This confirms receipt only. It is not a legal signature and does not change your rental status or payments.</p>
            </div>
          </div>
          {isAcknowledged ? (
            <p className="customer-mobilization-success" role="status">
              {acknowledgment.outcome
                ? `Acknowledgment recorded: ${formatStatus(acknowledgment.outcome)}.`
                : 'This delivery already has an acknowledgment on record.'}
            </p>
          ) : (
            <form onSubmit={submitAcknowledgment}>
              <label>
                Delivery result
                <select
                  value={outcome}
                  onChange={(event) => {
                    setOutcome(event.target.value)
                    setActionError('')
                  }}
                  disabled={submitting}
                >
                  <option value="received">Received</option>
                  <option value="received_with_issues">Received with issues</option>
                </select>
              </label>
              {outcome === 'received_with_issues' && (
                <label>
                  Describe the issue
                  <textarea
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    maxLength={2000}
                    rows={3}
                    required
                    disabled={submitting}
                  />
                </label>
              )}
              {actionError && <p className="customer-mobilization-error" role="alert">{actionError}</p>}
              <button type="submit" disabled={submitting}>
                {submitting ? 'Submitting…' : 'Submit acknowledgment'}
              </button>
            </form>
          )}
        </section>
      )}
    </article>
  )
}

export default function CustomerMobilizations({ mobilizationId }) {
  const [requestState, setRequestState] = useState({ key: null, status: 'loading' })
  const [loadAttempt, setLoadAttempt] = useState(0)
  const requestKey = `${mobilizationId ? `detail:${mobilizationId}` : 'list'}:${loadAttempt}`

  useEffect(() => {
    let active = true

    Promise.resolve()
      .then(() => mobilizationId
        ? getCustomerMobilization(mobilizationId)
        : listCustomerMobilizations())
      .then((result) => {
        if (!active) return
        setRequestState({ key: requestKey, status: 'success', result })
      })
      .catch((requestError) => {
        if (!active) return
        const message = requestError.message || 'Your mobilization records could not be loaded.'
        setRequestState({
          key: requestKey,
          status: 'error',
          error: message,
          unauthorized: !getAccessToken()
            || /not authenticated|unauthori[sz]ed|invalid credentials|could not validate credentials/i.test(message),
        })
      })

    return () => { active = false }
  }, [mobilizationId, requestKey])

  function retryLoad() {
    setLoadAttempt((current) => current + 1)
  }

  const currentRequest = requestState.key === requestKey ? requestState : { status: 'loading' }
  const loading = currentRequest.status === 'loading'
  const error = currentRequest.status === 'error' ? currentRequest.error : ''
  const unauthorized = currentRequest.status === 'error' && currentRequest.unauthorized
  const records = !mobilizationId && currentRequest.status === 'success' ? currentRequest.result : []
  const selectedRecord = mobilizationId && currentRequest.status === 'success' ? currentRequest.result : null

  return (
    <section className="customer-mobilizations-page" aria-labelledby="customer-mobilizations-title">
      <div className="customer-mobilizations-breadcrumb">
        <span>Portal</span><span>/</span><span>Customer Center</span><span>/</span>
        {mobilizationId ? (
          <><a href="/customer/mobilizations">Mobilization</a><span>/</span><strong>Tracking details</strong></>
        ) : <strong>Mobilization</strong>}
      </div>

      <header className="customer-mobilizations-header">
        <div>
          <span className="customer-mobilizations-eyebrow">Rental logistics</span>
          <h1 id="customer-mobilizations-title">
            {mobilizationId ? 'Mobilization details' : 'Equipment mobilization'}
          </h1>
          <p>Follow dispatch, delivery, and return milestones for your equipment rentals.</p>
        </div>
        {!mobilizationId && <span className="customer-mobilizations-live"><i />Live account records</span>}
      </header>

      {loading && <p className="customer-mobilizations-state" role="status">Loading your mobilization records…</p>}
      {!loading && error && (
        <div className="customer-mobilizations-state customer-mobilizations-state-error" role="alert">
          <p>{error}</p>
          {unauthorized && <a href="/login">Sign in again</a>}
          <button type="button" onClick={retryLoad}>Try again</button>
        </div>
      )}
      {!loading && !error && mobilizationId && selectedRecord && (
        <>
          <a className="customer-mobilizations-back" href="/customer/mobilizations">← All mobilizations</a>
          <MobilizationCard mobilization={selectedRecord} />
        </>
      )}
      {!loading && !error && !mobilizationId && (
        records.length ? (
          <div className="customer-mobilizations-list">
            {records.map((record) => (
              <article className="customer-mobilization-list-card" key={record.id}>
                <div>
                  <span className="customer-mobilization-kicker">{record.booking.booking_number}</span>
                  <h2>{record.booking.equipment_name}</h2>
                  <p>{formatDate(record.booking.start_date)} – {formatDate(record.booking.end_date)}</p>
                </div>
                <span className={`customer-mobilization-status status-${record.status.replaceAll('_', '-')}`}>
                  {formatStatus(record.status)}
                </span>
                <a href={`/customer/mobilizations/${encodeURIComponent(record.id)}`}>
                  View tracking <span aria-hidden="true">→</span>
                </a>
              </article>
            ))}
          </div>
        ) : (
          <div className="customer-mobilizations-empty">
            <span className="material-symbols-outlined" aria-hidden="true">local_shipping</span>
            <h2>No mobilizations to track</h2>
            <p>Dispatch and delivery details will appear here when an Admin creates a mobilization for one of your bookings.</p>
            <a href="/customer/my-bookings">View my bookings</a>
          </div>
        )
      )}
    </section>
  )
}
