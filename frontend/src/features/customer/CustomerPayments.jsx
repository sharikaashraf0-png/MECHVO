import { useEffect, useMemo, useState } from 'react'
import { fetchPaymentBookings, fetchPayments } from '../../api/payments.js'
import { calculatePaymentBalances } from '../payments/paymentBalances.js'
import CustomerPaymentCheckout from './CustomerPaymentCheckout.jsx'
import CustomerPaymentOverview from './CustomerPaymentOverview.jsx'
import CustomerDemoPaymentResult from './CustomerDemoPaymentResult.jsx'
import {
  getDemoPaymentResultPageData,
  getDemoBookingConfirmation,
  recordDemoBookingConfirmation,
} from './demoPayment.js'
import { formatRentalAmount } from './rentalListingPrice.js'
import './CustomerPayments.css'

export default function CustomerPayments() {
  const [bookings, setBookings] = useState([])
  const [payments, setPayments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [demoResult, setDemoResult] = useState(null)
  const [selectedBookingId] = useState(() => new URLSearchParams(window.location.search).get('bookingId') || '')

  useEffect(() => {
    let active = true
    Promise.all([fetchPaymentBookings(), fetchPayments()])
      .then(([bookingRecords, paymentRecords]) => {
        if (active) {
          setBookings(bookingRecords)
          setPayments(paymentRecords)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Your booking checkout could not be loaded.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  const bookingBalances = useMemo(
    () => calculatePaymentBalances(bookings, payments),
    [bookings, payments],
  )
  const selectedBooking = bookingBalances.find((booking) => String(booking.id) === selectedBookingId)

  function showDemoPaymentResult(outcome, paymentMethod) {
    if (!selectedBooking) return
    recordDemoBookingConfirmation(selectedBooking.id, outcome, undefined, selectedBooking.remainingBalance)
    setDemoResult(getDemoPaymentResultPageData(selectedBooking, outcome, paymentMethod))
  }

  if (!loading && !error && selectedBooking && demoResult?.outcome === 'Success') {
    return <DemoPaymentSuccess booking={selectedBooking} result={demoResult} />
  }

  if (!loading && demoResult && selectedBooking) {
    return (
      <CustomerDemoPaymentResult
        booking={selectedBooking}
        result={demoResult}
        onTryAgain={() => setDemoResult(null)}
        onReturnToCheckout={() => setDemoResult(null)}
      />
    )
  }

  return (
    <section className="customer-payments-page" aria-labelledby="customer-payments-title">
      {loading ? (
        <p className="payments-loading" role="status">Loading selected booking checkout…</p>
      ) : error ? (
        <div className="payments-error-state"><h1>Checkout unavailable</h1><p role="alert">{error}</p></div>
      ) : !selectedBooking ? (
        selectedBookingId ? (
          <div className="payments-error-state">
            <h1>Booking unavailable</h1>
            <p>This booking is not available in your account.</p>
            <a href="/customer/payments">Back to Payments</a>
          </div>
        ) : (
          <CustomerPaymentOverview
            bookings={bookingBalances}
            payments={payments}
          />
        )
      ) : selectedBooking.bookingTotal > 0 && selectedBooking.remainingBalance <= 0 ? (
        <div className="payments-error-state">
          <h1>Payment recorded</h1>
          <p>Saved payment records cover this booking’s balance. No further checkout is available.</p>
          <a href={`/customer/my-bookings/${encodeURIComponent(selectedBooking.id)}`}>Return to Booking Details</a>
        </div>
      ) : getDemoBookingConfirmation(selectedBooking.id) ? (
        <DemoPaymentSuccess
          booking={selectedBooking}
          result={{
            bookingReference: `BK-${selectedBooking.id}`,
            equipmentName: selectedBooking.equipment_name,
            amount: getDemoBookingConfirmation(selectedBooking.id)?.amount,
          }}
        />
      ) : (
        <>
          <header className="customer-payments-header">
            <div>
              <span className="customer-payments-eyebrow">DEMO MODE</span>
              <h1 id="customer-payments-title">Payment Checkout</h1>
              <p>Review the selected booking and run a local payment simulation.</p>
            </div>
          </header>
          <CustomerPaymentCheckout
            booking={selectedBooking}
            payments={payments}
            onSimulateDemoPayment={showDemoPaymentResult}
          />
        </>
      )}
    </section>
  )
}


function DemoPaymentSuccess({ booking, result }) {
  const amount = result.amount == null
    ? 'Amount not stored'
    : formatRentalAmount(result.amount, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })

  return (
    <section className="mechvo-payment-success">
      <div className="mechvo-payment-receipt">
        <span className="mechvo-payment-tick" aria-hidden="true">
          <span className="material-symbols-outlined">check</span>
        </span>

        <span className="mechvo-payment-demo-label">DEMO PAYMENT</span>

        <h1>Payment Successful!</h1>
        <p>Your demo payment has been completed.</p>

        <strong className="mechvo-payment-amount">{amount}</strong>

        <dl className="mechvo-payment-receipt-details">
          <div><dt>Booking ID</dt><dd>{result.bookingReference}</dd></div>
          <div><dt>Equipment</dt><dd>{result.equipmentName}</dd></div>
          {result.paymentMethod && (
            <div><dt>Payment method</dt><dd>{result.paymentMethod}</dd></div>
          )}
          <div><dt>Status</dt><dd className="mechvo-payment-success-status">Successful</dd></div>
        </dl>

        <p className="mechvo-payment-disclaimer">
          No real money was transferred. This simulation does not update database payment records.
        </p>

        <a className="mechvo-payment-primary" href="/customer/my-bookings">
          View My Bookings
        </a>

        <a className="mechvo-payment-secondary"
           href={`/customer/my-bookings/${encodeURIComponent(booking.id)}`}>
          View Booking Details
        </a>

        <a className="mechvo-payment-secondary"
           href="/customer/payments">
          Back to Payments
        </a>
      </div>
    </section>
  )
}
