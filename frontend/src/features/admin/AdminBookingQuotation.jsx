import { useEffect, useState } from 'react'
import {
  getAdminBookingQuotation,
  getAdminRentalRequestQuotation,
  saveAdminRentalRequestQuotationDraft,
  saveAdminBookingQuotationDraft,
  updateAdminQuotationStatus,
} from '../../api/adminQuotations.js'
import { getRentalRequestQuotationError } from './adminBookingsData.js'
import './AdminBookingQuotation.css'

const money = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(value || 0))

function initialDraft() {
  return { transportation_charge: '0.00', mobilization_charge: '0.00', other_charges: '0.00', discount: '0.00', notes: '' }
}

export default function AdminBookingQuotation({
  booking,
  rentalRequest,
  readOnly = false,
  onRequestStatusChange,
  onRequestQuotationChange,
  onQuotationSaved,
}) {
  const isRequest = Boolean(rentalRequest)
  const equipmentName = isRequest ? rentalRequest.equipmentName : booking.equipmentName
  const startDate = isRequest ? rentalRequest.startDate : booking.startDate
  const endDate = isRequest ? rentalRequest.endDate : booking.endDate
  const rentalDays = isRequest ? rentalRequest.rentalDays : booking.rentalDays
  const [quotation, setQuotation] = useState(null)
  const [draft, setDraft] = useState(initialDraft)
  const [dailyRate, setDailyRate] = useState(String(
    isRequest ? rentalRequest.dailyRate ?? '' : booking.dailyRate ?? '',
  ))
  const [estimatedDeliveryDate, setEstimatedDeliveryDate] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let active = true
    const request = isRequest
      ? getAdminRentalRequestQuotation(rentalRequest.id)
      : getAdminBookingQuotation(booking.id)
    request.then((record) => {
      if (!active) return
      setQuotation(record)
      setEstimatedDeliveryDate(record?.estimated_delivery_date || '')
      if (record) setDraft({
        transportation_charge: String(record.transportation_charge),
        mobilization_charge: String(record.mobilization_charge),
        other_charges: String(record.other_charges),
        discount: String(record.discount),
        notes: record.notes || '',
      })
      if (record) setDailyRate(String(record.daily_rate))
    }).catch((loadError) => {
      if (active) setError(loadError.message || 'Quotation could not be loaded.')
    }).finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [booking?.id, isRequest, rentalRequest?.id])

  const canEdit = !readOnly && (!quotation || quotation.status === 'Draft')
  const canSendRequestQuotation = !isRequest || rentalRequest.requestStatus === 'approved'
  const charges = ['transportation_charge', 'mobilization_charge', 'other_charges']
    .reduce((sum, field) => sum + (Number(draft[field]) || 0), 0)
  const discount = Number(draft.discount) || 0
  const baseTotal = (
    Number(isRequest ? dailyRate : booking.dailyRate || 0)
    * (Number(rentalDays) || 0)
  )
  const total = Math.max(0, baseTotal + charges - discount)
  const requestDraftError = isRequest
    ? getRentalRequestQuotationError({
      dailyRate,
      rentalDays,
      estimatedDeliveryDate,
      endDate,
      transportationCharge: draft.transportation_charge,
      mobilizationCharge: draft.mobilization_charge,
      otherCharges: draft.other_charges,
      discount: draft.discount,
      notes: draft.notes,
    })
    : ''
  const requestSendError = isRequest
    ? getRentalRequestQuotationError({
      dailyRate,
      rentalDays,
      estimatedDeliveryDate,
      endDate,
      transportationCharge: draft.transportation_charge,
      mobilizationCharge: draft.mobilization_charge,
      otherCharges: draft.other_charges,
      discount: draft.discount,
      notes: draft.notes,
      requireEstimatedDeliveryDate: true,
    })
    : ''

  useEffect(() => {
    if (!isRequest) return
    onRequestQuotationChange?.(quotation ? {
      status: quotation.status,
      quotationNumber: quotation.quotation_number,
      dailyRate: Number(dailyRate),
      rentalSubtotal: baseTotal,
      estimatedDeliveryDate: estimatedDeliveryDate || null,
      transportationCharge: Number(draft.transportation_charge || 0),
      mobilizationCharge: Number(draft.mobilization_charge || 0),
      otherCharges: Number(draft.other_charges || 0),
      discount: Number(draft.discount || 0),
      totalAmount: quotation.status === 'Draft' ? total : quotation.total_amount,
      notes: draft.notes || '',
    } : null)
  }, [
    baseTotal,
    dailyRate,
    draft,
    estimatedDeliveryDate,
    isRequest,
    onRequestQuotationChange,
    quotation,
    total,
  ])

  function update(event) {
    setDraft((current) => ({ ...current, [event.target.name]: event.target.value }))
    setError('')
    setMessage('')
  }

  async function save() {
    if (isRequest && requestDraftError) {
      setError(requestDraftError)
      return
    }
    setBusy(true); setError(''); setMessage('')
    try {
      const details = isRequest
        ? {
          ...draft,
          transportation_charge: draft.transportation_charge || '0.00',
          mobilization_charge: draft.mobilization_charge || '0.00',
          other_charges: draft.other_charges || '0.00',
          discount: draft.discount || '0.00',
          daily_rate: dailyRate,
          estimated_delivery_date: estimatedDeliveryDate || null,
        }
        : { ...draft }
      const record = isRequest
        ? await saveAdminRentalRequestQuotationDraft(rentalRequest.id, details)
        : await saveAdminBookingQuotationDraft(booking.id, details)
      setQuotation(record)
      onQuotationSaved?.(record)
      setEstimatedDeliveryDate(record.estimated_delivery_date || '')
      setDraft({
        transportation_charge: String(record.transportation_charge),
        mobilization_charge: String(record.mobilization_charge),
        other_charges: String(record.other_charges),
        discount: String(record.discount),
        notes: record.notes || '',
      })
      setMessage('Draft quotation saved.')
    } catch (saveError) {
      setError(saveError.message || 'Draft quotation could not be saved.')
    } finally { setBusy(false) }
  }

  async function send() {
    if (!quotation || !estimatedDeliveryDate) return
    if (isRequest && requestSendError) {
      setError(requestSendError)
      return
    }
    setBusy(true); setError(''); setMessage('')
    try {
      let quotationToSend = quotation
      if (isRequest) {
        quotationToSend = await saveAdminRentalRequestQuotationDraft(rentalRequest.id, {
          ...draft,
          transportation_charge: draft.transportation_charge || '0.00',
          mobilization_charge: draft.mobilization_charge || '0.00',
          other_charges: draft.other_charges || '0.00',
          discount: draft.discount || '0.00',
          daily_rate: dailyRate,
          estimated_delivery_date: estimatedDeliveryDate,
        })
        setQuotation(quotationToSend)
      }
      const record = await updateAdminQuotationStatus(quotationToSend.id, 'Sent')
      setQuotation(record)
      onQuotationSaved?.(record)
      setMessage(isRequest
        ? 'Quotation sent to the customer in Rental Request Details.'
        : 'Quotation sent to the customer in Booking Details.')
      if (isRequest) onRequestStatusChange?.(record)
    } catch (sendError) {
      setError(sendError.message || 'Quotation could not be sent.')
    } finally { setBusy(false) }
  }

  const canSave = canEdit && (!isRequest || !requestDraftError)
  return <section className="admin-booking-quotation" aria-labelledby="admin-booking-quotation-title">
    <header className="admin-booking-quotation-heading">
      <div><h3 id="admin-booking-quotation-title">Quotation</h3><p>{isRequest ? 'Prepared for this rental request. Sending does not create a booking.' : 'Prepared for this booking. Customer response will not confirm payment or delivery.'}</p></div>
      {quotation && <span className={`booking-quotation-status status-${quotation.status.toLowerCase()}`}>{quotation.status}</span>}
    </header>
    {loading ? <p role="status">Loading quotation…</p> : <>
      {error && <p className="booking-quotation-feedback is-error" role="alert">{error}</p>}
      {message && <p className="booking-quotation-feedback" role="status">{message}</p>}
      {isRequest && !readOnly && requestDraftError && (
        <p className="booking-quotation-feedback is-error" role="alert">{requestDraftError}</p>
      )}
      {isRequest && !readOnly && quotation?.status === 'Draft' && requestSendError && !requestDraftError && (
        <p className="booking-quotation-feedback is-error" role="alert">{requestSendError}</p>
      )}
      {isRequest && !readOnly && quotation?.status === 'Draft' && !canSendRequestQuotation && (
        <p className="booking-quotation-feedback" role="status">Approve the Rental Request before sending this quotation. Drafting does not notify the customer.</p>
      )}
      {quotation && ['Accepted', 'Rejected'].includes(quotation.status) && (
        <p
          className={`booking-quotation-feedback${quotation.status === 'Rejected' ? ' is-error' : ''}`}
          role="status"
        >
          Customer response: {quotation.status}
        </p>
      )}
      {readOnly && !quotation ? <p role="status">No quotation is recorded for this booking.</p> : <div className="booking-quotation-print-sheet">
        {quotation && <p className="booking-quotation-number">{quotation.quotation_number}</p>}
        <dl className="booking-quotation-facts">
          <div><dt>Equipment</dt><dd>{equipmentName}</dd></div>
          <div><dt>Rental dates</dt><dd>{startDate} – {endDate}</dd></div>
          <div><dt>Duration</dt><dd>{rentalDays} {rentalDays === 1 ? 'day' : 'days'}</dd></div>
          <div><dt>Daily rate</dt><dd>{money(isRequest ? dailyRate : booking.dailyRate)}</dd></div>
          {quotation?.estimated_delivery_date && (
            <div><dt>Estimated delivery</dt><dd>{quotation.estimated_delivery_date}</dd></div>
          )}
        </dl>
        {(!readOnly || quotation) && <div className="booking-quotation-edit-grid">
          {isRequest && <label>Daily rate<input name="daily_rate" type="number" min="0.01" step="0.01" value={dailyRate} onChange={(event) => setDailyRate(event.target.value)} disabled={!canEdit || busy} required /></label>}
          {isRequest && <label>Estimated delivery date<input name="estimated_delivery_date" type="date" value={estimatedDeliveryDate} max={endDate} onChange={(event) => setEstimatedDeliveryDate(event.target.value)} disabled={!canEdit || busy} required /></label>}
          <label>Delivery charges<input name="transportation_charge" type="number" min="0" step="0.01" value={draft.transportation_charge} onChange={update} disabled={!canEdit || busy} /></label>
          <label>Mobilization charges<input name="mobilization_charge" type="number" min="0" step="0.01" value={draft.mobilization_charge} onChange={update} disabled={!canEdit || busy} /></label>
          <label>Additional charges<input name="other_charges" type="number" min="0" step="0.01" value={draft.other_charges} onChange={update} disabled={!canEdit || busy} /></label>
          <label>Discount<input name="discount" type="number" min="0" step="0.01" value={draft.discount} onChange={update} disabled={!canEdit || busy} /></label>
          <label className="booking-quotation-terms">Terms<textarea name="notes" rows="3" maxLength="4000" value={draft.notes} onChange={update} disabled={!canEdit || busy} placeholder="Add rental terms for the customer" /></label>
        </div>}
        <div className="booking-quotation-print-terms"><strong>Terms</strong><p>{draft.notes || 'No additional terms.'}</p></div>
        <div className="booking-quotation-breakdown">
          <span>Rental subtotal <strong>{money(baseTotal)}</strong></span>
          <span>Delivery &amp; additional charges <strong>{money(charges)}</strong></span>
          {discount > 0 && <span>Discount <strong>−{money(discount)}</strong></span>}
          <div><span>Total quotation</span><strong>{money(quotation?.total_amount ?? total)}</strong></div>
        </div>
      </div>}
      <footer className="booking-quotation-actions">
        {canSave && <button type="button" onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save Draft'}</button>}
        {!readOnly && quotation?.status === 'Draft' && <button type="button" onClick={send} disabled={busy || !canSendRequestQuotation || (isRequest && Boolean(requestSendError))}>{busy ? 'Sending…' : 'Send Quotation'}</button>}
        {quotation && <button type="button" onClick={() => window.print()}>View / Print</button>}
      </footer>
    </>}
  </section>
}
