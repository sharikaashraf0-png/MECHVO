import { useEffect, useMemo, useRef, useState } from 'react'
import { listRentalListings, submitRentalRequest } from '../../api/rentalListings.js'
import { getRentalListingImage } from '../../api/rentalListingImages.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { formatRentalAmount, formatRentalDailyRate } from './rentalListingPrice.js'
import {
  createRentalRequestPayload,
  getInitialRentalDates,
  getRentalListingAvailabilityMessage,
  loadBookableRentalListings,
  localDateOffset,
  validateRentalDates,
} from './bookingRequestUtils.js'
import './BookingRequest.css'

function rentalDays(startDate, endDate) {
  if (!startDate || !endDate) return 0
  return Math.max(0, Math.round((new Date(`${endDate}T12:00:00`) - new Date(`${startDate}T12:00:00`)) / 86400000))
}

export default function BookingRequest() {
  const bookingParams = new URLSearchParams(window.location.search)
  const requestedListingId = bookingParams.get('listingId')
  const requestedStart = bookingParams.get('startDate')
  const requestedEnd = bookingParams.get('endDate')
  const [initialDates] = useState(() => getInitialRentalDates(requestedStart, requestedEnd))
  const [listings, setListings] = useState([])
  const [listingId, setListingId] = useState('')
  const [loading, setLoading] = useState(true)
  const [equipmentError, setEquipmentError] = useState('')
  const [requestedListingUnavailable, setRequestedListingUnavailable] = useState(false)
  const [retryCount, setRetryCount] = useState(0)
  const [startDate, setStartDate] = useState(initialDates.startDate)
  const [endDate, setEndDate] = useState(initialDates.endDate)
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [notes, setNotes] = useState('')
  const [dateError, setDateError] = useState(initialDates.error)
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState(null)
  const submittingRef = useRef(false)
  const requestKeyRef = useRef('')

  useEffect(() => {
    let active = true
    async function loadEquipment() {
      setLoading(true)
      setEquipmentError('')
      setRequestedListingUnavailable(false)
      try {
        const result = await loadBookableRentalListings(listRentalListings, requestedListingId)
        if (active) {
          setListings(result.listings)
          setListingId(result.listingId)
          setRequestedListingUnavailable(result.requestedListingUnavailable)
        }
      } catch (error) {
        if (active) setEquipmentError(error.message || 'Equipment could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    loadEquipment()
    return () => { active = false }
  }, [requestedListingId, retryCount])

  const listing = listings.find((item) => String(item.id) === listingId)
  const days = rentalDays(startDate, endDate)
  const dailyRate = Number(listing?.daily_rate)
  const hasDailyRate = Number.isFinite(dailyRate) && dailyRate > 0
  const [deliveryAddressError, setDeliveryAddressError] = useState('')
  const estimatedTotal = useMemo(
    () => (listing && hasDailyRate && days ? days * dailyRate : null),
    [dailyRate, days, hasDailyRate, listing],
  )

  async function handleSubmit(event) {
    event.preventDefault()
    if (submittingRef.current) return
    if (!listing) {
      setSubmitError('Select available equipment before submitting your booking request.')
      return
    }
    const rentalDateError = validateRentalDates(startDate, endDate)
    if (rentalDateError) {
      setDateError(rentalDateError)
      return
    }
    if (!deliveryAddress.trim()) {
      setDeliveryAddressError('Enter a delivery or job site location.')
      return
    }

    setDateError('')
    setDeliveryAddressError('')
    setSubmitError('')
    submittingRef.current = true
    setSubmitting(true)
    try {
      if (!requestKeyRef.current) {
        requestKeyRef.current = globalThis.crypto?.randomUUID?.()
          || `request-${Date.now()}-${Math.random().toString(36).slice(2)}`
      }
      const result = await submitRentalRequest(
        listing.id,
        createRentalRequestPayload(startDate, endDate, deliveryAddress, notes, requestKeyRef.current),
      )
      setConfirmation({ result, listing, startDate, endDate, days })
    } catch (error) {
      setSubmitError(error.message || 'Your booking request could not be submitted.')
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  function retryEquipmentLoad() {
    setLoading(true)
    setEquipmentError('')
    setRetryCount((count) => count + 1)
  }

  if (confirmation) {
    return (
      <section className="booking-request-page booking-confirmation" aria-live="polite">
        <div className="booking-confirmation-icon"><span className="material-symbols-outlined" aria-hidden="true">check_circle</span></div>
        <p className="booking-request-kicker">MECHVO Fleet · Rental request</p>
        <h1>{confirmation.result.kind === 'booking_request' ? 'Booking Request Submitted' : 'Availability Enquiry Submitted'}</h1>
        <p className="booking-confirmation-copy">{confirmation.result.message}</p>
        <div className="booking-confirmation-code"><span>{confirmation.result.kind === 'booking_request' ? 'Booking ID' : 'Request ID'}</span><strong>{confirmation.result.kind === 'booking_request' ? `BK-${confirmation.result.id}` : `RR-${confirmation.result.id}`}</strong></div>
        <div className="booking-confirmation-summary">
          <EquipmentImage src={getRentalListingImage(confirmation.listing)} alt={confirmation.result.name} />
          <div><strong>{confirmation.result.name}</strong><span>{confirmation.startDate} to {confirmation.endDate} · {confirmation.days} {confirmation.days === 1 ? 'day' : 'days'}</span><span>{deliveryAddress.trim()}</span><b>Daily rental: {formatRentalDailyRate(confirmation.result.daily_rate)}</b><b>Estimated rental: {confirmation.result.total_amount == null ? 'Price on Request' : formatRentalAmount(confirmation.result.total_amount)}</b></div>
        </div>
        <div className="booking-confirmation-actions"><a className="booking-primary-action" href="/customer/my-bookings">View My Bookings</a><a className="booking-secondary-action" href="/customer/equipment">Back to Equipment</a></div>
      </section>
    )
  }

  const equipmentHref = '/customer/equipment'

  return (
    <section className="booking-request-page" aria-labelledby="booking-request-title">
      <a className="booking-back-link" href={equipmentHref}><span aria-hidden="true">&larr;</span> Back to Available Equipment</a>
      <div className="booking-request-heading">
        <p className="booking-request-kicker">Fast-track reservation · Admin review required</p>
        <h1 id="booking-request-title">Request Equipment</h1>
        <p>Choose the equipment type, rental dates and job-site details. Admin will review your request before you confirm a booking.</p>
      </div>

      {loading && <p role="status">Loading available equipment…</p>}
      {equipmentError && <div className="booking-api-error booking-load-error" role="alert"><span>{equipmentError}</span><button type="button" onClick={retryEquipmentLoad} disabled={loading}>{loading ? 'Retrying…' : 'Retry'}</button></div>}
      {!loading && !equipmentError && requestedListingUnavailable && <div className="booking-api-error booking-unavailable-error" role="alert"><span>The selected listing is no longer available to book or could not be found. Please choose another machine.</span><a className="booking-secondary-action" href="/customer/equipment">Browse Equipment</a></div>}
      {!loading && !equipmentError && !requestedListingUnavailable && listings.length === 0 && <p className="booking-api-error" role="status">There is no equipment currently available to book.</p>}
      {!loading && !equipmentError && !requestedListingUnavailable && listings.length > 0 && !listing && <label className="booking-direct-equipment-picker">Choose equipment<select value={listingId} onChange={(event) => setListingId(event.target.value)} required><option value="">Select a listing</option>{listings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><small>Listings may be available or request-only. Rental dates are rechecked before a Booking is created.</small></label>}

      {!loading && !equipmentError && !requestedListingUnavailable && listing && (
        <div className="booking-request-grid">
          <aside className="booking-equipment-summary">
            <div className="booking-equipment-photo"><EquipmentImage src={getRentalListingImage(listing)} alt={listing.name} /><span>Request for Admin review</span></div>
            <div className="booking-equipment-title"><label htmlFor="booking-equipment">Selected Equipment</label><select id="booking-equipment" value={listingId} onChange={(event) => setListingId(event.target.value)}>{listings.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><p>{listing.category} <span>·</span> {listing.equipment_size || 'Size not set'}</p><div><strong>{formatRentalDailyRate(listing.daily_rate)}</strong></div></div>
            <p className="booking-availability-note" role="status"><strong>Availability</strong>{getRentalListingAvailabilityMessage(listing)}</p>
            <div className="booking-cost-card" aria-live="polite">
              <div className="booking-cost-title"><span>Estimated Rental Cost</span><b>{days} {days === 1 ? 'day' : 'days'}</b></div>
              <div><span>Daily rental ({days} × {formatRentalDailyRate(listing.daily_rate)})</span><strong>{estimatedTotal === null ? 'Price on Request' : formatRentalAmount(estimatedTotal)}</strong></div>
              <div className="booking-cost-total"><span>Total estimated</span><strong>{estimatedTotal === null ? 'Price on Request' : formatRentalAmount(estimatedTotal)}</strong></div>
              <small>Final charges and delivery arrangements are confirmed after review.</small>
            </div>
            <p className="booking-assurance"><span className="material-symbols-outlined" aria-hidden="true">verified_user</span>Rental availability and delivery arrangements require staff confirmation.</p>
          </aside>

          <form className="booking-request-form" onSubmit={handleSubmit}>
            <div className="booking-form-heading"><div><span className="material-symbols-outlined" aria-hidden="true">description</span><h2>Rental Schedule</h2></div><p>Fields marked * are required.</p></div>
            <div className="booking-form-grid">
              <label>Rental Start Date *<input name="startDate" type="date" min={localDateOffset(0)} value={startDate} onChange={(event) => { const nextStartDate = event.target.value; setStartDate(nextStartDate); setDateError(validateRentalDates(nextStartDate, endDate)) }} required /></label>
              <label>Rental End Date *<input name="endDate" type="date" min={startDate || localDateOffset(1)} value={endDate} aria-invalid={Boolean(dateError)} aria-describedby={dateError ? 'booking-date-error' : undefined} onChange={(event) => { const nextEndDate = event.target.value; setEndDate(nextEndDate); setDateError(validateRentalDates(startDate, nextEndDate)) }} required /><small>{days > 0 ? `${days} rental ${days === 1 ? 'day' : 'days'}` : 'Choose an end date after the start date.'}</small>{dateError && <small className="booking-field-error" id="booking-date-error" role="alert">{dateError}</small>}</label>
              <label className="booking-form-full">Delivery or Job Site Location *<textarea name="deliveryAddress" value={deliveryAddress} onInvalid={() => setDeliveryAddressError('Enter a delivery or job site location.')} onChange={(event) => { setDeliveryAddress(event.target.value); setDeliveryAddressError('') }} maxLength={2000} aria-invalid={Boolean(deliveryAddressError)} aria-describedby={deliveryAddressError ? 'booking-address-error' : undefined} required />{deliveryAddressError && <small className="booking-field-error" id="booking-address-error" role="alert">{deliveryAddressError}</small>}</label>
              <label className="booking-form-full">Optional Requirements or Notes<textarea name="notes" value={notes} onChange={(event) => setNotes(event.target.value)} maxLength={2000} rows={3} placeholder="Share any equipment or site requirements" /></label>
            </div>
            {submitError && <p className="booking-api-error" role="alert">{submitError}</p>}
            <div className="booking-form-note"><span className="material-symbols-outlined" aria-hidden="true">info</span>This request is linked to your signed-in account. Your contact details are taken from your MECHVO profile.</div>
            <div className="booking-form-actions"><a href={equipmentHref}>Cancel</a><button type="submit" disabled={submitting || !listing}><span className="material-symbols-outlined" aria-hidden="true">send</span>{submitting ? 'Submitting…' : listing.can_book ? 'Submit Equipment Request' : 'Submit Availability Inquiry'}</button></div>
          </form>
        </div>
      )}
    </section>
  )
}
