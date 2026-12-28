import { useState } from 'react'
import { formatRentalAmount } from './rentalListingPrice.js'
import { getCustomerPaymentCheckout } from './customerPaymentCheckout.js'
import { DEMO_PAYMENT_METHODS, DEMO_PAYMENT_OUTCOMES } from './demoPayment.js'

const currency = (amount) => formatRentalAmount(amount, {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export default function CustomerPaymentCheckout({ booking, payments, onSimulateDemoPayment }) {
  const [demoMethod, setDemoMethod] = useState('upi')
  const [upiApp, setUpiApp] = useState('Google Pay')
  const [demoOutcome, setDemoOutcome] = useState('Success')
  const checkout = getCustomerPaymentCheckout(booking, payments)
  const selectedDemoMethod = DEMO_PAYMENT_METHODS.find((method) => method.value === demoMethod)

  function simulateDemoPayment(event) {
    event.preventDefault()
    const paymentMethod = demoMethod === 'upi'
      ? `${selectedDemoMethod.label} - ${upiApp}`
      : selectedDemoMethod.label
    onSimulateDemoPayment(demoOutcome, paymentMethod)
  }

  return (
    <section className="customer-payment-checkout" aria-labelledby="payment-checkout-title">
      <header className="payment-checkout-header">
        <div>
          <span className="customer-payments-eyebrow">Selected booking</span>
          <h2 id="payment-checkout-title">Checkout · {checkout.bookingReference}</h2>
        </div>
        <span className={`customer-payment-status status-${booking.booking_status}`}>{booking.booking_status}</span>
      </header>

      <div className="payment-demo-banner" role="note">
        <strong>DEMO MODE</strong>
        <span>No real money is charged and no payment record is created by this simulation.</span>
      </div>

      <div className="payment-checkout-booking-facts">
        <div><span>Equipment</span><strong>{booking.equipment_name}</strong></div>
        <div><span>Rental dates</span><strong>{paymentDate(booking.start_date)} – {paymentDate(booking.end_date)}</strong></div>
        <div><span>Daily rental rate</span><strong>{currency(checkout.dailyRate)} / day</strong></div>
      </div>

      <div className="payment-checkout-breakdown" aria-label="Booking payment amount">
        <div><span>Rental amount</span><strong>{currency(checkout.rentalAmount)}</strong></div>
        <div className="payment-checkout-outstanding"><span>Outstanding balance</span><strong>{currency(checkout.outstandingBalance)}</strong></div>
      </div>

      {booking.booking_status === 'pending' && <p className="payment-checkout-message" role="status">Demo checkout is available after the booking is approved.</p>}
      {checkout.hasPendingPayment && <p className="payment-checkout-message" role="status">An offline payment request is pending Admin verification. Demo checkout will not affect it.</p>}
      {!checkout.eligible && !checkout.hasPendingPayment && booking.booking_status !== 'pending' && checkout.outstandingBalance > 0 && <p className="payment-checkout-message" role="status">This booking is not currently eligible for checkout.</p>}
      {checkout.outstandingBalance <= 0 && <p className="payment-checkout-message" role="status">There is no outstanding booking balance.</p>}

      {checkout.eligible && !checkout.hasPendingPayment && checkout.outstandingBalance > 0 && (
        <form className="payment-demo-form" onSubmit={simulateDemoPayment}>
          <h3>Choose a demo payment method</h3>
          <label htmlFor="demo-payment-method">Payment method</label>
          <select id="demo-payment-method" value={demoMethod} onChange={(event) => setDemoMethod(event.target.value)}>
            {DEMO_PAYMENT_METHODS.map((method) => <option key={method.value} value={method.value}>{method.label}</option>)}
          </select>
          {demoMethod === 'upi' && <>
            <label htmlFor="demo-upi-app">UPI app</label>
            <select id="demo-upi-app" value={upiApp} onChange={(event) => setUpiApp(event.target.value)}>
              {selectedDemoMethod.apps.map((app) => <option key={app} value={app}>{app}</option>)}
            </select>
          </>}
          <label htmlFor="demo-payment-outcome">Demo outcome</label>
          <select id="demo-payment-outcome" value={demoOutcome} onChange={(event) => setDemoOutcome(event.target.value)}>
            {DEMO_PAYMENT_OUTCOMES.map((outcome) => <option key={outcome} value={outcome}>{outcome}</option>)}
          </select>
          <button type="submit">Simulate Demo Payment</button>
        </form>
      )}
    </section>
  )
}

function paymentDate(value) {
  if (!value) return 'Not recorded'
  const date = new Date(`${value.slice(0, 10)}T12:00:00`)
  if (!Number.isFinite(date.getTime())) return 'Not recorded'
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric' }).format(date)
}
