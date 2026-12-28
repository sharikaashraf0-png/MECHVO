import { getBookingPaymentAction } from '../payments/paymentBalances.js'

export function getCustomerPaymentCheckout(booking, payments) {
  const action = getBookingPaymentAction(booking, payments)
  const rentalAmount = Number(booking.total_amount)

  return {
    bookingReference: `BK-${booking.id}`,
    dailyRate: Number(booking.daily_rate),
    rentalAmount,
    outstandingBalance: action.remainingBalance,
    eligible: action.eligible,
    hasPendingPayment: action.hasPendingPayment,
  }
}
