import assert from 'node:assert/strict'
import test from 'node:test'
import { getCustomerPaymentCheckout } from './customerPaymentCheckout.js'

test('checkout shows the selected booking rate, rental amount, and actual outstanding balance', () => {
  const checkout = getCustomerPaymentCheckout({
    id: 15,
    booking_status: 'approved',
    start_date: '2027-01-01',
    end_date: '2027-01-04',
    daily_rate: '1200.00',
    total_amount: '3600.00',
  }, [{ booking_id: 15, amount: '500.00', payment_status: 'paid' }])

  assert.deepEqual(checkout, {
    bookingReference: 'BK-15',
    dailyRate: 1200,
    rentalAmount: 3600,
    outstandingBalance: 3100,
    eligible: true,
    hasPendingPayment: false,
  })
})
