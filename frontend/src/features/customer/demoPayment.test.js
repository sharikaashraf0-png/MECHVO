import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEMO_CONFIRMED_BOOKINGS_KEY,
  DEMO_PAYMENT_METHODS,
  DEMO_PAYMENT_MODE_NOTICE,
  DEMO_PAYMENT_OUTCOMES,
  DEMO_PAYMENT_RESULT_CONTENT,
  getDemoPaymentResult,
  getDemoBookingConfirmation,
  getDemoPaymentResultPageData,
  hasDemoBookingConfirmation,
  recordDemoBookingConfirmation,
} from './demoPayment.js'
import { clearAuthSession, saveAccessToken } from '../../api/auth.js'

function createMemoryStorage() {
  const values = new Map()
  return {
    getItem: (key) => values.get(key) || null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  }
}

test('successful demo payment stores its booking ID and exact amount', () => {
  const storage = createMemoryStorage()
  recordDemoBookingConfirmation(15, 'Success', storage, 11500)
  recordDemoBookingConfirmation('15', 'Success', storage, 11500)

  assert.equal(hasDemoBookingConfirmation(15, storage), true)
  assert.equal(hasDemoBookingConfirmation(16, storage), false)
  assert.deepEqual(getDemoBookingConfirmation(15, storage), { bookingId: '15', amount: 11500 })
  assert.deepEqual(JSON.parse(storage.getItem(DEMO_CONFIRMED_BOOKINGS_KEY)), [
    { bookingId: '15', amount: 11500 },
  ])
})

test('migrates old session markers to local storage and retains them through logout and login', () => {
  const previousWindow = globalThis.window
  const previousLocalStorage = globalThis.localStorage
  const previousSessionStorage = globalThis.sessionStorage
  const localStorage = createMemoryStorage()
  const sessionStorage = createMemoryStorage()
  sessionStorage.setItem(DEMO_CONFIRMED_BOOKINGS_KEY, JSON.stringify(['19']))
  sessionStorage.setItem('mechvo.auth.accessToken', 'old-token')
  globalThis.localStorage = localStorage
  globalThis.sessionStorage = sessionStorage
  const authEvents = []
  const dispatchEvent = (event) => {
    authEvents.push(event.type)
    return true
  }
  globalThis.window = {
    localStorage,
    sessionStorage,
    dispatchEvent,
  }

  try {
    assert.deepEqual(getDemoBookingConfirmation(19), { bookingId: '19', amount: null })
    recordDemoBookingConfirmation(19, 'Success', undefined, 11500)
    assert.deepEqual(getDemoBookingConfirmation(19), { bookingId: '19', amount: 11500 })

    clearAuthSession()
    assert.equal(sessionStorage.getItem('mechvo.auth.accessToken'), null)
    assert.equal(hasDemoBookingConfirmation(19), true)

    const newSessionStorage = createMemoryStorage()
    globalThis.sessionStorage = newSessionStorage
    globalThis.window = {
      localStorage,
      sessionStorage: newSessionStorage,
      dispatchEvent,
    }
    saveAccessToken('new-token')
    assert.equal(
      newSessionStorage.getItem('mechvo.auth.accessToken'),
      'new-token',
    )
    assert.deepEqual(authEvents, [
      'mechvo-auth-changed',
      'mechvo-auth-changed',
    ])
    assert.equal(hasDemoBookingConfirmation(19), true)
    assert.equal(getDemoBookingConfirmation(19).amount, 11500)
  } finally {
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
    if (previousLocalStorage === undefined) delete globalThis.localStorage
    else globalThis.localStorage = previousLocalStorage
    if (previousSessionStorage === undefined) delete globalThis.sessionStorage
    else globalThis.sessionStorage = previousSessionStorage
  }
})

test('failed and cancelled demo outcomes do not hide Pay Now', () => {
  for (const outcome of ['Failed', 'Cancelled']) {
    const storage = createMemoryStorage()
    recordDemoBookingConfirmation(15, outcome, storage)
    assert.equal(hasDemoBookingConfirmation(15, storage), false)
    assert.equal(storage.getItem(DEMO_CONFIRMED_BOOKINGS_KEY), null)
  }
})

test('demo checkout lists UPI apps, cards, net banking, and wallets', () => {
  assert.deepEqual(DEMO_PAYMENT_METHODS.map(({ value }) => value), ['upi', 'card', 'netbanking', 'wallet'])
  assert.deepEqual(DEMO_PAYMENT_METHODS[0].apps, ['Google Pay', 'PhonePe', 'Paytm'])
})

test('result page data uses the selected booking and its real current outstanding balance', () => {
  const booking = {
    id: 15,
    equipment_name: 'Grass trimmer',
    remainingBalance: 2700,
    totalPaid: 6500,
    bookingTotal: 9200,
    booking_status: 'active',
  }
  const result = getDemoPaymentResultPageData(booking, 'Success', 'UPI - Google Pay')

  assert.equal(result.bookingReference, 'BK-15')
  assert.equal(result.equipmentName, 'Grass trimmer')
  assert.equal(result.amount, 2700)
  assert.equal(result.previouslyRecordedPaid, 6500)
  assert.equal(result.bookingTotal, 9200)
  assert.equal(result.paymentMethod, 'UPI - Google Pay')
  assert.equal(result.message, 'Demo payment successful. No real money was charged.')
  assert.equal(Object.hasOwn(result, 'transactionId'), false)
  assert.equal(booking.remainingBalance, 2700)
  assert.equal(booking.booking_status, 'active')
})

test('full-page result content contains the requested outcome-specific copy and icons', () => {
  assert.equal(DEMO_PAYMENT_MODE_NOTICE, 'DEMO MODE — No real money was charged.')
  assert.deepEqual(DEMO_PAYMENT_RESULT_CONTENT, {
    Success: {
      icon: 'check_circle',
      status: 'PAYMENT COMPLETED · DEMO',
      statusNote: 'LOCAL DEMO RESULT · NO REAL CHARGE',
      heading: 'Payment Successful',
      message: 'Your demo payment was completed successfully.',
    },
    Failed: {
      icon: 'error',
      status: 'FAILED',
      statusNote: 'DEMO RESULT',
      heading: 'Payment Failed',
      message: 'Your demo payment could not be completed.',
    },
    Cancelled: {
      icon: 'cancel',
      status: 'CANCELLED',
      statusNote: 'DEMO RESULT',
      heading: 'Payment Cancelled',
      message: 'You cancelled the demo payment.',
    },
  })
})

test('demo payment outcomes are local confirmations and do not provide payment mutations', () => {
  assert.deepEqual(DEMO_PAYMENT_OUTCOMES, ['Success', 'Failed', 'Cancelled'])
  assert.equal(getDemoPaymentResult('Success').message, 'Demo payment successful. No real money was charged.')
  assert.equal(getDemoPaymentResult('Failed').message, 'Demo payment failed. No real money was charged.')
  assert.equal(getDemoPaymentResult('Cancelled').message, 'Demo payment cancelled. No real money was charged.')
  for (const outcome of DEMO_PAYMENT_OUTCOMES) {
    const result = getDemoPaymentResult(outcome)
    assert.equal(Object.hasOwn(result, 'payment'), false)
    assert.equal(Object.hasOwn(result, 'balance'), false)
    assert.equal(Object.hasOwn(result, 'booking_status'), false)
  }
})
