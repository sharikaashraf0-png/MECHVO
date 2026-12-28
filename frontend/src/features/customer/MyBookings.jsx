import { useEffect, useMemo, useState } from 'react'
import { cancelBooking, listBookings, toBookingView } from '../../api/bookings.js'
import { listCustomerRentalRequests } from '../../api/rentalListings.js'
import { fetchPayments } from '../../api/payments.js'
import { getRentalListingImage } from '../../api/rentalListingImages.js'
import { getCustomerRentalRequestQuotation } from '../../api/adminQuotations.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { bookingStatuses, formatBookingDate, getBookingDuration } from './bookingsData.js'
import { formatMyBookingAmount, getMyBookingDeliveryAddress } from './bookingDisplayUtils.js'
import { getCustomerRentalDetailsHref, mergeCustomerRentalRequests } from './customerRentalRequests.js'
import { getBookingPaymentAction, getBookingPaymentStatus } from '../payments/paymentBalances.js'
import { getDemoBookingConfirmation } from './demoPayment.js'
import './MyBookings.css'

async function loadCustomerRentalData() {
  const [bookingResult, requestResult, paymentResult] = await Promise.allSettled([
    listBookings(),
    listCustomerRentalRequests(),
    fetchPayments(),
  ])
  if (bookingResult.status === 'rejected') throw bookingResult.reason
  if (requestResult.status === 'rejected') throw requestResult.reason

  const payments = paymentResult.status === 'fulfilled' ? paymentResult.value : []
  const records = bookingResult.value
  const bookings = await Promise.all(
    mergeCustomerRentalRequests(records, requestResult.value, toBookingView)
    .map(async (booking) => {
      if (booking.recordType === 'request') {
        const request = requestResult.value.find(
          (item) => booking.bookingCode === `RR-${item.id}`
        )
        const result = {
          ...booking,
          createdAt: request?.created_at || booking.bookedOn,
          equipment: {
            ...booking.equipment,
            image: getRentalListingImage({
              name: request?.equipment_name || booking.equipment.name,
              image_url: request?.image_url || booking.equipment.image,
            }) || booking.equipment.image,
          },
        }

        if (booking.status === 'quotation_sent' && request) {
          try {
            const quotation = await getCustomerRentalRequestQuotation(request.id)
            if (
              quotation?.total_amount != null &&
              Number.isFinite(Number(quotation.total_amount)) &&
              Number(quotation.total_amount) >= 0
            ) {
              result.quotationTotal = Number(quotation.total_amount)
              if (
                quotation.daily_rate != null &&
                Number.isFinite(Number(quotation.daily_rate)) &&
                Number(quotation.daily_rate) >= 0
              ) {
                result.equipment.price = Number(quotation.daily_rate)
              }
            }
          } catch {
            // Keep the request visible if quotation retrieval fails.
          }
        }

        return result
      }
      const record = records.find((item) => String(item.id) === String(booking.id))
      const paymentAction = paymentResult.status === 'fulfilled'
        ? getBookingPaymentAction(record, payments)
        : null
      const demoConfirmation = getDemoBookingConfirmation(booking.id)
      const demoPaymentCompleted = Boolean(demoConfirmation)
        && ['approved', 'active', 'completed'].includes(booking.status)
        && (!booking.customerConfirmationRequired || Boolean(booking.customerConfirmedAt))
        && !paymentAction?.paymentComplete
      return {
        ...booking,
        createdAt: record?.created_at || booking.bookedOn,
        demoPaymentCompleted,
        paymentStatus: getBookingPaymentStatus(
          record,
          payments,
          paymentResult.status === 'fulfilled',
          demoPaymentCompleted,
        ),
      }
    })
  )

  bookings.sort((a, b) =>
    (Date.parse(b.createdAt || b.bookedOn) || 0) -
    (Date.parse(a.createdAt || a.bookedOn) || 0)
  )

  return {
    bookings,
    paymentStatusError: paymentResult.status === 'rejected'
      ? paymentResult.reason?.message || 'Payment status could not be loaded.'
      : '',
  }
}

function BookingCard({ booking, onCancel, pendingActionId }) {
  const duration = getBookingDuration(booking)
  const statusClass = booking.status.replaceAll('_', '-')
  const actionPending = pendingActionId === booking.id
  const isRequest = booking.recordType === 'request'
  const detailsHref = getCustomerRentalDetailsHref(booking)

  return (
    <article className="my-booking-card">
      <div className="my-booking-image">
        <a className="my-booking-image-link" href={detailsHref} aria-label={`Track ${booking.equipment.name}, booking ${booking.bookingCode}`}>
          <EquipmentImage src={booking.equipment.image} alt={booking.equipment.name} loading="lazy" />
        </a>
      </div>
      <div className="my-booking-card-content">
        <div className="my-booking-card-heading">
          <div className="my-booking-title-group">
            <div className="my-booking-meta"><span>#{booking.bookingCode}</span><span>Booked on {formatBookingDate(booking.bookedOn)}</span></div>
            <h2><a className="my-booking-title-link" href={detailsHref}>{booking.equipment.name}</a></h2>
            <p className="my-booking-site"><span className="material-symbols-outlined" aria-hidden="true">location_on</span>{getMyBookingDeliveryAddress(booking)}</p>
          </div>
          <span className={`my-booking-status status-${statusClass}`}>{booking.statusLabel}</span>
        </div>

        <div className="my-booking-facts">
          <div><span>Rental Window</span><strong>{formatBookingDate(booking.startDate, { month: 'short', day: 'numeric' })} – {formatBookingDate(booking.endDate, { month: 'short', day: 'numeric', year: 'numeric' })}</strong><small>{duration} {duration === 1 ? 'day' : 'days'} total</small></div>
          <div><span>Daily Rate</span><strong>{booking.equipment.price == null ? 'Price on Request' : `${formatMyBookingAmount(booking.equipment.price)} / day`}</strong><small>{booking.equipment.category}</small></div>
          <div>
            <span>{isRequest
              ? booking.status === 'quotation_sent' ? 'Total Quotation' : 'Estimated Rental'
              : 'Total Rental Price'}</span>
            <strong>{isRequest && booking.status === 'quotation_sent'
              ? booking.quotationTotal == null ? 'View quotation' : formatMyBookingAmount(booking.quotationTotal)
              : booking.totalPrice == null ? 'To be confirmed' : formatMyBookingAmount(booking.totalPrice)}</strong>
            <small className={booking.demoPaymentCompleted ? 'my-booking-demo-payment-status' : undefined}>
              {booking.demoPaymentCompleted ? 'PAYMENT COMPLETED · DEMO' : booking.paymentStatus}
            </small>
            {booking.demoPaymentCompleted && <small className="my-booking-demo-payment-disclosure">Demo transaction — no real money transferred.</small>}
          </div>
          <div><span>Booking Status</span><strong>{booking.statusLabel.split(' · ')[0]}</strong><small>{booking.note}</small></div>
        </div>

        <div className="my-booking-card-actions">
          {!isRequest && (booking.status === 'pending' || booking.status === 'approved') && (
            <button type="button" disabled={pendingActionId !== null} onClick={() => onCancel(booking)}>
              {actionPending ? 'Submitting…' : booking.status === 'pending' ? 'Cancel Booking' : 'Request Cancellation'}
            </button>
          )}
          {isRequest && booking.status === 'quotation_sent' && <a className="my-booking-confirm-action" href={detailsHref}>Book Now <span aria-hidden="true">→</span></a>}
          <a href={detailsHref}><span>View Details</span><span aria-hidden="true">→</span></a>
        </div>
      </div>
    </article>
  )
}

export default function MyBookings() {
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [paymentStatusError, setPaymentStatusError] = useState('')
  const [actionError, setActionError] = useState('')
  const [success, setSuccess] = useState('')
  const [actionBookingId, setActionBookingId] = useState(null)
  const [status, setStatus] = useState(() => {
    const requestedStatus = new URLSearchParams(window.location.search).get('status')
    return bookingStatuses.some((item) => item.value === requestedStatus) ? requestedStatus : 'all'
  })
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('all')

  useEffect(() => {
    let active = true
    async function load() {
      try {
        const result = await loadCustomerRentalData()
        if (active) {
          setBookings(result.bookings)
          setPaymentStatusError(result.paymentStatusError)
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'Bookings could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }
    load()
    return () => { active = false }
  }, [])

  const counts = useMemo(() => bookings.reduce((result, booking) => {
    result.all += 1
    if (Object.hasOwn(result, booking.status)) result[booking.status] += 1
    return result
  }, { all: 0, pending: 0, approved: 0, quotation_sent: 0, active: 0, cancellation_requested: 0, cancelled: 0, rejected: 0, completed: 0 }), [bookings])

  const categories = useMemo(() =>
    [...new Set(bookings.map((booking) => booking.equipment.category).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [bookings]
  )

  const filteredBookings = useMemo(() => {
    const query = search.trim().toLowerCase()
    return bookings.filter((booking) => {
      const matchesStatus = status === 'all' || booking.status === status
      const matchesCategory = category === 'all' || booking.equipment.category === category
      const matchesSearch = !query || [booking.bookingCode, booking.equipment.name, booking.equipment.code, getMyBookingDeliveryAddress(booking), booking.notes].some((value) => String(value || '').toLowerCase().includes(query))
      return matchesStatus && matchesCategory && matchesSearch
    })
  }, [bookings, category, search, status])

  function resetFilters() {
    setStatus('all')
    setCategory('all')
    setSearch('')
  }

  async function handleCancellation(booking) {
    if (actionBookingId !== null) return
    const isRequest = booking.status === 'approved'
    const prompt = isRequest
      ? `Request cancellation of booking ${booking.bookingCode}? An Admin must approve this request.`
      : `Cancel pending booking ${booking.bookingCode}?`
    if (!window.confirm(prompt)) return

    setActionBookingId(booking.id)
    setActionError('')
    setSuccess('')
    try {
      await cancelBooking(booking.id)
      setSuccess(isRequest
        ? `Cancellation requested for ${booking.bookingCode}.`
        : `Booking ${booking.bookingCode} has been cancelled.`)
      try {
        const result = await loadCustomerRentalData()
        setBookings(result.bookings)
        setPaymentStatusError(result.paymentStatusError)
      } catch (refreshError) {
        setActionError(`The cancellation was saved, but the booking list could not be refreshed: ${refreshError.message}`)
      }
    } catch (cancelError) {
      setActionError(cancelError.message || 'The booking could not be cancelled.')
    } finally {
      setActionBookingId(null)
    }
  }

  return (
    <section className="my-bookings-page" aria-labelledby="my-bookings-title">
      <div className="my-bookings-breadcrumb"><span>Portal</span><span>/</span><span>Fleet Ops</span><span>/</span><strong>My Bookings</strong><span className="booking-sync-badge"><i />Live booking data</span></div>

      <header className="my-bookings-header">
        <div>
          <span className="my-bookings-eyebrow"><span className="material-symbols-outlined" aria-hidden="true">receipt_long</span>Fleet Management Center</span>
          <h1 id="my-bookings-title">My Bookings</h1>
          <p>Track the status and schedule of your MECHVO equipment rental requests.</p>
        </div>
        <div className="my-bookings-status-summary" aria-label="Booking status counts">
          <div><span>Approved</span><strong>{counts.approved}</strong></div>
          <div><span>Pending</span><strong>{counts.pending}</strong></div>
          <div><span>Completed</span><strong>{counts.completed}</strong></div>
        </div>
      </header>

      <div className="my-bookings-filterbar">
        <div className="booking-status-tabs" role="tablist" aria-label="Filter bookings by status">
          {bookingStatuses.map((item) => (
            <button key={item.value} className={status === item.value ? 'booking-status-tab is-active' : 'booking-status-tab'} type="button" role="tab" aria-selected={status === item.value} onClick={() => setStatus(item.value)}>
              {item.label}<span>{counts[item.value]}</span>
            </button>
          ))}
        </div>
        <label className="booking-search"><span className="material-symbols-outlined" aria-hidden="true">search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search booking ID, equipment, or site..." aria-label="Search bookings" /></label>
        <label className="booking-category-filter"><span className="sr-only">Filter by equipment category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="all">All Categories</option>
            {categories.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
        <button className="booking-reset-button" type="button" onClick={resetFilters}><span className="material-symbols-outlined" aria-hidden="true">restart_alt</span><span>Reset</span></button>
      </div>

      {loading && <p role="status">Loading your bookings…</p>}
      {error && <p className="booking-api-error" role="alert">{error}</p>}
      {paymentStatusError && <p className="booking-api-error" role="alert">Payment status could not be refreshed: {paymentStatusError}</p>}
      {success && <p className="booking-action-success" role="status">{success}</p>}
      {actionError && <p className="booking-api-error" role="alert">{actionError}</p>}
      {!loading && !error && <div className="my-bookings-results" aria-live="polite">
        {filteredBookings.length > 0 ? filteredBookings.map((booking) => <BookingCard key={`${booking.recordType || 'booking'}-${booking.id}`} booking={booking} onCancel={handleCancellation} pendingActionId={actionBookingId} />) : (
          <div className="my-bookings-empty"><span className="material-symbols-outlined" aria-hidden="true">search_off</span><h2>No bookings found</h2><p>Try changing your search or filters.</p><button type="button" onClick={resetFilters}>Clear All Filters</button></div>
        )}
      </div>}

      <aside className="my-bookings-help-banner"><span className="material-symbols-outlined" aria-hidden="true">support_agent</span><div><h2>Need help modifying an active equipment reservation?</h2><p>Coordinate site transfers or rental extensions with the 24/7 MECHVO Dispatch Desk.</p></div><a href="tel:18005555324">(800) 555-MECH</a></aside>
    </section>
  )
}
