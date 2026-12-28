
import { useState } from 'react'
import { getBookingPaymentAction, getBookingPaymentStatus } from '../payments/paymentBalances.js'
import { getDemoBookingConfirmation } from './demoPayment.js'
import { formatRentalAmount } from './rentalListingPrice.js'

const money = (value) => value == null
  ? 'Not recorded'
  : formatRentalAmount(value, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })

export default function CustomerPaymentOverview({ bookings, payments }) {
  const [filter, setFilter] = useState('all')

  const rows = bookings.map((booking) => {
    const action = getBookingPaymentAction(booking, payments)
    const demo = getDemoBookingConfirmation(booking.id)

    const state = booking.bookingTotal > 0 && action.remainingBalance === 0
      ? 'recorded'
      : demo
        ? 'demo'
        : action.hasPendingPayment
          ? 'pending'
          : action.eligible
            ? 'payable'
            : 'other'

    return { booking, action, demo, state }
  }).sort((a, b) => Number(b.booking.id) - Number(a.booking.id))

  const recordedPaid = payments
    .filter(payment => payment.payment_status === 'paid')
    .reduce((sum, payment) => sum + Math.round(Number(payment.amount) * 100), 0) / 100

  const visible = rows.filter(row =>
    filter === 'all'
    || row.state === filter
    || (filter === 'completed' && ['demo', 'recorded'].includes(row.state))
  )

  return (
    <div className="mechvo-payment-center">
      <header className="customer-payments-header">
        <div>
          <h1 id="customer-payments-title">Payments</h1>
          <p>Manage rental payments and review your payment history.</p>
        </div>
        <a href="/customer/my-bookings">My Bookings</a>
      </header>

      <div className="mechvo-payment-stats">
        <div>
          <span>Ready to pay</span>
          <strong>{rows.filter(row => row.state === 'payable').length}</strong>
        </div>
        <div>
          <span>Pending verification</span>
          <strong>{rows.filter(row => row.action.hasPendingPayment).length}</strong>
        </div>
        <div>
          <span>Demo completed</span>
          <strong>{rows.filter(row => Boolean(row.demo)).length}</strong>
        </div>
        <div>
          <span>Recorded payments</span>
          <strong>{money(recordedPaid)}</strong>
        </div>
      </div>

      <section className="mechvo-payment-section">
        <div className="mechvo-payment-section-heading">
          <h2>Booking payments</h2>
          <span>{rows.length} bookings</span>
        </div>

        <nav className="mechvo-payment-filters" aria-label="Filter booking payments">
          {[
            ['all', 'All'],
            ['payable', 'To pay'],
            ['pending', 'Pending verification'],
            ['completed', 'Completed'],
          ].map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
            >
              {label}
            </button>
          ))}
        </nav>

        {!visible.length && (
          <div className="mechvo-payment-empty">
            <p>{rows.length ? 'No matching booking payments.' : 'No bookings yet.'}</p>
            {!rows.length && <a href="/customer/equipment">Browse Equipment</a>}
          </div>
        )}

        {visible.map(({ booking, action, demo, state }) => {
          const checkoutUrl = `/customer/payments?bookingId=${encodeURIComponent(booking.id)}`
          const detailsUrl = `/customer/my-bookings/${encodeURIComponent(booking.id)}`
          const status = state === 'demo'
            ? 'Demo payment completed'
            : state === 'pending'
              ? 'Pending verification'
              : getBookingPaymentStatus(booking, payments)

          return (
            <article className="mechvo-payment-booking" key={booking.id}>
              <div className="mechvo-payment-machine">
                <span className="material-symbols-outlined" aria-hidden="true">
                  receipt_long
                </span>
                <div>
                  <strong>{booking.equipment_name}</strong>
                  <small>BK-{booking.id}</small>
                  <small>{booking.start_date} - {booking.end_date}</small>
                </div>
              </div>

              <div>
                <span className={`mechvo-payment-state state-${state}`}>
                  {status}
                </span>
                <small className="mechvo-payment-row-note">
                  {state === 'demo'
                    ? 'Demo only. No real money transferred.'
                    : `Rental total: ${money(booking.bookingTotal)}`}
                </small>
                {state === 'demo' && action.hasPendingPayment && (
                  <small className="mechvo-payment-row-note">
                    A recorded payment request is also pending verification.
                  </small>
                )}
              </div>

              <div className="mechvo-payment-value">
                <small>
                  {state === 'demo' ? 'Simulated amount' : 'Rental amount'}
                </small>
                <strong>{money(
                  state === 'demo' ? demo.amount : booking.bookingTotal
                )}</strong>
              </div>

              <div className="mechvo-payment-row-actions">
                {state === 'payable' && (
                  <a className="payment-center-primary" href={checkoutUrl}>
                    Pay Now - {money(action.remainingBalance)}
                  </a>
                )}
                {state === 'demo' && (
                  <a className="payment-center-primary" href={checkoutUrl}>
                    View Demo Receipt
                  </a>
                )}
                <a href={detailsUrl}>Booking Details</a>
              </div>
            </article>
          )
        })}
      </section>

      <section className="mechvo-payment-section">
        <div className="mechvo-payment-section-heading">
          <h2>Payment history</h2>
          <span>Server-recorded transactions</span>
        </div>

        {!payments.length ? (
          <div className="mechvo-payment-empty">
            No recorded payment transactions.
          </div>
        ) : (
          <div className="mechvo-payment-table-wrap">
            <table className="mechvo-payment-history">
              <thead>
                <tr>
                  <th>Booking</th>
                  <th>Payment method</th>
                  <th>Amount</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {payments.map(payment => (
                  <tr key={payment.id}>
                    <td>BK-{payment.booking_id}</td>
                    <td>{payment.payment_method}</td>
                    <td>{money(payment.amount)}</td>
                    <td>{payment.payment_status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <h3>Demo payment history</h3>

        {rows.filter(row => row.demo).length === 0 ? (
          <p className="mechvo-payment-empty">No demo payments on this browser.</p>
        ) : rows.filter(row => row.demo).map(({ booking, demo, state }) => (
          <div className="mechvo-payment-demo-history" key={booking.id}>
            <div>
              <strong>{booking.equipment_name}</strong>
              <small>BK-{booking.id} | Demo successful</small>
            </div>
            <strong>{money(demo.amount)}</strong>
            {state === 'demo' && (
              <a href={`/customer/payments?bookingId=${encodeURIComponent(booking.id)}`}>
                View Receipt
              </a>
            )}
          </div>
        ))}

        <p className="mechvo-payment-row-note">
          Demo transactions are saved in this browser only and do not change
          recorded server payments.
        </p>
      </section>
    </div>
  )
}
