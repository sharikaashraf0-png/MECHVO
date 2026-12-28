function toCents(amount) {
  const parsedAmount = Number(amount ?? 0)
  return Number.isFinite(parsedAmount) ? Math.round(parsedAmount * 100) : 0
}

function fromCents(amount) {
  return amount / 100
}

export function calculatePaymentBalances(bookings, payments) {
  const paidByBooking = new Map()

  for (const payment of payments) {
    if (payment.payment_status !== 'paid') continue
    const bookingId = Number(payment.booking_id)
    paidByBooking.set(
      bookingId,
      (paidByBooking.get(bookingId) || 0) + toCents(payment.amount),
    )
  }

  return bookings.map((booking) => {
    const bookingTotalCents = toCents(booking.total_amount)
    const totalPaidCents = paidByBooking.get(Number(booking.id)) || 0

    return {
      ...booking,
      bookingTotal: fromCents(bookingTotalCents),
      totalPaid: fromCents(totalPaidCents),
      remainingBalance: fromCents(Math.max(bookingTotalCents - totalPaidCents, 0)),
      overpaidAmount: fromCents(Math.max(totalPaidCents - bookingTotalCents, 0)),
    }
  })
}

const payableBookingStatuses = new Set(['approved', 'active', 'completed'])

export function getBookingPaymentAction(booking, payments) {
  const balance = calculatePaymentBalances([booking], payments)[0]
  const paymentAllowedForStatus = payableBookingStatuses.has(booking.booking_status)
    && (!booking.customer_confirmation_required || Boolean(booking.customer_confirmed_at))
  const hasPendingPayment = payments.some(
    (payment) => Number(payment.booking_id) === Number(booking.id)
      && payment.payment_status === 'pending',
  )
  return {
    remainingBalance: balance.remainingBalance,
    eligible: paymentAllowedForStatus
      && balance.remainingBalance > 0
      && !hasPendingPayment,
    hasPendingPayment,
    paymentComplete: paymentAllowedForStatus
      && balance.bookingTotal > 0
      && balance.remainingBalance === 0,
  }
}

export function shouldShowBookingAmountDue(booking, paymentAction, demoPaymentCompleted = false) {
  return Boolean(paymentAction)
    && !demoPaymentCompleted
    && ['approved', 'active', 'completed'].includes(booking?.status)
}

export function getBookingPaymentStatus(booking, payments, available = true, demoPaymentCompleted = false) {
  const bookingPayments = payments.filter(
    (payment) => Number(payment.booking_id) === Number(booking.id),
  )
  const paidTotal = bookingPayments
    .filter((payment) => payment.payment_status === 'paid')
    .reduce((total, payment) => total + toCents(payment.amount), 0)
  const total = toCents(booking.total_amount ?? booking.totalPrice)

  if (total > 0 && paidTotal >= total) return 'Paid · recorded'
  if (demoPaymentCompleted) return 'PAYMENT COMPLETED · DEMO'
  if (!available) return 'Payment status unavailable'
  if (paidTotal > 0) return 'Partially paid · balance remains'
  if (bookingPayments.some((payment) => payment.payment_status === 'pending')) {
    return 'Pending verification'
  }
  if (bookingPayments.some((payment) => payment.payment_status === 'failed')) {
    return 'Payment failed'
  }
  if (bookingPayments.some((payment) => payment.payment_status === 'refunded')) {
    return 'Refunded · balance remains'
  }
  if (booking.booking_status === 'pending') return 'Not due · awaiting approval'
  if (
    booking.booking_status === 'approved'
    && booking.customer_confirmation_required
    && !booking.customer_confirmed_at
  ) {
    return 'Not due · awaiting confirmation'
  }
  if (['rejected', 'cancelled'].includes(booking.booking_status)) return 'No payment due'
  return 'No payment recorded'
}
