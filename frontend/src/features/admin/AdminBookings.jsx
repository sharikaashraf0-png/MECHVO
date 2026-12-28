import { useCallback, useEffect, useMemo, useState } from 'react'
import { listBookings, toAdminBookingView, updateBookingStatus } from '../../api/bookings.js'
import { listAdminRentalListings, listRentalRequests, updateRentalRequest } from '../../api/rentalListings.js'
import { createMobilizationFromBooking, listAdminMobilizations, updateMobilizationPlan } from '../../api/adminMobilizations.js'
import { fetchPayments } from '../../api/payments.js'
import { listAdminQuotations } from '../../api/adminQuotations.js'
import {
  getDemoBookingConfirmation,
  hasDemoBookingConfirmation,
} from '../customer/demoPayment.js'
import AdminBookingDocuments from './AdminBookingDocuments.jsx'
import AdminBookingQuotation from './AdminBookingQuotation.jsx'
import { getAdminBookingPermissions } from './adminBookingPermissions.js'
import {
  estimatedDeliveryDateToIso,
  adminWorkflowSections,
  filterAdminBookingRecords,
  formatAdminBookingAmount,
  formatAdminBookingDate,
  formatEstimatedDeliveryDate,
  getAdminPaymentSummary,
  getAdminQuotationTotal,
  getAdminBookingApprovalPresentation,
  getRentalRequestApprovalError,
  getRentalRequestDecisionError,
  getAdminBookingRecords,
  getAdminWorkflowCounts,
  getLatestAdminBookingRecords,
  getAdminRecordNavigation,
  getRequestedAdminBookingId,
  getRequestedAdminRentalRequestId,
  getRentalRequestReviewPanel,
  rentalDays,
  toAdminRentalRequestView,
  toEstimatedDeliveryDateInput,
} from './adminBookingsData.js'
import './AdminBookings.css'

const statusFilters = adminWorkflowSections
const displayStatus = (status) => status[0].toUpperCase() + status.slice(1)

function statusClass(status) { return `admin-booking-status booking-${status.toLowerCase().replaceAll(' ', '-')}` }

function paymentStatusClass(paymentStatus) {
  return `admin-booking-payment-status${paymentStatus.toLowerCase().startsWith('demo completed') ? ' is-demo' : ''}`
}

function RecordActions({ record, onView }) {
  return (
    <div className="admin-booking-record-actions">
      <button className="admin-booking-record-view" type="button" onClick={() => onView(record)}>
        <span className="material-symbols-outlined" aria-hidden="true">visibility</span>
        View
      </button>
    </div>
  )
}

function RentalRecordCard({ record, onView }) {
  const days = rentalDays(record)
  const recordType = record.recordType === 'booking' ? 'Booking' : 'Rental Request'
  return (
    <article className="admin-booking-card">
      <div className="admin-booking-card-top">
        <strong>{record.displayId}</strong>
        <span className="admin-booking-record-type">{recordType}</span>
        <time>{record.createdAt ? formatAdminBookingDate(record.createdAt.slice(0, 10)) : 'Date unavailable'}</time>
        <span className={statusClass(record.status)}>{record.status}</span>
      </div>
      <h3>{record.equipmentName}</h3>
      <p className="admin-booking-customer-name">{record.customer} · {record.customerEmail}</p>
      <div className="admin-booking-card-facts">
        <span><small>Rental dates</small><strong>{formatAdminBookingDate(record.startDate)} – {formatAdminBookingDate(record.endDate)}</strong></span>
        <span><small>Duration</small><strong>{days} {days === 1 ? 'day' : 'days'}</strong></span>
        <span><small>Daily rate</small><strong>{record.dailyRate == null ? 'To be confirmed' : `${formatAdminBookingAmount(record.dailyRate)} / day`}</strong></span>
        <span><small>Quotation total</small><strong>{record.quotationTotal == null ? 'Not quoted' : formatAdminBookingAmount(record.quotationTotal)}</strong></span>
        <span><small>Payment status</small><strong className={paymentStatusClass(record.paymentStatus)}>{record.paymentStatus}</strong></span>
        <span><small>Delivery / job site</small><strong>{record.site}</strong></span>
      </div>
      <RecordActions record={record} onView={onView} />
    </article>
  )
}

function RentalRequestDetails({
  request,
  linkedBooking,
  listing,
  availabilityError,
  onClose,
  onUpdate,
  onQuotationStatusChange,
  onQuotationSaved,
  actionError,
  updating,
}) {
  const days = rentalDays(request)
  const canReview = ['pending', 'in_review'].includes(request.requestStatus)
  const canManageRequestFiles = ['approved', 'quotation_sent'].includes(request.requestStatus)
  const customerInitials = (request.customer || 'Customer').split(/\s+/).map((part) => part[0]).slice(0, 2).join('')
  const [reviewReason, setReviewReason] = useState('')
  const [reviewAttempted, setReviewAttempted] = useState(false)
  const [approvalQuotationError, setApprovalQuotationError] = useState('')
  const [quotationSummary, setQuotationSummary] = useState(null)
  const reviewInfoError = getRentalRequestDecisionError(request, 'Review note')
  const reviewError = reviewAttempted
    ? getRentalRequestDecisionError(request, reviewReason)
    : ''
  const reviewPanel = getRentalRequestReviewPanel(request.requestStatus)
  const progressStep = {
    pending: 1,
    in_review: 1,
    approved: 2,
    quotation_sent: 3,
    confirmed: 4,
  }[request.requestStatus] || 1
  const terminalRequest = ['rejected', 'closed', 'declined', 'cancelled'].includes(request.requestStatus)
  const updateQuotationSummary = useCallback((summary) => {
    setQuotationSummary(summary)
  }, [])

  async function submitReview(nextStatus) {
    setReviewAttempted(true)
    setApprovalQuotationError('')
    if (getRentalRequestDecisionError(request, reviewReason)) return
    if (nextStatus === 'approved') {
      const quotationError = getRentalRequestApprovalError(request, quotationSummary)
      if (quotationError) {
        setApprovalQuotationError(quotationError)
        return
      }
    }
    await onUpdate(request, nextStatus, reviewReason.trim())
  }

  return (
    <div
      className="admin-booking-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="admin-booking-detail-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-rental-request-detail-title"
      >
        <button className="admin-booking-detail-close" type="button" onClick={onClose} aria-label="Close rental request details">×</button>
        <div className="admin-booking-detail-header">
          <p className="admin-booking-eyebrow">Marketplace request review</p>
          <h2 id="admin-rental-request-detail-title">{request.displayId}</h2>
          <span className={statusClass(request.status)}>{request.status}</span>
        </div>
        <ol className="admin-rental-request-progress" aria-label="Rental request progress">
          {['Request received', 'Admin review', 'Quotation', 'Customer confirmation'].map((step, index) => {
            const stepNumber = index + 1
            const stepState = progressStep > stepNumber ? 'is-complete' : progressStep === stepNumber ? 'is-current' : ''
            return <li className={stepState} key={step}>{step}</li>
          })}
        </ol>
        {terminalRequest && (
          <p className="admin-rental-request-terminal" role="status">
            This request is {request.status.toLowerCase()} and cannot proceed to quotation or customer confirmation.
          </p>
        )}

        <div className="admin-rental-request-information">
          <section className="admin-rental-request-section" aria-labelledby="admin-rental-customer-title">
            <header><span className="material-symbols-outlined" aria-hidden="true">person</span><h3 id="admin-rental-customer-title">Customer</h3></header>
            <div className="admin-booking-detail-customer">
              <div className="admin-booking-avatar">{customerInitials}</div>
              <div>
                <strong>{request.customer || 'Customer details unavailable'}</strong>
                <span>{request.customerEmail || 'Email not provided'}</span>
                <small>Phone: {request.customerPhone || 'Not provided'}</small>
                <small>Submitted: {formatAdminBookingDate(request.createdAt?.slice(0, 10))}</small>
              </div>
            </div>
          </section>
          <section className="admin-rental-request-section" aria-labelledby="admin-rental-facts-title">
            <header><span className="material-symbols-outlined" aria-hidden="true">construction</span><h3 id="admin-rental-facts-title">Equipment &amp; rental</h3></header>
            <dl className="admin-booking-detail-facts">
              <div><dt>Equipment</dt><dd>{request.equipmentName || 'Equipment details unavailable'}<small>{[request.category, request.equipment_size].filter(Boolean).join(' · ') || 'Category or size unavailable'}</small></dd></div>
              <div><dt>Rental dates</dt><dd>{formatAdminBookingDate(request.startDate)} – {formatAdminBookingDate(request.endDate)}</dd></div>
              <div><dt>Duration</dt><dd>{days} {days === 1 ? 'day' : 'days'}</dd></div>
              <div><dt>Daily rental price</dt><dd>{request.dailyRate == null ? 'To be confirmed in quotation' : `${formatAdminBookingAmount(request.dailyRate)} / day`}</dd></div>
              <div><dt>Equipment availability</dt><dd>{availabilityError
                ? 'Current fleet availability could not be loaded.'
                : listing
                  ? `${listing.available_stock} available now · ${listing.availability_state.replaceAll('_', ' ')}`
                  : 'Current availability is unavailable.'}<small>Date conflicts are rechecked when the customer confirms.</small></dd></div>
              <div><dt>Estimated request amount</dt><dd>{request.estimatedAmount == null ? 'To be confirmed' : formatAdminBookingAmount(request.estimatedAmount)}</dd></div>
              <div><dt>Delivery / job-site address</dt><dd>{request.site}</dd></div>
              <div className="admin-rental-request-notes"><dt>Customer requirements</dt><dd>{request.notes || 'No requirements provided'}</dd></div>
            </dl>
          </section>
        </div>

        {linkedBooking ? (
          <>
            <p className="admin-booking-linked-record">Booking created after customer confirmation: <strong>{linkedBooking.displayId}</strong></p>
            <AdminBookingDocuments
              bookingId={linkedBooking.id}
              readOnly={!getAdminBookingPermissions(linkedBooking.status).canManageDocuments}
            />
            <AdminBookingQuotation
              booking={linkedBooking}
              readOnly={!getAdminBookingPermissions(linkedBooking.status).canManageQuotation}
              onQuotationSaved={onQuotationSaved}
            />
          </>
        ) : (
          <>
            <section className="admin-rental-request-section admin-rental-documents-section">
              <header><span className="material-symbols-outlined" aria-hidden="true">folder_open</span><h3>Customer documents</h3></header>
              <AdminBookingDocuments rentalRequestId={request.id} readOnly={!canManageRequestFiles} />
              {!canManageRequestFiles && !terminalRequest && <p className="admin-rental-request-hint">Preview and download are available during review. Uploading is enabled after approval.</p>}
            </section>
            {['pending', 'in_review', 'approved', 'quotation_sent'].includes(request.requestStatus) ? (
              <AdminBookingQuotation
                rentalRequest={request}
                onRequestStatusChange={onQuotationStatusChange}
                onRequestQuotationChange={updateQuotationSummary}
                onQuotationSaved={onQuotationSaved}
              />
            ) : (
              <section className="admin-rental-request-section admin-rental-quotation-locked">
                <header><span className="material-symbols-outlined" aria-hidden="true">request_quote</span><h3>Prepare quotation</h3></header>
                <p>This request cannot proceed to quotation in its current status.</p>
              </section>
            )}
          </>
        )}

        {reviewPanel.type === 'awaiting_customer_confirmation' ? (
          <section className="admin-rental-final-review admin-rental-awaiting-customer" aria-labelledby="admin-rental-customer-confirmation-title">
            <header><span className="material-symbols-outlined" aria-hidden="true">hourglass_top</span><h3 id="admin-rental-customer-confirmation-title">Awaiting customer confirmation</h3></header>
            <p className="admin-rental-request-state" role="status">{reviewPanel.message}</p>
            <dl>
              <div><dt>Sent quotation total</dt><dd>{quotationSummary
                ? formatAdminBookingAmount(quotationSummary.totalAmount)
                : 'Loading quotation details…'}</dd></div>
              <div><dt>Estimated delivery date</dt><dd>{quotationSummary
                ? formatEstimatedDeliveryDate(quotationSummary.estimatedDeliveryDate)
                : 'Loading quotation details…'}</dd></div>
            </dl>
            <p>The customer must use <strong>Book Now</strong> to confirm the quotation. No Booking is created until the customer confirms.</p>
          </section>
        ) : (
          <>
            <section className="admin-rental-final-review" aria-labelledby="admin-rental-final-review-title">
              <header><span className="material-symbols-outlined" aria-hidden="true">fact_check</span><h3 id="admin-rental-final-review-title">Final review summary</h3></header>
              <dl>
                <div><dt>Customer</dt><dd>{request.customer} · {request.customerEmail} · {request.customerPhone || 'Phone not provided'}</dd></div>
                <div><dt>Rental</dt><dd>{request.equipmentName} · {[request.category, request.equipment_size].filter(Boolean).join(' · ') || 'Equipment details unavailable'} · {formatAdminBookingDate(request.startDate)} – {formatAdminBookingDate(request.endDate)} · {days} {days === 1 ? 'day' : 'days'}</dd></div>
                <div><dt>Job site &amp; requirements</dt><dd>{request.site} · {request.notes || 'No requirements provided'}</dd></div>
                <div><dt>Quotation</dt><dd>{quotationSummary
                  ? `${quotationSummary.status} · ${formatAdminBookingAmount(quotationSummary.totalAmount)} · Delivery estimate: ${quotationSummary.estimatedDeliveryDate || 'Not set'}`
                  : request.requestStatus === 'approved'
                    ? 'No saved quotation is available.'
                    : 'No draft has been saved yet.'}</dd></div>
              </dl>
              <p>Current equipment availability: {availabilityError
                ? 'Unavailable to display.'
                : listing
                  ? `${listing.available_stock} units available now (${listing.availability_state.replaceAll('_', ' ')}).`
                  : 'Unavailable to display.'} Date conflicts are rechecked when the customer confirms.</p>
              {quotationSummary?.notes && <p><strong>Terms:</strong> {quotationSummary.notes}</p>}
              <p className="admin-rental-request-state">Admin approval changes only this Rental Request. A Booking is created only after the customer confirms with Book Now.</p>
            </section>

            <section className="admin-booking-approval admin-rental-request-decision" aria-labelledby="admin-rental-request-review-title">
              <header>
                <div>
                  <h3 id="admin-rental-request-review-title">Review decision</h3>
                  <p>Provide a note for the customer. Their confirmation remains a separate step.</p>
                </div>
                <span className={statusClass(request.status)}>{request.status}</span>
              </header>
              {canReview ? (
                <>
                  <label className="admin-rental-request-reason">
                    Review reason <span>(required; included in the customer notification)</span>
                    <textarea
                      value={reviewReason}
                      onChange={(event) => setReviewReason(event.target.value)}
                      rows="3"
                      maxLength="1000"
                      disabled={updating}
                      placeholder="Explain the approval decision or why the request cannot proceed."
                    />
                  </label>
                  {reviewAttempted && reviewError && <p className="admin-rental-request-error" role="alert">{reviewError}</p>}
                  {approvalQuotationError && <p className="admin-rental-request-error" role="alert">{approvalQuotationError}</p>}
                  {actionError && <p className="admin-rental-request-error" role="alert">{actionError}</p>}
                  {reviewInfoError && <p className="admin-rental-request-error" role="alert">{reviewInfoError}</p>}
                  <div className="admin-booking-review-actions">
                    <button className="booking-approve" type="button" disabled={updating || Boolean(reviewInfoError) || !reviewReason.trim()} onClick={() => submitReview('approved')}>
                      {updating ? 'Updating…' : 'Approve request'}
                    </button>
                    <button className="booking-reject" type="button" disabled={updating || Boolean(reviewInfoError) || !reviewReason.trim()} onClick={() => submitReview('rejected')}>
                      Reject request
                    </button>
                  </div>
                </>
              ) : (
                <p className="admin-booking-request-state">{reviewPanel.message}</p>
              )}
            </section>
          </>
        )}
      </section>
    </div>
  )
}

function BookingDetails({ booking, mobilization, paymentStatus, demoPaymentConfirmation, onClose, onUpdate, onQuotationSaved, updating, onSaveEstimatedDelivery, savingEstimatedDelivery, scheduleError, scheduleMessage }) {
  const days = rentalDays(booking)
  const amount = Number(booking.totalPrice)
  const approvalPresentation = getAdminBookingApprovalPresentation(booking)
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState(() => toEstimatedDeliveryDateInput(
    mobilization?.scheduled_delivery_at || booking.estimatedDeliveryDate,
  ))

  function update(status) {
    onUpdate(booking, status)
  }

  const permissions = getAdminBookingPermissions(booking.status)
  const canSchedule = permissions.canScheduleDelivery && (Boolean(mobilization)
    || (['Approved', 'Active'].includes(booking.status) && Boolean(booking.deliveryAddress?.trim())))
  return (
    <div
      className="admin-booking-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="admin-booking-detail-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="admin-booking-detail-title"
      >
        <button
          className="admin-booking-detail-close"
          type="button"
          onClick={onClose}
          aria-label="Close booking details"
        >
          ×
        </button>
        <div className="admin-booking-detail-header">
          <p className="admin-booking-eyebrow">Booking Information</p>
          <h2 id="admin-booking-detail-title">#{booking.displayId}</h2>
          <span className={statusClass(booking.status)}>{booking.status}</span>
        </div>
        <div className="admin-booking-detail-customer">
          <div className="admin-booking-avatar">
            {booking.customer.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}
          </div>
          <div>
            <strong>{booking.customer}</strong>
            <span>{booking.customerEmail}</span>
            <small>Contact: {booking.contactPhone || 'Not provided'}</small>
            <small>Request date: {formatAdminBookingDate(booking.bookingDate)}</small>
          </div>
        </div>
        <dl className="admin-booking-detail-facts">
          <div>
            <dt>Equipment requested</dt>
            <dd>
              {booking.equipmentName}
              <small>
                {[booking.equipment.category, booking.equipment.brand, booking.equipment.model]
                  .filter(Boolean)
                  .join(' · ') || 'Equipment details unavailable'}
              </small>
            </dd>
          </div>
          <div>
            <dt>Delivery/job-site address</dt>
            <dd>{booking.site}</dd>
          </div>
          <div>
            <dt>Rental dates</dt>
            <dd>{formatAdminBookingDate(booking.startDate)} – {formatAdminBookingDate(booking.endDate)}</dd>
          </div>
          <div>
            <dt>Rental duration</dt>
            <dd>{days} {days === 1 ? 'day' : 'days'}</dd>
          </div>
          <div>
            <dt>Daily rental price</dt>
            <dd>{formatAdminBookingAmount(booking.dailyRate)}</dd>
          </div>
          <div>
            <dt>Booking amount</dt>
            <dd>{formatAdminBookingAmount(Number.isFinite(amount) ? amount : 0)}</dd>
          </div>
          <div>
            <dt>Customer confirmation</dt>
            <dd>{approvalPresentation.confirmationLabel}</dd>
          </div>
          <div>
            <dt>Payment status</dt>
            <dd>
              <span className={paymentStatusClass(paymentStatus)}>{paymentStatus}</span>
              {paymentStatus.startsWith('DEMO COMPLETED · NOT VERIFIED') && (
                <div className="admin-booking-demo-payment-detail">
                  <strong>Demo amount: {formatAdminBookingAmount(demoPaymentConfirmation?.amount ?? amount)}</strong>
                  <small>Demo transaction — no real money transferred.</small>
                </div>
              )}
            </dd>
          </div>
        </dl>

        <AdminBookingDocuments
          bookingId={booking.id}
          readOnly={!permissions.canManageDocuments}
        />
        <AdminBookingQuotation
          booking={booking}
          readOnly={!permissions.canManageQuotation}
          onQuotationSaved={onQuotationSaved}
        />

        <section className="admin-booking-approval" aria-labelledby="admin-booking-approval-title">
          <header>
            <div>
              <h3 id="admin-booking-approval-title">{approvalPresentation.heading}</h3>
              <p>{approvalPresentation.message}</p>
            </div>
            <span className={statusClass(booking.status)}>{booking.status}</span>
          </header>
          {booking.status === 'Pending' && (
            <div className="admin-booking-review-actions">
              <button
                className="booking-approve"
                type="button"
                disabled={updating}
                onClick={() => update('approved')}
              >
                Approve booking
              </button>
              <button
                className="booking-reject"
                type="button"
                disabled={updating}
                onClick={() => update('rejected')}
              >
                Reject booking
              </button>
            </div>
          )}
          {booking.status === 'Cancellation Requested' && (
            <div className="admin-booking-review-actions">
              <button
                className="booking-approve"
                type="button"
                disabled={updating}
                onClick={() => update('cancelled')}
              >
                Approve cancellation
              </button>
              <button
                className="booking-reject"
                type="button"
                disabled={updating}
                onClick={() => update('approved')}
              >
                Reject cancellation request
              </button>
            </div>
          )}
          {['Approved', 'Active'].includes(booking.status) && (
            <p className="admin-booking-advance-note">
              <a href={`/admin/mobilization?bookingId=${encodeURIComponent(booking.id)}`}>Open this booking&apos;s delivery &amp; return workflow</a>. Actual operational updates remain in the existing Mobilization &amp; Return process.
            </p>
          )}
        </section>

        <section className="admin-booking-estimated-delivery">
          <label htmlFor="admin-estimated-delivery-date">
            Estimated Delivery Date
            <input
              id="admin-estimated-delivery-date"
              type="date"
              value={estimatedDeliveryDate}
              max={booking.endDate}
              onChange={(event) => setEstimatedDeliveryDate(event.target.value)}
              disabled={!canSchedule || savingEstimatedDelivery}
            />
          </label>
          <p>
            Current schedule:{' '}
            <strong>{formatEstimatedDeliveryDate(mobilization?.scheduled_delivery_at || booking.estimatedDeliveryDate)}</strong>
          </p>
          <small>This estimate does not confirm dispatch or delivery.</small>
          {permissions.readOnly && (
            <small role="status">Completed booking; operational actions are read-only.</small>
          )}
          {canSchedule && (
            <button
              type="button"
              disabled={!estimatedDeliveryDate || savingEstimatedDelivery}
              onClick={() => onSaveEstimatedDelivery(booking, estimatedDeliveryDate)}
            >
              {savingEstimatedDelivery ? 'Saving…' : 'Save Estimated Delivery Date'}
            </button>
          )}
          {!canSchedule && !permissions.readOnly && (
            <small>Set an address and approve the booking before scheduling delivery.</small>
          )}
          {scheduleError && <p className="admin-booking-error" role="alert">{scheduleError}</p>}
          {scheduleMessage && <p className="admin-booking-message" role="status">{scheduleMessage}</p>}
        </section>
      </section>
    </div>
  )
}

export default function AdminBookings() {
  const [bookings, setBookings] = useState([])
  const [rentalRequests, setRentalRequests] = useState([])
  const [mobilizations, setMobilizations] = useState([])
  const [payments, setPayments] = useState([])
  const [paymentDataAvailable, setPaymentDataAvailable] = useState(false)
  const [paymentError, setPaymentError] = useState('')
  const [quotations, setQuotations] = useState([])
  const [quotationError, setQuotationError] = useState('')
  const [rentalListings, setRentalListings] = useState([])
  const [availabilityError, setAvailabilityError] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('New Requests')
  const [selectedId, setSelectedId] = useState(() => getRequestedAdminBookingId(window.location.search))
  const [selectedRequestId, setSelectedRequestId] = useState(
    () => getRequestedAdminRentalRequestId(window.location.search),
  )
  const [message, setMessage] = useState('')
  const [updatingId, setUpdatingId] = useState(null)
  const [requestActionError, setRequestActionError] = useState('')
  const [savingEstimatedDeliveryId, setSavingEstimatedDeliveryId] = useState(null)
  const [scheduleError, setScheduleError] = useState('')
  const [scheduleMessage, setScheduleMessage] = useState('')

  const loadRecords = useCallback(async (isActive = () => true) => {
    setLoading(true)
    setError('')
    try {
      const [requiredRecords, paymentResult, quotationResult] = await Promise.all([
        Promise.all([
          listBookings(),
          listAdminMobilizations(),
          listRentalRequests(),
          listAdminRentalListings().then(
            (listings) => ({ listings }),
            () => ({ listings: null }),
          ),
        ]),
        fetchPayments().then((records) => ({ records }), (loadError) => ({ error: loadError })),
        listAdminQuotations().then((records) => ({ records }), (loadError) => ({ error: loadError })),
      ])
      if (isActive()) {
        const [records, mobilizationRecords, requestRecords, listingResult] = requiredRecords
        setBookings(records.map((record) => {
            const booking = toAdminBookingView(record)
            return {
              ...booking,
              createdAt: record.created_at || null,
              estimatedAmount: booking.totalPrice,
            }
          }))
        setMobilizations(mobilizationRecords)
        setRentalRequests(requestRecords)
        setRentalListings(listingResult.listings || [])
        setAvailabilityError(!listingResult.listings)
        setPaymentDataAvailable(Boolean(paymentResult.records))
        setPayments(paymentResult.records || [])
        setPaymentError(paymentResult.error?.message || '')
        setQuotations(quotationResult.records || [])
        setQuotationError(quotationResult.error?.message || '')
      }
    } catch (loadError) {
      if (isActive()) setError(loadError.message || 'Bookings could not be loaded.')
    } finally {
      if (isActive()) setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.resolve().then(() => loadRecords(() => active))
    return () => { active = false }
  }, [loadRecords])

  const updateQuotationRecord = useCallback((record) => {
    setQuotations((current) => [
      record,
      ...current.filter((quotation) => Number(quotation.id) !== Number(record.id)),
    ])
  }, [])

  const requestViews = useMemo(() => rentalRequests.map(toAdminRentalRequestView), [rentalRequests])
  const allRecords = useMemo(() => getAdminBookingRecords(bookings, rentalRequests).map((record) => ({
    ...record,
    quotationTotal: getAdminQuotationTotal(record, quotations),
    paymentStatus: getAdminPaymentSummary(
      record,
      payments,
      paymentDataAvailable,
      record.recordType === 'booking' && hasDemoBookingConfirmation(record.id),
    ),
  })), [bookings, rentalRequests, quotations, payments, paymentDataAvailable])
  const workflowCounts = useMemo(
    () => getAdminWorkflowCounts(allRecords, payments, mobilizations, paymentDataAvailable),
    [allRecords, payments, mobilizations, paymentDataAvailable],
  )
  const matchingRecords = useMemo(
    () => filterAdminBookingRecords(allRecords, filter, query, payments, mobilizations, paymentDataAvailable),
    [allRecords, filter, query, payments, mobilizations, paymentDataAvailable],
  )
  const visibleRecords = useMemo(
    () => filter === 'All'
      ? getLatestAdminBookingRecords(allRecords, filter, query, payments, mobilizations, paymentDataAvailable)
      : matchingRecords,
    [allRecords, filter, query, matchingRecords, payments, mobilizations, paymentDataAvailable],
  )
  const selectedBooking = bookings.find((booking) => booking.id === selectedId)
  const selectedRequest = requestViews.find((request) => request.id === selectedRequestId)
  const linkedRequestBooking = selectedRequest
    ? bookings.find((booking) => Number(booking.rentalRequestId) === Number(selectedRequest.id))
    : null
  const selectedRequestListing = selectedRequest
    ? rentalListings.find((listing) => Number(listing.id) === Number(selectedRequest.rental_listing_id))
    : null
  const selectedMobilization = mobilizations.find((item) => Number(item.booking_id) === Number(selectedId))

  function openRecord(record) {
    setRequestActionError('')
    const navigation = getAdminRecordNavigation(record)
    if (navigation.type === 'booking-details') {
      setSelectedRequestId(null)
      setSelectedId(navigation.bookingId)
      return
    }
    setSelectedId(null)
    setSelectedRequestId(navigation.requestId)
  }

  function closeDetails() {
    setRequestActionError('')
    setSelectedId(null)
    setSelectedRequestId(null)
  }

  async function changeRentalRequestStatus(request, nextStatus, reason) {
    setUpdatingId(`request-${request.id}`)
    setRequestActionError('')
    setMessage('')
    try {
      const updated = await updateRentalRequest(request.id, nextStatus, reason)
      setRentalRequests((current) => current.map((item) => item.id === updated.id ? updated : item))
      setMessage(`Request RR-${updated.id}: ${nextStatus === 'approved' ? 'approved; the customer was notified.' : 'rejected; the customer was notified.'}`)
      return true
    } catch (updateError) {
      setRequestActionError(updateError.message || 'Rental request status could not be updated.')
      return false
    } finally {
      setUpdatingId(null)
    }
  }

  function updateRentalRequestQuotationStatus(quotation) {
    if (!quotation.rental_request_status) return
    setRentalRequests((current) => current.map((request) => (
      Number(request.id) === Number(quotation.rental_request_id)
        ? { ...request, status: quotation.rental_request_status }
        : request
    )))
  }

  async function changeBookingStatus(booking, nextStatus) {
    setUpdatingId(booking.id)
    setError('')
    setMessage('')
    try {
      const updatedRecord = await updateBookingStatus(booking.id, nextStatus)
      const updatedBooking = toAdminBookingView(updatedRecord)
      setBookings((current) => current.map((item) => item.id === booking.id
        ? {
          ...updatedBooking,
          createdAt: updatedRecord.created_at || item.createdAt,
          estimatedAmount: updatedBooking.totalPrice,
        }
        : item))
      const feedback = booking.status === 'Cancellation Requested'
        ? nextStatus === 'cancelled'
          ? 'Cancellation approved; the booking is cancelled.'
          : 'Cancellation request declined; the booking remains approved.'
        : `Status updated to ${displayStatus(nextStatus)}.`
      setMessage(`${updatedBooking.displayId}: ${feedback}`)
    } catch (updateError) {
      setError(updateError.message || 'Booking status could not be updated.')
    } finally {
      setUpdatingId(null)
    }
  }

  async function saveEstimatedDelivery(booking, dateValue) {
    const scheduledDeliveryAt = estimatedDeliveryDateToIso(dateValue)
    if (!scheduledDeliveryAt || savingEstimatedDeliveryId !== null) return
    setSavingEstimatedDeliveryId(booking.id)
    setScheduleError('')
    setScheduleMessage('')
    try {
      const updatedMobilization = selectedMobilization
        ? await updateMobilizationPlan(selectedMobilization.id, { scheduled_delivery_at: scheduledDeliveryAt })
        : await createMobilizationFromBooking(booking.id, { scheduled_delivery_at: scheduledDeliveryAt })
      setMobilizations((current) => [
        updatedMobilization,
        ...current.filter((item) => Number(item.booking_id) !== Number(booking.id)),
      ])
      setScheduleMessage(`${booking.displayId}: estimated delivery date saved.`)
      return updatedMobilization
    } catch (saveError) {
      setScheduleError(saveError.message || 'Estimated delivery date could not be saved.')
    } finally {
      setSavingEstimatedDeliveryId(null)
    }
  }

  return (
    <section className="admin-bookings-page" aria-labelledby="admin-bookings-title">
      <div className="admin-bookings-breadcrumb">
        <span>Fleet Operations</span><span>/</span><strong>Dispatch &amp; Reservations</strong>
        <span className="admin-bookings-live"><i />Live booking data</span>
      </div>
      <header className="admin-bookings-heading">
        <div>
          <p className="admin-booking-eyebrow">Fleet operations · Dispatch &amp; reservations</p>
          <h1 id="admin-bookings-title">Booking Management</h1>
          <p>Review customer bookings and rental requests saved in MECHVO.</p>
        </div>
        <div className="admin-bookings-heading-actions">
          <button type="button" onClick={() => loadRecords()} disabled={loading}>
            <span className="material-symbols-outlined" aria-hidden="true">refresh</span>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
          <a href="/admin/equipment"><span className="material-symbols-outlined" aria-hidden="true">precision_manufacturing</span>View Equipment</a>
        </div>
      </header>

      <section className="admin-booking-summary" aria-label="Rental record summary">
        <article><span>New Requests</span><strong>{workflowCounts['New Requests']}</strong><small>Admin review or quotation</small></article>
        <article><span>Awaiting Customer</span><strong>{workflowCounts['Awaiting Customer Confirmation']}</strong><small>Quotation sent</small></article>
        <article><span>Awaiting Payment</span><strong>{workflowCounts['Awaiting Payment']}</strong><small>Admin-approved bookings</small></article>
        <article><span>Delivery &amp; Returns</span><strong>{workflowCounts['Delivery & Active Rentals'] + workflowCounts['Returns & Completed']}</strong><small>Operational progress</small></article>
      </section>

      <section className="admin-booking-filters" aria-label="Search and filter rental records">
        <div className="admin-booking-tabs" role="tablist" aria-label="Filter by rental workflow stage">
          {statusFilters.map((item) => {
            const count = item === 'All' ? allRecords.length : workflowCounts[item]
            return (
              <button
                type="button"
                key={item}
                role="tab"
                aria-selected={filter === item}
                className={filter === item ? 'is-current' : ''}
                onClick={() => setFilter(item)}
              >
                {item}<span>{count}</span>
              </button>
            )
          })}
        </div>
        <label className="admin-booking-search">
          <span className="material-symbols-outlined" aria-hidden="true">search</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search BK/RR ID, customer, or equipment..."
            aria-label="Search rental records"
          />
        </label>
      </section>

      {message && <p className="admin-booking-message" role="status">{message}<button type="button" onClick={() => setMessage('')} aria-label="Dismiss message">×</button></p>}
      {error && <p className="admin-booking-error" role="alert">{error}</p>}
      {paymentError && <p className="admin-booking-error" role="alert">Payment status could not be loaded: {paymentError}</p>}
      {quotationError && <p className="admin-booking-error" role="alert">Quotation totals could not be loaded: {quotationError}</p>}
      {loading && <p className="admin-bookings-state" role="status">Loading bookings…</p>}
      {!loading && !error && (
        <section className="admin-booking-directory">
          <div className="admin-booking-directory-head">
            <div>
              <h2>Bookings &amp; Rental Requests</h2>
              <p>{filter === 'All' ? `Showing ${visibleRecords.length} latest of ${matchingRecords.length} matching records` : `Showing all ${matchingRecords.length} matching records`}</p>
            </div>
            <span className="admin-booking-live-tag">Connected to MECHVO API</span>
          </div>
          <div className="admin-booking-table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Type</th><th>ID &amp; submitted</th><th>Customer</th><th>Equipment</th>
                  <th>Rental dates</th><th>Delivery location</th><th>Quotation total</th><th>Booking status</th><th>Payment status</th><th>View</th>
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((record) => {
                  const recordType = record.recordType === 'booking' ? 'Booking' : 'Rental Request'
                  return (
                    <tr key={`${record.recordType}-${record.id}`}>
                      <td><span className="admin-booking-record-type">{recordType}</span></td>
                      <td><strong>{record.displayId}</strong><small>{record.createdAt ? formatAdminBookingDate(record.createdAt.slice(0, 10)) : 'Date unavailable'}</small></td>
                      <td>{record.customer}<small>{record.customerEmail}</small></td>
                      <td>{record.equipmentName}</td>
                      <td>{formatAdminBookingDate(record.startDate)} – {formatAdminBookingDate(record.endDate)}</td>
                      <td>{record.site}</td>
                      <td><strong>{record.quotationTotal == null ? 'Not quoted' : formatAdminBookingAmount(record.quotationTotal)}</strong></td>
                      <td><span className={statusClass(record.status)}>{record.status}</span></td>
                      <td><span className={paymentStatusClass(record.paymentStatus)}>{record.paymentStatus}</span></td>
                      <td><RecordActions record={record} onView={openRecord} /></td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <div className="admin-booking-mobile-list">
            {visibleRecords.map((record) => (
              <RentalRecordCard key={`${record.recordType}-${record.id}`} record={record} onView={openRecord} />
            ))}
          </div>
          {visibleRecords.length === 0 && (
            <div className="admin-bookings-empty">
              <span className="material-symbols-outlined" aria-hidden="true">event_busy</span>
              <h3>No matching rental records</h3>
              <p>{allRecords.length ? 'Try a different search or status filter.' : 'Customer bookings and rental requests will appear here after submission.'}</p>
            </div>
          )}
        </section>
      )}
      {selectedBooking && (
        <BookingDetails
          key={selectedBooking.id}
          booking={selectedBooking}
          mobilization={selectedMobilization}
          paymentStatus={getAdminPaymentSummary(
            selectedBooking,
            payments,
            paymentDataAvailable,
            hasDemoBookingConfirmation(selectedBooking.id),
          )}
          demoPaymentConfirmation={getDemoBookingConfirmation(selectedBooking.id)}
          onQuotationSaved={updateQuotationRecord}
          updating={updatingId === selectedBooking.id}
          onClose={closeDetails}
          onUpdate={changeBookingStatus}
          onSaveEstimatedDelivery={saveEstimatedDelivery}
          savingEstimatedDelivery={savingEstimatedDeliveryId === selectedBooking.id}
          scheduleError={scheduleError}
          scheduleMessage={scheduleMessage}
        />
      )}
      {selectedRequest && (
        <RentalRequestDetails
          key={selectedRequest.id}
          request={selectedRequest}
          linkedBooking={linkedRequestBooking}
          listing={selectedRequestListing}
          availabilityError={availabilityError}
          onClose={closeDetails}
          onUpdate={changeRentalRequestStatus}
          onQuotationStatusChange={updateRentalRequestQuotationStatus}
          onQuotationSaved={updateQuotationRecord}
          actionError={requestActionError}
          updating={updatingId === `request-${selectedRequest.id}`}
        />
      )}
    </section>
  )
}
