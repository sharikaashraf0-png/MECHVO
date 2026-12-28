import { formatRentalAmount } from './rentalListingPrice.js'
import { DEMO_PAYMENT_MODE_NOTICE, DEMO_PAYMENT_RESULT_CONTENT } from './demoPayment.js'
import './CustomerDemoPaymentResult.css'

const currency = (amount) => formatRentalAmount(amount, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export default function CustomerDemoPaymentResult({
  booking,
  result,
  onTryAgain,
  onReturnToCheckout,
}) {
  const content = DEMO_PAYMENT_RESULT_CONTENT[result.outcome] || DEMO_PAYMENT_RESULT_CONTENT.Cancelled
  const isSuccess = result.outcome === 'Success'
  const isFailed = result.outcome === 'Failed'

  if (isSuccess) {
    return (
      <main className="customer-demo-success-splash" aria-label="Booking confirmed">
        <div className="customer-demo-success-content">
          <div className="customer-demo-success-circle" aria-hidden="true">
            <svg viewBox="0 0 48 48" focusable="false">
              <path d="m10 25 9 9L38 15" />
            </svg>
          </div>
          <span className="customer-demo-success-status">PAYMENT COMPLETED · DEMO</span>
          <h1>BOOKING CONFIRMED</h1>
          <p className="customer-demo-success-notice">{DEMO_PAYMENT_MODE_NOTICE}</p>
          <dl className="customer-demo-success-details">
            <div><dt>Booking</dt><dd>{result.bookingReference || `BK-${booking.id}`}</dd></div>
            <div><dt>DEMO amount</dt><dd>{currency(result.amount ?? booking.remainingBalance)}</dd></div>
            <div><dt>Previously recorded paid</dt><dd>{currency(result.previouslyRecordedPaid ?? booking.totalPaid ?? 0)}</dd></div>
            <div><dt>Confirmed booking total</dt><dd>{currency(result.bookingTotal ?? booking.bookingTotal ?? booking.totalPrice ?? booking.total_amount ?? 0)}</dd></div>
          </dl>
          <a className="customer-demo-success-link" href={`/customer/my-bookings/${booking.id}`}>Back to Booking Details</a>
        </div>
      </main>
    )
  }

  return (
    <section className={`customer-demo-result-page result-${result.outcome.toLowerCase()}`} aria-labelledby="demo-result-title">
      <section className="customer-demo-result-card">
        <span className="customer-demo-mode-label">DEMO MODE</span>
        <div className="customer-demo-result-status" role="status" aria-label={`${content.status} demo result`}>
          <strong>{content.status}</strong>
          <span>{content.statusNote}</span>
        </div>
        <span className="customer-demo-result-icon material-symbols-outlined" aria-hidden="true">{content.icon}</span>
        <h1 id="demo-result-title">{content.heading}</h1>
        <p className="customer-demo-result-message">{content.message}</p>
        <p className="customer-demo-result-notice">{DEMO_PAYMENT_MODE_NOTICE}</p>
        <dl className="customer-demo-result-details">
          <div><dt>Booking ID</dt><dd>{result.bookingReference || `BK-${booking.id}`}</dd></div>
          {isSuccess && <div><dt>Equipment</dt><dd>{result.equipmentName || booking.equipment_name}</dd></div>}
          {result.paymentMethod && <div><dt>Demo method</dt><dd>{result.paymentMethod}</dd></div>}
          <div><dt>Demo amount</dt><dd>{currency(result.amount ?? booking.remainingBalance)}</dd></div>
        </dl>
        <div className="customer-demo-result-actions">
          {isSuccess && <a className="demo-result-button is-primary" href={`/customer/my-bookings/${booking.id}`}>Back to Booking Details</a>}
          {isFailed && <>
            <button className="demo-result-button is-primary" type="button" onClick={onTryAgain}>Try Again</button>
            <a className="demo-result-button is-secondary" href={`/customer/my-bookings/${booking.id}`}>Back to Booking Details</a>
          </>}
          {!isSuccess && !isFailed && <>
            <button className="demo-result-button is-primary" type="button" onClick={onReturnToCheckout}>Return to Checkout</button>
            <a className="demo-result-button is-secondary" href={`/customer/my-bookings/${booking.id}`}>Back to Booking Details</a>
          </>}
        </div>
      </section>
    </section>
  )
}
