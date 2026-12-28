import { useEffect, useMemo, useRef, useState } from 'react'
import {
  listAdminQuotations,
  updateAdminQuotationStatus,
} from '../../api/adminQuotations.js'
import {
  ALL_QUOTATIONS,
  countAdminQuotations,
  filterAdminQuotations,
  formatQuotationMoney,
  formatQuotationDate,
  getAdminQuotationBookingHref,
  getAdminQuotationsPageState,
  getQuotationStatusActions,
  mapAdminQuotation,
  QUOTATION_STATUSES,
  runQuotationActionExclusively,
  updateQuotationStatusAndRefresh,
} from './adminQuotationsData.js'
import './AdminQuotations.css'

const money = formatQuotationMoney

function quotationStatusClass(status) {
  return `quotation-status status-${status.toLowerCase()}`
}

function ViewBookingAction({ quotation }) {
  const href = getAdminQuotationBookingHref(quotation)
  return href
    ? <button type="button" onClick={() => window.location.assign(href)}>View booking</button>
    : null
}

function RentalQuotationDetails({
  quotation,
  onClose,
  onStatusChange,
  updatingStatus,
  statusMessage,
  statusMessageType,
}) {
  const statusActions = getQuotationStatusActions(quotation.status)

  return (
    <div
      className="admin-quotation-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (
          event.target === event.currentTarget &&
          !updatingStatus
        ) {
          onClose()
        }
      }}
    >
      <section
        className="admin-quotation-detail-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="quotation-detail-title"
      >
        <header className="admin-quotation-detail-controls">
          <div>
            <span className={quotationStatusClass(quotation.status)}>
              {quotation.status}
            </span>
            <h2 id="quotation-detail-title">{quotation.quotationNumber}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quotation"
            disabled={Boolean(updatingStatus)}
          >
            ×
          </button>
        </header>

        {statusMessage && (
          <p
            className={`admin-quotation-message is-${statusMessageType}`}
            role={statusMessageType === 'error' ? 'alert' : 'status'}
          >
            {statusMessage}
          </p>
        )}

        <article className="admin-quotation-print-sheet">
          <header className="print-quotation-brand">
            <img
              src="/mechvo-logo.png"
              alt="MECHVO Smart Equipment Rentals"
            />
            <div>
              <span>MECHVO EQUIPMENT RENTALS</span>
              <small>Smart Equipment Rentals</small>
              <h1>RENTAL QUOTATION</h1>
              <small>{quotation.quotationNumber}</small>
            </div>
          </header>

          <div className="print-quotation-meta">
            <div>
              <span>Prepared for</span>
              <strong>{quotation.customer.fullName}</strong>
              {quotation.customer.companyName && (
                <small>{quotation.customer.companyName}</small>
              )}
              <small>{quotation.customer.email}</small>
              {quotation.customer.phone && (
                <small>{quotation.customer.phone}</small>
              )}
            </div>
            <div>
              <span>Quotation date</span>
              <strong>{formatQuotationDate(quotation.createdAt)}</strong>
              <span>Status</span>
              <strong>{quotation.status}</strong>
              <span>Booking</span>
              <strong>{quotation.bookingId ? `BK-${quotation.bookingId}` : 'Not linked to a booking'}</strong>
            </div>
          </div>

          <section className="print-quotation-equipment">
            <span>Equipment</span>
            <strong>{quotation.equipment.name}</strong>
            <small>Category: {quotation.equipment.category}</small>
            {(quotation.equipment.brand || quotation.equipment.model) && (
              <small>
                {[quotation.equipment.brand, quotation.equipment.model]
                  .filter(Boolean)
                  .join(' · ')}
              </small>
            )}
            <small>
              {formatQuotationDate(quotation.rentalStartDate)} –{' '}
              {formatQuotationDate(quotation.rentalEndDate)} ·{' '}
              {quotation.rentalDays}{' '}
              {quotation.rentalDays === 1 ? 'rental day' : 'rental days'}
            </small>
            <small>Daily rate: {money(quotation.dailyRate)}</small>
            {quotation.estimatedDeliveryDate && (
              <small>
                Estimated delivery:{' '}
                {formatQuotationDate(quotation.estimatedDeliveryDate)}
              </small>
            )}
          </section>

          <table className="print-quotation-costs">
            <tbody>
              <tr>
                <td>Rental subtotal</td>
                <td>{money(quotation.rentalSubtotal)}</td>
              </tr>
              <tr>
                <td>Delivery charges</td>
                <td>{money(quotation.transportationCharge)}</td>
              </tr>
              {quotation.mobilizationCharge > 0 && (
                <tr>
                  <td>Mobilization charges</td>
                  <td>{money(quotation.mobilizationCharge)}</td>
                </tr>
              )}
              {quotation.otherCharges > 0 && (
                <tr>
                  <td>Additional charges</td>
                  <td>{money(quotation.otherCharges)}</td>
                </tr>
              )}
              {quotation.discount > 0 && (
                <tr>
                  <td>Discount</td>
                  <td>−{money(quotation.discount)}</td>
                </tr>
              )}
              <tr className="print-quotation-total">
                <td>Quotation total</td>
                <td>{money(quotation.totalAmount)}</td>
              </tr>
            </tbody>
          </table>

          <div className="print-quotation-notes">
            <strong>Terms and conditions</strong>
            <p>{quotation.notes || '—'}</p>
          </div>

          <footer className="print-quotation-footer">
            <strong>MECHVO · Smart Equipment Rentals</strong>
            <span>Quotation details as recorded in MECHVO.</span>
          </footer>
        </article>

        <footer className="admin-quotation-detail-actions">
          {statusActions.map((action) => (
            <button
              key={action.status}
              type="button"
              className={
                action.status === 'Rejected'
                  ? 'quotation-action-danger'
                  : 'quotation-action-primary'
              }
              disabled={Boolean(updatingStatus)}
              onClick={() => onStatusChange(action.status)}
            >
              {updatingStatus === action.status
                ? 'Updating…'
                : action.label}
            </button>
          ))}
          <button type="button" onClick={() => window.print()}>
            <span className="material-symbols-outlined" aria-hidden="true">
              print
            </span>
            Print quotation
          </button>
        </footer>
      </section>
    </div>
  )
}

function QuotationCard({ quotation, onView }) {
  return (
    <article className="admin-quotation-card">
      <div className="admin-quotation-card-head">
        <div>
          <strong>QT-{quotation.id} · {quotation.quotationNumber}</strong>
          <small>Created {formatQuotationDate(quotation.createdAt)}</small>
          <small>Updated {formatQuotationDate(quotation.updatedAt)}</small>
        </div>
        <span className={quotationStatusClass(quotation.status)}>
          {quotation.status}
        </span>
      </div>
      <h3>{quotation.customer.fullName}</h3>
      <p>{quotation.customer.email}</p>
      <p>{quotation.bookingId ? `Booking BK-${quotation.bookingId}` : 'Not linked to a booking'}</p>
      <div className="admin-quotation-card-equipment">
        <div>
          <strong>{quotation.equipment.name}</strong>
          <small>
            {formatQuotationDate(quotation.rentalStartDate)} –{' '}
            {formatQuotationDate(quotation.rentalEndDate)} ·{' '}
            {quotation.rentalDays}{' '}
            {quotation.rentalDays === 1 ? 'day' : 'days'}
          </small>
          <small>{money(quotation.dailyRate)} daily rate</small>
        </div>
      </div>
      <div className="admin-quotation-card-total">
        <span>Quotation total</span>
        <strong>{money(quotation.totalAmount)}</strong>
      </div>
      <div className="admin-quotation-card-actions">
        <button type="button" onClick={() => onView(quotation)}>
          View quotation
        </button>
        <ViewBookingAction quotation={quotation} />
      </div>
    </article>
  )
}

export default function AdminQuotations() {
  const [quotations, setQuotations] = useState([])
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState(ALL_QUOTATIONS)
  const [viewing, setViewing] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [requestVersion, setRequestVersion] = useState(0)
  const [message, setMessage] = useState('')
  const [updatingStatus, setUpdatingStatus] = useState('')
  const [statusMessage, setStatusMessage] = useState('')
  const [statusMessageType, setStatusMessageType] = useState('success')
  const statusGuard = useRef(false)

  useEffect(() => {
    let active = true

    async function loadQuotations() {
      try {
        const response = await listAdminQuotations()
        if (!Array.isArray(response)) {
          throw new Error('The quotations API returned an invalid response.')
        }

        const records = response.map(mapAdminQuotation)
        if (active) setQuotations(records)
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Quotations could not be loaded.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadQuotations()
    return () => {
      active = false
    }
  }, [requestVersion])

  const pageState = getAdminQuotationsPageState({
    loading,
    error,
    quotations,
  })
  const counts = useMemo(() => countAdminQuotations(quotations), [quotations])
  const filtered = useMemo(
    () => filterAdminQuotations(quotations, status, search),
    [quotations, search, status],
  )
  const showSummary = pageState !== 'loading' && pageState !== 'error'

  function retryLoading() {
    setError('')
    setLoading(true)
    setRequestVersion((version) => version + 1)
  }

  async function changeQuotationStatus(nextStatus) {
    if (!viewing) return
    if (nextStatus === 'Accepted' || nextStatus === 'Rejected') {
      const verb = nextStatus === 'Accepted' ? 'accept' : 'reject'
      const consequence =
        nextStatus === 'Accepted'
          ? 'Accepting it will not create a booking.'
          : 'This action cannot be undone.'
      if (
        !window.confirm(
          `Are you sure you want to ${verb} ${viewing.quotationNumber}? ${consequence}`,
        )
      ) {
        return
      }
    }

    setStatusMessage('')
    const result = await runQuotationActionExclusively(
      statusGuard,
      async () => {
        setUpdatingStatus(nextStatus)
        try {
          const outcome = await updateQuotationStatusAndRefresh({
            quotation: viewing,
            status: nextStatus,
            update: updateAdminQuotationStatus,
            refresh: async (updatedQuotation) => {
              const response = await listAdminQuotations()
              if (!Array.isArray(response)) {
                throw new Error(
                  'The quotations API returned an invalid response.',
                )
              }
              const records = response.map(mapAdminQuotation)
              setQuotations(records)
              setViewing(
                records.find((item) => item.id === updatedQuotation.id) ||
                  updatedQuotation,
              )
            },
          })
          if (!outcome.refreshed) {
            setQuotations((current) => [
              outcome.quotation,
              ...current.filter((item) => item.id !== outcome.quotation.id),
            ])
            setViewing(outcome.quotation)
          }
          setStatusMessageType(outcome.refreshed ? 'success' : 'warning')
          setStatusMessage(
            outcome.refreshed
              ? `${outcome.quotation.quotationNumber} is now ${outcome.quotation.status}.`
              : `${outcome.quotation.quotationNumber} is now ${outcome.quotation.status}, but the list refresh failed: ${outcome.refreshError}`,
          )
        } catch (requestError) {
          setStatusMessageType('error')
          setStatusMessage(
            requestError instanceof Error
              ? requestError.message
              : 'The quotation status could not be updated.',
          )
        } finally {
          setUpdatingStatus('')
        }
      },
    )
    return result.value
  }

  const displayedStatuses = [ALL_QUOTATIONS, ...QUOTATION_STATUSES]

  return (
    <section
      className="admin-quotations-page"
      aria-labelledby="admin-quotations-title"
      aria-busy={loading}
    >
      <div className="admin-quotations-breadcrumb">
        <span>Fleet Operations</span>
        <span>/</span>
        <strong>Commercial Estimates &amp; Quotes</strong>
      </div>

      <header className="admin-quotations-heading">
        <div>
          <p className="admin-quotation-eyebrow">
            Fleet operations · Commercial estimates &amp; quotes
          </p>
          <div className="admin-quotation-title-row">
            <h1 id="admin-quotations-title">Quotations</h1>
          </div>
          <p>Manage all rental quotations in one place.</p>
        </div>
      </header>

      <div className="admin-quotation-section-heading">
        <h2>Saved Quotations</h2>
        <p>Quotations prepared and saved through Booking Details.</p>
      </div>

      <section
        className="admin-quotation-metrics"
        aria-label="Quotation summary"
      >
        <article>
          <span>Total</span>
          <strong>{showSummary ? counts.all : '—'}</strong>
        </article>
        <article>
          <span>Draft</span>
          <strong>{showSummary ? counts.draft : '—'}</strong>
        </article>
        <article>
          <span>Sent</span>
          <strong>{showSummary ? counts.sent : '—'}</strong>
        </article>
        <article>
          <span>Accepted</span>
          <strong>{showSummary ? counts.accepted : '—'}</strong>
        </article>
        <article>
          <span>Rejected</span>
          <strong>{showSummary ? counts.rejected : '—'}</strong>
        </article>
      </section>

      <section
        className="admin-quotation-toolbar"
        aria-label="Search and filter quotations"
      >
        <div
          className="admin-quotation-tabs"
          role="tablist"
          aria-label="Filter quotations by status"
        >
          {displayedStatuses.map((item) => {
            const count =
              item === ALL_QUOTATIONS ? counts.all : counts[item.toLowerCase()]
            return (
              <button
                key={item}
                type="button"
                role="tab"
                aria-selected={status === item}
                className={status === item ? 'is-selected' : ''}
                onClick={() => setStatus(item)}
              >
                {item}
                <span>{showSummary ? count : '—'}</span>
              </button>
            )
          })}
        </div>
        <label className="admin-quotation-search">
          <span className="material-symbols-outlined" aria-hidden="true">
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search quotation, booking, customer, or equipment"
            aria-label="Search quotations"
          />
        </label>
      </section>

      {message && (
        <p
          className="admin-quotation-message is-success"
          role="status"
        >
          {message}
          <button
            type="button"
            onClick={() => setMessage('')}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </p>
      )}

      <section className="admin-quotation-list">
        <header>
          <div>
            <h2>Rental quotations</h2>
            <p>
              {pageState === 'ready'
                ? `Showing ${filtered.length} of ${quotations.length} quotations`
                : pageState === 'loading'
                  ? 'Loading quotations'
                  : pageState === 'error'
                    ? 'Quotations could not be loaded'
                    : 'No quotations recorded'}
            </p>
          </div>
          <button
            type="button"
            onClick={retryLoading}
            disabled={loading}
            aria-label="Refresh quotations"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              refresh
            </span>
            Refresh
          </button>
        </header>

        {pageState === 'loading' && (
          <div className="admin-quotation-state" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">
              progress_activity
            </span>
            <p>Loading quotations…</p>
          </div>
        )}

        {pageState === 'error' && (
          <div className="admin-quotation-state admin-quotation-error" role="alert">
            <p>{error}</p>
            <button type="button" onClick={retryLoading}>
              Retry
            </button>
          </div>
        )}

        {pageState === 'empty' && (
          <div className="admin-quotation-empty">
            <span className="material-symbols-outlined" aria-hidden="true">
              request_quote
            </span>
            <h3>No quotations yet</h3>
            <p>Quotations will appear here when they are available.</p>
          </div>
        )}

        {pageState === 'ready' && (
          <>
            <div className="admin-quotation-table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Quotation ID</th>
                    <th>Booking ID</th>
                    <th>Customer</th>
                    <th>Equipment</th>
                    <th>Rental period</th>
                    <th>Total (₹)</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((quotation) => (
                    <tr key={quotation.id}>
                      <td>
                        <strong>QT-{quotation.id}</strong>
                      </td>
                      <td>
                        <strong>
                          {quotation.bookingId ? `BK-${quotation.bookingId}` : 'Not linked'}
                        </strong>
                      </td>
                      <td>
                        <strong>{quotation.customer.fullName}</strong>
                        <small>{quotation.customer.email}</small>
                      </td>
                      <td>
                        {quotation.equipment.name}
                        <small>{quotation.equipment.category}</small>
                      </td>
                      <td>
                        {formatQuotationDate(quotation.rentalStartDate, {
                          month: 'short',
                          day: 'numeric',
                        })}{' '}
                        –{' '}
                        {formatQuotationDate(quotation.rentalEndDate, {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                        <small>
                          {quotation.rentalDays}{' '}
                          {quotation.rentalDays === 1 ? 'day' : 'days'} ·{' '}
                          {money(quotation.dailyRate)} / day
                        </small>
                      </td>
                      <td>
                        <strong>{money(quotation.totalAmount)}</strong>
                      </td>
                      <td>
                        <span className={quotationStatusClass(quotation.status)}>
                          {quotation.status}
                        </span>
                      </td>
                      <td>
                        <div className="admin-quotation-row-actions">
                          <button
                            type="button"
                            onClick={() => setViewing(quotation)}
                          >
                            View quotation
                          </button>
                          <ViewBookingAction quotation={quotation} />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="admin-quotation-mobile-list">
              {filtered.map((quotation) => (
                <QuotationCard
                  key={quotation.id}
                  quotation={quotation}
                  onView={setViewing}
                />
              ))}
            </div>

            {filtered.length === 0 && (
              <div className="admin-quotation-empty">
                <span className="material-symbols-outlined" aria-hidden="true">
                  search_off
                </span>
                <h3>No matching quotations</h3>
                <p>Try another search or status filter.</p>
              </div>
            )}
          </>
        )}
      </section>

      {viewing && (
        <RentalQuotationDetails
          quotation={viewing}
          onClose={() => setViewing(null)}
          onStatusChange={changeQuotationStatus}
          updatingStatus={updatingStatus}
          statusMessage={statusMessage}
          statusMessageType={statusMessageType}
        />
      )}
      <p className="admin-quotation-disclaimer">
        Quotation information shown here is retrieved from the MECHVO records.
      </p>
    </section>
  )
}
