import { useEffect, useState } from 'react'
import {
  isDeliveryAddressLockedError,
  listBookings,
  confirmBooking,
  toBookingView,
  updateBookingDeliveryAddress,
} from '../../api/bookings.js'
import { confirmCustomerRentalRequest, listCustomerRentalRequests } from '../../api/rentalListings.js'
import { listCustomerMobilizations } from '../../api/customerMobilizations.js'
import { fetchPayments } from '../../api/payments.js'
import { formatBookingDate, getBookingDuration } from './bookingsData.js'
import { formatEstimatedDeliveryDate, formatMyBookingAmount, getMyBookingDeliveryAddress, hasSavedBookingDeliveryAddress } from './bookingDisplayUtils.js'
import {
  getBookingPaymentAction,
  getBookingPaymentStatus,
  shouldShowBookingAmountDue,
} from '../payments/paymentBalances.js'
import { getBookingTrackingTimeline, shouldShowBookingTracking } from './bookingTracking.js'
import { getDemoBookingConfirmation } from './demoPayment.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import CustomerBookingDocuments from './CustomerBookingDocuments.jsx'
import CustomerBookingQuotation from './CustomerBookingQuotation.jsx'
import './MyBookings.css'

function formatTrackingDate(value) {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(date)
}

function BookingTrackingTimeline({ booking, mobilization, loadError }) {
  const { stages, statusLabel, message } = getBookingTrackingTimeline(booking.status, mobilization, booking)

  return (
    <section className="booking-detail-panel booking-tracking-panel" aria-labelledby="booking-tracking-title">
      <div className="booking-tracking-heading">
        <h2 id="booking-tracking-title">Equipment Tracking</h2>
      </div>
      {loadError ? <p className="booking-tracking-message" role="alert">{loadError}</p> : message && <p className="booking-tracking-message" role="status">{message}</p>}
      {statusLabel && <p className="booking-tracking-status" role="status">Saved mobilization status: <strong>{statusLabel}</strong></p>}
      {stages.length > 0 ? (
        <ol className="booking-tracking-timeline">
          {stages.map((stage) => (
            <li className={`booking-tracking-stage is-${stage.state}`} key={stage.key}>
              <span className="booking-tracking-marker material-symbols-outlined" aria-hidden="true">
                {stage.state === 'complete' ? 'check_circle' : stage.state === 'current' ? 'radio_button_checked' : stage.state === 'unrecorded' ? 'remove_circle_outline' : 'radio_button_unchecked'}
              </span>
              <div className="booking-tracking-stage-copy">
                <strong>{stage.label}</strong>
                {stage.date && <time dateTime={stage.date}>{stage.planned ? 'Planned · ' : ''}{formatTrackingDate(stage.date)}</time>}
                {stage.detail && <small>{stage.detail}</small>}
                {!stage.date && stage.state === 'complete' && <small>Recorded; date not available.</small>}
              </div>
            </li>
          ))}
        </ol>
      ) : null}
    </section>
  )
}

function CustomerRentalRequestDetails({ request, onConfirm, confirming, error }) {
  const duration = Math.max(0, Math.round((new Date(`${request.end_date}T12:00:00`) - new Date(`${request.start_date}T12:00:00`)) / 86400000))
  const statusLabel = request.status === 'quotation_sent'
    ? 'Quotation Sent'
    : request.status === 'in_review'
      ? 'In Review'
      : request.status[0].toUpperCase() + request.status.slice(1)

  return (
    <article className="booking-detail-page">
      <a className="booking-detail-back" href="/customer/my-bookings">← Back to My Bookings</a>
      <header className="booking-detail-header">
        <div>
          <span className="my-bookings-eyebrow">Equipment Request</span>
          <h1>{request.equipment_name}</h1>
          <p>Request RR-{request.id}</p>
        </div>
        <span className={`my-booking-status status-${request.status}`}>{statusLabel}</span>
      </header>
      <section className="booking-detail-panel">
        <h2>Request Details</h2>
        <div className="booking-detail-facts">
          <div><span>Equipment type</span><strong>{request.equipment_name}</strong></div>
          <div><span>Rental Window</span><strong>{formatBookingDate(request.start_date)} – {formatBookingDate(request.end_date)}</strong></div>
          <div><span>Duration</span><strong>{duration} {duration === 1 ? 'day' : 'days'}</strong></div>
          <div><span>Delivery Address</span><strong>{request.delivery_address || 'Not provided'}</strong></div>
          <div><span>Requirements / Notes</span><strong>{request.notes || 'None provided'}</strong></div>
        </div>
      </section>
      <CustomerBookingDocuments rentalRequestId={request.id} />
      <CustomerBookingQuotation
        rentalRequestId={request.id}
        rentalRequest={request}
        onBookNow={() => onConfirm(request)}
        confirming={confirming}
      />
      {error && <p className="booking-api-error" role="alert">{error}</p>}
    </article>
  )
}

export default function BookingDetails({ bookingId }) {
  const [booking, setBooking] = useState(null)
  const [rentalRequest, setRentalRequest] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [savingAddress, setSavingAddress] = useState(false)
  const [addressError, setAddressError] = useState('')
  const [addressSuccess, setAddressSuccess] = useState('')
  const [addressLocked, setAddressLocked] = useState(false)
  const [addressLockCheckError, setAddressLockCheckError] = useState('')
  const [editingAddress, setEditingAddress] = useState(false)
  const [paymentAction, setPaymentAction] = useState(null)
  const [paymentStatus, setPaymentStatus] = useState('Payment status unavailable')
  const [paymentStatusError, setPaymentStatusError] = useState('')
  const [trackingMobilization, setTrackingMobilization] = useState(null)
  const [trackingLoadError, setTrackingLoadError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [confirmationError, setConfirmationError] = useState('')
  const [confirmationMessage, setConfirmationMessage] = useState('')

  async function confirmApprovedBooking() {
    if (confirming || !booking) return
    setConfirming(true)
    setConfirmationError('')
    setConfirmationMessage('')
    try {
      const confirmed = await confirmBooking(booking.id)
      setBooking(toBookingView(confirmed))
      setConfirmationMessage('Booking confirmed. You can continue to the quotation and payment options.')
      try {
        const payments = await fetchPayments()
        setPaymentAction(getBookingPaymentAction(confirmed, payments))
        setPaymentStatus(getBookingPaymentStatus(confirmed, payments))
        setPaymentStatusError('')
      } catch (paymentError) {
        setPaymentAction(null)
        setPaymentStatus(getBookingPaymentStatus(confirmed, [], false))
        setPaymentStatusError(paymentError.message || 'Payment status could not be loaded.')
      }
    } catch (requestError) {
      setConfirmationError(requestError.message || 'Booking confirmation could not be saved.')
    } finally {
      setConfirming(false)
    }
  }

  async function confirmApprovedRequest(request) {
    if (confirming) return
    setConfirming(true)
    setConfirmationError('')
    try {
      const created = await confirmCustomerRentalRequest(request.id)
      window.location.assign(`/customer/my-bookings/${created.id}`)
    } catch (requestError) {
      setConfirmationError(requestError.message || 'Booking confirmation could not be saved.')
    } finally {
      setConfirming(false)
    }
  }
  useEffect(() => {
    let active = true
    async function load() {
      try {
        const requestMatch = String(bookingId).match(/^request-(\d+)$/)
        if (requestMatch) {
          const requests = await listCustomerRentalRequests()
          const record = requests.find((item) => String(item.id) === requestMatch[1])
          if (active && record) setRentalRequest(record)
          else if (active) setError('This request is not available in your account.')
          return
        }
        const [bookingResult, mobilizationResult, paymentResult] = await Promise.allSettled([
          listBookings(),
          listCustomerMobilizations(),
          fetchPayments(),
        ])
        if (bookingResult.status === 'rejected') throw bookingResult.reason
        const records = bookingResult.value
        const record = records.find((item) => String(item.id) === String(bookingId))
        if (active && record) {
          const bookingView = toBookingView(record)
          setBooking(bookingView)
          setPaymentAction(paymentResult.status === 'fulfilled' ? getBookingPaymentAction(record, paymentResult.value) : null)
          setPaymentStatus(getBookingPaymentStatus(
            record,
            paymentResult.status === 'fulfilled' ? paymentResult.value : [],
            paymentResult.status === 'fulfilled',
          ))
          setPaymentStatusError(paymentResult.status === 'rejected'
            ? paymentResult.reason?.message || 'Payment status could not be loaded.'
            : '')
          setDeliveryAddress(bookingView.deliveryAddress)
          setEditingAddress(false)
          const matchingMobilization = mobilizationResult.status === 'fulfilled'
            ? mobilizationResult.value.find(
              (item) => item.booking.booking_number === bookingView.bookingCode,
            )
            : null
          setTrackingMobilization(matchingMobilization)
          setTrackingLoadError(mobilizationResult.status === 'rejected' ? 'Delivery tracking could not be loaded.' : '')
          setAddressLocked(Boolean(matchingMobilization))
          setAddressLockCheckError(
            mobilizationResult.status === 'rejected'
              ? 'We could not verify whether mobilization has started. The server will confirm whether this booking can still be edited.'
              : '',
          )
          setAddressError('')
          setAddressSuccess('')
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Booking details could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [bookingId])

  if (loading) return <section className="booking-detail-empty" role="status"><p>Loading booking details…</p></section>
  if (error) return <section className="booking-detail-empty"><h1>Booking details unavailable</h1><p role="alert">{error}</p><a href="/customer/my-bookings">← Back to My Bookings</a></section>
  if (!booking && rentalRequest) return <CustomerRentalRequestDetails request={rentalRequest} onConfirm={confirmApprovedRequest} confirming={confirming} error={confirmationError} />
  if (!booking) {
    return <section className="booking-detail-empty"><h1>Booking not found</h1><p>This booking is not available in your account.</p><a href="/customer/my-bookings">← Back to My Bookings</a></section>
  }

  const duration = getBookingDuration(booking)
  const hasSavedAddress = hasSavedBookingDeliveryAddress(booking)
  const demoConfirmation = getDemoBookingConfirmation(booking.id)
  const demoPaymentCompleted = Boolean(demoConfirmation)
    && ['approved', 'active', 'completed'].includes(booking.status)
    && (!booking.customerConfirmationRequired || Boolean(booking.customerConfirmedAt))
    && !paymentAction?.paymentComplete
  const demoPaymentAmount = demoConfirmation?.amount
    ?? paymentAction?.remainingBalance
    ?? booking.totalPrice
  const showTracking = shouldShowBookingTracking(booking, paymentAction, demoPaymentCompleted)

  async function refreshAfterQuotationAcceptance() {
    try {
      const [records, payments] = await Promise.all([listBookings(), fetchPayments()])
      const record = records.find((item) => String(item.id) === String(bookingId))
      if (record) {
        setBooking(toBookingView(record))
        setPaymentAction(getBookingPaymentAction(record, payments))
        setPaymentStatus(getBookingPaymentStatus(record, payments))
        setPaymentStatusError('')
      }
    } catch (refreshError) {
      setPaymentStatus(getBookingPaymentStatus(booking, [], false))
      setPaymentStatusError(refreshError.message || 'Payment status could not be refreshed.')
    }
  }

  async function saveDeliveryAddress(event) {
    event.preventDefault()
    if (savingAddress || addressLocked) return

    const trimmedAddress = deliveryAddress.trim()
    if (!trimmedAddress) {
      setAddressError('Enter a delivery or job site address before saving.')
      setAddressSuccess('')
      return
    }
    if (trimmedAddress.length > 2000) {
      setAddressError('The delivery address must be 2000 characters or fewer.')
      setAddressSuccess('')
      return
    }

    setSavingAddress(true)
    setAddressError('')
    setAddressSuccess('')
    try {
      const updatedRecord = await updateBookingDeliveryAddress(booking.id, trimmedAddress)
      const updatedBooking = toBookingView(updatedRecord)
      setBooking(updatedBooking)
      setDeliveryAddress(updatedBooking.deliveryAddress)
      setEditingAddress(false)
      setAddressLockCheckError('')
      setAddressSuccess('Delivery address saved for this booking.')
    } catch (saveError) {
      if (isDeliveryAddressLockedError(saveError)) {
        setAddressLocked(true)
        setAddressLockCheckError('')
        setAddressError('This address can no longer be changed because a mobilization has been created for this booking.')
      } else {
        setAddressError(saveError.message || 'The delivery address could not be saved.')
      }
    } finally {
      setSavingAddress(false)
    }
  }

  return (
    <article className="booking-detail-page">
      <a className="booking-detail-back" href="/customer/my-bookings">← Back to My Bookings</a>
      <header className="booking-detail-header"><div><span className="my-bookings-eyebrow">Fleet Reservation Details</span><h1>{booking.equipment.name}</h1><p>Booking #{booking.bookingCode}</p></div><span className={`my-booking-status status-${booking.status}`}>{booking.statusLabel}</span></header>

      <div className="booking-detail-grid">
        <div className="booking-detail-main">
          <div className="booking-detail-image"><EquipmentImage src={booking.equipment.image} alt={booking.equipment.name} /><span>{booking.equipment.category} · {booking.equipment.code}</span></div>
          <section className="booking-detail-panel"><h2>Rental Reservation</h2><div className="booking-detail-facts">
            <div><span>Rental Window</span><strong>{formatBookingDate(booking.startDate)} – {formatBookingDate(booking.endDate)}</strong></div>
            <div><span>Total Duration</span><strong>{duration} {duration === 1 ? 'day' : 'days'}</strong></div>
            <div><span>Delivery Address</span><strong>{getMyBookingDeliveryAddress(booking)}</strong></div>
            <div><span>Estimated Delivery Date</span><strong>{formatEstimatedDeliveryDate(booking.estimatedDeliveryDate || trackingMobilization?.scheduled_delivery_at)}</strong></div>
            <div><span>Booking Submitted</span><strong>{formatBookingDate(booking.bookedOn)}</strong></div>
          </div></section>
          <CustomerBookingDocuments bookingId={booking.id} rentalRequestId={booking.rentalRequestId} />
          {showTracking && <BookingTrackingTimeline booking={booking} mobilization={trackingMobilization} loadError={trackingLoadError} />}
          {hasSavedAddress && !editingAddress && !addressLocked && <button className="booking-address-edit-button" type="button" onClick={() => setEditingAddress(true)}>Update Address</button>}
          {(!hasSavedAddress || editingAddress) && <section className="booking-detail-panel booking-delivery-address-panel" aria-labelledby="booking-delivery-address-title">
            <h2 id="booking-delivery-address-title">Delivery Address / Job Site Address</h2>
            <p>This address is saved for this booking only. Your profile address is not copied here.</p>
            <form onSubmit={saveDeliveryAddress}>
              <label htmlFor="booking-delivery-address">Delivery / job site address</label>
              <textarea
                id="booking-delivery-address"
                value={deliveryAddress}
                onChange={(event) => {
                  setDeliveryAddress(event.target.value)
                  setAddressError('')
                  setAddressSuccess('')
                }}
                maxLength={2000}
                rows={4}
                placeholder="Enter the delivery destination for this rental"
                disabled={addressLocked || savingAddress}
                aria-describedby="booking-delivery-address-help"
              />
              <small id="booking-delivery-address-help">
                Provide the complete site address and any location details needed for delivery.
              </small>
              {addressLockCheckError && <p className="booking-address-locked" role="status">{addressLockCheckError}</p>}
              {addressError && <p className="booking-address-error" role="alert">{addressError}</p>}
              {addressSuccess && <p className="booking-address-success" role="status">{addressSuccess}</p>}
              {addressLocked ? (
                <p className="booking-address-locked" role="status">
                  This booking’s delivery address is locked because mobilization has already been created.
                </p>
              ) : (
                <button type="submit" disabled={savingAddress}>
                  {savingAddress ? 'Saving address…' : booking.deliveryAddress ? 'Update Address' : 'Save Address'}
                </button>
              )}
            </form>
          </section>}
          <section className="booking-detail-panel"><h2>Machine Specifications</h2>{booking.equipment.specs.length ? <div className="booking-detail-specs">
            {booking.equipment.specs.map(([icon, label]) => <div key={label}><span className="material-symbols-outlined" aria-hidden="true">{icon}</span><strong>{label}</strong></div>)}
          </div> : <p className="booking-detail-note">Specifications are not provided by the equipment API.</p>}<p className="booking-detail-note"><span className="material-symbols-outlined" aria-hidden="true">info</span>{booking.note}</p></section>
        </div>

        <aside className="booking-detail-panel booking-billing-panel">
          <h2>Rate &amp; Billing Breakdown</h2>
          <CustomerBookingQuotation bookingId={booking.id} onAccepted={refreshAfterQuotationAcceptance} />
          {booking.status === 'pending' && <p className="booking-approval-waiting" role="status">Waiting for admin approval. Payment will be available after your booking is approved.</p>}
          {booking.status === 'approved' && booking.customerConfirmationRequired && !booking.customerConfirmedAt && <div className="booking-confirmation-block"><p>Admin approved this request. Confirm availability before continuing to payment.</p><button type="button" className="booking-pay-now-button" onClick={confirmApprovedBooking} disabled={confirming}>{confirming ? 'Checking availability…' : 'Book Now'}</button></div>}
          {confirmationMessage && <p className="booking-action-success" role="status">{confirmationMessage}</p>}
          {confirmationError && <p className="booking-api-error" role="alert">{confirmationError}</p>}
          <div className="booking-billing-line"><span>Daily Rental Rate</span><strong>{formatMyBookingAmount(booking.equipment.price)} / day</strong></div>
          <div className="booking-billing-line"><span>Rental Duration</span><strong>{duration} {duration === 1 ? 'day' : 'days'}</strong></div>
          <div className="booking-billing-total"><span>Total Rental Price</span><strong>{formatMyBookingAmount(booking.totalPrice)}</strong><small>{demoPaymentCompleted ? 'PAYMENT COMPLETED · DEMO' : paymentStatus}</small></div>
          {paymentStatusError && <p className="booking-api-error" role="alert">Payment status unavailable: {paymentStatusError}</p>}
          {demoPaymentCompleted ? (
            <p className="booking-payment-completed" role="status">
              <strong>PAYMENT COMPLETED · DEMO</strong>
              <span className="demo-payment-amount">Demo amount: {formatMyBookingAmount(demoPaymentAmount)}</span>
              <span className="demo-payment-disclosure">Demo transaction — no real money transferred.</span>
            </p>
          ) : paymentAction?.paymentComplete ? (
            <p className="booking-payment-completed" role="status">Payment completed</p>
          ) : paymentAction?.eligible && (
            <a className="booking-pay-now-button" href={`/customer/payments?bookingId=${encodeURIComponent(booking.id)}`}>
              Pay Now · {formatMyBookingAmount(paymentAction.remainingBalance)}
            </a>
          )}
          {shouldShowBookingAmountDue(booking, paymentAction, demoPaymentCompleted) && (
            <div className="booking-amount-due">
              <span>Amount Due</span>
              <strong>{formatMyBookingAmount(paymentAction.remainingBalance)}</strong>
            </div>
          )}
          {paymentAction?.hasPendingPayment && <p className="booking-payment-pending" role="status">A payment record is awaiting verification.</p>}
          <div className={`booking-detail-note note-${booking.status}`}><span className="material-symbols-outlined" aria-hidden="true">{booking.status === 'rejected' ? 'info' : 'verified_user'}</span>{booking.note}</div>
          <a className="booking-detail-equipment-link" href={`/customer/equipment/${booking.equipment.id}`}>View Equipment <span aria-hidden="true">→</span></a>
        </aside>
      </div>
    </article>
  )
}
