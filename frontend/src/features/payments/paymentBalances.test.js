import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculatePaymentBalances,
  getBookingPaymentAction,
  getBookingPaymentStatus,
  shouldShowBookingAmountDue,
} from './paymentBalances.js'

test('aggregates multiple paid installments and ignores pending, failed, and refunded records', () => {
  const balances = calculatePaymentBalances(
    [{ id: 12, total_amount: '375.00' }],
    [
      { booking_id: 12, amount: '100.00', payment_status: 'paid' },
      { booking_id: 12, amount: '75.25', payment_status: 'paid' },
      { booking_id: 12, amount: '125.00', payment_status: 'pending' },
      { booking_id: 12, amount: '30.00', payment_status: 'failed' },
      { booking_id: 12, amount: '50.00', payment_status: 'refunded' },
    ],
  )

  assert.deepEqual(
    {
      bookingTotal: balances[0].bookingTotal,
      totalPaid: balances[0].totalPaid,
      remainingBalance: balances[0].remainingBalance,
    },
    { bookingTotal: 375, totalPaid: 175.25, remainingBalance: 199.75 },
  )
})

test('includes bookings without payments and reports historical overpayments without a negative balance', () => {
  const balances = calculatePaymentBalances(
    [
      { id: 1, total_amount: '200.00' },
      { id: 2, total_amount: '100.00' },
    ],
    [{ booking_id: 2, amount: '125.00', payment_status: 'paid' }],
  )

  assert.equal(balances[0].totalPaid, 0)
  assert.equal(balances[0].remainingBalance, 200)
  assert.equal(balances[1].totalPaid, 125)
  assert.equal(balances[1].remainingBalance, 0)
  assert.equal(balances[1].overpaidAmount, 25)
})

test('only offers payment for approved, active, or completed bookings with an outstanding balance', () => {
  const payments = [{ booking_id: 12, amount: '25.00', payment_status: 'paid' }]
  assert.deepEqual(
    getBookingPaymentAction({ id: 12, booking_status: 'approved', total_amount: '100.00' }, payments),
    { remainingBalance: 75, eligible: true, hasPendingPayment: false, paymentComplete: false },
  )
  assert.equal(
    getBookingPaymentAction({ id: 12, booking_status: 'pending', total_amount: '100.00' }, payments).eligible,
    false,
  )
  assert.equal(
    getBookingPaymentAction({ id: 12, booking_status: 'rejected', total_amount: '100.00' }, payments).eligible,
    false,
  )
  assert.equal(
    getBookingPaymentAction({ id: 12, booking_status: 'approved', total_amount: '25.00' }, payments).eligible,
    false,
  )
})

test('requires stored customer confirmation before payments on new confirmation-required bookings', () => {
  const payments = []
  assert.equal(getBookingPaymentAction({ id: 19, booking_status: 'approved', total_amount: '100.00', customer_confirmation_required: true }, payments).eligible, false)
  assert.equal(getBookingPaymentAction({ id: 19, booking_status: 'approved', total_amount: '100.00', customer_confirmation_required: true, customer_confirmed_at: '2026-12-20T10:00:00Z' }, payments).eligible, true)
})

test('prevents offering another payment while a pending payment record exists', () => {
  const action = getBookingPaymentAction(
    { id: 12, booking_status: 'active', total_amount: '100.00' },
    [{ booking_id: 12, amount: '100.00', payment_status: 'pending' }],
  )
  assert.equal(action.hasPendingPayment, true)
  assert.equal(action.eligible, false)
  assert.equal(action.remainingBalance, 100)
})

test('confirms saved payment completion only when eligible paid records cover the booking total', () => {
  const booking = { id: 24, booking_status: 'approved', total_amount: '100.00' }
  assert.equal(getBookingPaymentAction(booking, [
    { booking_id: 24, amount: '60.00', payment_status: 'paid' },
    { booking_id: 24, amount: '40.00', payment_status: 'paid' },
  ]).paymentComplete, true)
  assert.equal(getBookingPaymentAction(booking, [
    { booking_id: 24, amount: '99.99', payment_status: 'paid' },
    { booking_id: 24, amount: '0.01', payment_status: 'pending' },
  ]).paymentComplete, false)
  assert.equal(getBookingPaymentAction(
    { ...booking, booking_status: 'pending' },
    [{ booking_id: 24, amount: '100.00', payment_status: 'paid' }],
  ).paymentComplete, false)
  assert.equal(getBookingPaymentAction(
    { ...booking, booking_status: 'rejected' },
    [{ booking_id: 24, amount: '100.00', payment_status: 'paid' }],
  ).paymentComplete, false)
  assert.equal(getBookingPaymentAction(
    { ...booking, booking_status: 'cancelled' },
    [{ booking_id: 24, amount: '100.00', payment_status: 'paid' }],
  ).paymentComplete, false)
  assert.equal(getBookingPaymentAction(
    { ...booking, booking_status: 'completed' },
    [{ booking_id: 24, amount: '100.00', payment_status: 'paid' }],
  ).paymentComplete, true)
})

test('shows amount due only for payable booking statuses and never after a demo success', () => {
  const paymentAction = { remainingBalance: 100 }
  for (const status of ['approved', 'active', 'completed']) {
    assert.equal(shouldShowBookingAmountDue({ status }, paymentAction), true)
    assert.equal(shouldShowBookingAmountDue({ status }, paymentAction, true), false)
  }
  for (const status of ['pending', 'rejected', 'cancelled']) {
    assert.equal(shouldShowBookingAmountDue({ status }, paymentAction), false)
  }
  assert.equal(shouldShowBookingAmountDue({ status: 'approved' }, null), false)
})

test('reports recorded payments separately and clearly labels demo success', () => {
  const booking = { id: 8, booking_status: 'approved', total_amount: '100.00' }
  assert.equal(getBookingPaymentStatus(booking, []), 'No payment recorded')
  assert.equal(getBookingPaymentStatus(booking, [], true, true), 'PAYMENT COMPLETED · DEMO')
  assert.equal(getBookingPaymentStatus(booking, [], false, true), 'PAYMENT COMPLETED · DEMO')
  assert.equal(getBookingPaymentStatus(booking, [
    { booking_id: 8, amount: '100.00', payment_status: 'paid' },
  ], true, true), 'Paid · recorded')
  assert.equal(getBookingPaymentStatus(booking, [
    { booking_id: 8, amount: '30.00', payment_status: 'paid' },
  ]), 'Partially paid · balance remains')
  assert.equal(getBookingPaymentStatus(booking, [
    { booking_id: 8, amount: '100.00', payment_status: 'pending' },
  ]), 'Pending verification')
})
