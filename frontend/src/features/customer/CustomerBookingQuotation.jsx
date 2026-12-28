import { useEffect, useState } from 'react'
import {
  getCustomerBookingQuotation,
  getCustomerRentalRequestQuotation,
  respondToCustomerBookingQuotation,
} from '../../api/adminQuotations.js'
import './CustomerBookingQuotation.css'

const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0))
const formatDeliveryDate = (value) => {
  if (!value) return 'Not scheduled yet'
  const date = new Date(`${value}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return 'Not scheduled yet'
  return new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  }).format(date)
}

export default function CustomerBookingQuotation({
  bookingId,
  rentalRequestId,
  rentalRequest,
  onAccepted,
  onBookNow,
  confirming = false,
}) {
  const isRentalRequest = rentalRequestId != null
  const [quotation, setQuotation] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [reviewingConfirmation, setReviewingConfirmation] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    const request = isRentalRequest
      ? getCustomerRentalRequestQuotation(rentalRequestId)
      : getCustomerBookingQuotation(bookingId)
    request.then((record) => {
      if (active) setQuotation(record)
    }).catch((loadError) => {
      if (active) setError(loadError.message || 'Quotation could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [bookingId, isRentalRequest, rentalRequestId])

  if (loading || (!quotation && !error && !isRentalRequest)) return null
  if (!quotation && error) return <section className="customer-booking-quotation" aria-label="Quotation"><p role="alert">{error}</p></section>
  if (!quotation) {
    return (
      <section className="customer-booking-quotation" aria-labelledby="customer-booking-quotation-title">
        <header><div><h2 id="customer-booking-quotation-title">Quotation</h2></div></header>
        <p>No quotation has been sent for this rental request yet.</p>
      </section>
    )
  }

  async function respond(status) {
    setBusy(true); setError(''); setMessage('')
    try {
      const updated = await respondToCustomerBookingQuotation(bookingId, status)
      setQuotation(updated)
      if (status === 'Accepted') {
        await onAccepted?.(updated)
        setMessage('Quotation accepted. Admin will continue the booking review; payment is not confirmed.')
      } else setMessage('Quotation rejected. Admin has been notified.')
    } catch (responseError) {
      setError(responseError.message || 'Your response could not be saved.')
    } finally { setBusy(false) }
  }

  const additional = Number(quotation.transportation_charge) + Number(quotation.mobilization_charge) + Number(quotation.other_charges)
  return <section className="customer-booking-quotation" aria-labelledby="customer-booking-quotation-title">
    <header><div><h2 id="customer-booking-quotation-title">Quotation</h2><p>{quotation.quotation_number}</p></div><span className={`customer-quotation-status status-${quotation.status.toLowerCase()}`}>{quotation.status}</span></header>
    <div className="customer-quotation-equipment"><strong>{quotation.equipment?.name || rentalRequest?.equipment_name}</strong><span>{quotation.rental_start_date} – {quotation.rental_end_date} · {quotation.rental_days} {quotation.rental_days === 1 ? 'day' : 'days'}</span></div>
    <div className="customer-quotation-costs">
      <span>Daily rate <strong>{money(quotation.daily_rate)}</strong></span>
      <span>Rental subtotal <strong>{money(quotation.rental_subtotal)}</strong></span>
      {quotation.estimated_delivery_date && <span>Estimated delivery <strong>{formatDeliveryDate(quotation.estimated_delivery_date)}</strong></span>}
      <span>Delivery &amp; additional charges <strong>{money(additional)}</strong></span>
      {Number(quotation.discount) > 0 && <span>Discount <strong>−{money(quotation.discount)}</strong></span>}
      <div><span>Total quotation</span><strong>{money(quotation.total_amount)}</strong></div>
    </div>
    {quotation.notes && <div className="customer-quotation-terms"><strong>Terms</strong><p>{quotation.notes}</p></div>}
    {error && <p className="customer-quotation-feedback is-error" role="alert">{error}</p>}
    {message && <p className="customer-quotation-feedback" role="status">{message}</p>}
    {isRentalRequest && quotation.status === 'Sent' && (
      <div className="customer-request-booking-confirmation">
        {!reviewingConfirmation ? (
          <>
            <p>Review the approved quotation and final rental details before confirming. Admin has already approved this request.</p>
            <button type="button" onClick={() => setReviewingConfirmation(true)}>Book Now</button>
          </>
        ) : (
          <section aria-labelledby="customer-request-confirm-title">
            <h3 id="customer-request-confirm-title">Confirm rental details</h3>
            <dl>
              <div><dt>Equipment</dt><dd>{rentalRequest?.equipment_name || quotation.equipment?.name}</dd></div>
              <div><dt>Rental dates</dt><dd>{quotation.rental_start_date} – {quotation.rental_end_date}</dd></div>
              <div><dt>Duration</dt><dd>{quotation.rental_days} {quotation.rental_days === 1 ? 'day' : 'days'}</dd></div>
              <div><dt>Daily rate</dt><dd>{money(quotation.daily_rate)}</dd></div>
              <div><dt>Estimated delivery</dt><dd>{formatDeliveryDate(quotation.estimated_delivery_date)}</dd></div>
              <div><dt>Total quotation</dt><dd>{money(quotation.total_amount)}</dd></div>
              <div><dt>Delivery address</dt><dd>{rentalRequest?.delivery_address || 'Not provided'}</dd></div>
              <div><dt>Requirements / notes</dt><dd>{rentalRequest?.notes || 'None provided'}</dd></div>
            </dl>
            <p>Confirming creates your approved booking without another Admin approval. Payment remains separate; equipment is not dispatched or delivered automatically.</p>
            <button type="button" disabled={confirming} onClick={() => onBookNow?.()}>
              {confirming ? 'Checking availability…' : 'Confirm & Book'}
            </button>
            <button type="button" disabled={confirming} onClick={() => setReviewingConfirmation(false)}>Back</button>
          </section>
        )}
      </div>
    )}
    {!isRentalRequest && quotation.status === 'Sent' && <footer><button type="button" disabled={busy} onClick={() => respond('Accepted')}>{busy ? 'Saving…' : 'Accept Quotation'}</button><button type="button" disabled={busy} onClick={() => respond('Rejected')}>Reject</button></footer>}
    {quotation.status === 'Accepted' && <p className="customer-quotation-feedback" role="status">Accepted. Payment and delivery are handled through the existing booking steps.</p>}
    {quotation.status === 'Rejected' && <p className="customer-quotation-feedback is-error" role="status">You rejected this quotation. Admin has been notified.</p>}
  </section>
}
