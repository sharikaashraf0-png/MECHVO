export const DEMO_PAYMENT_METHODS = [
  { value: 'upi', label: 'UPI', apps: ['Google Pay', 'PhonePe', 'Paytm'] },
  { value: 'card', label: 'Debit / credit card', apps: [] },
  { value: 'netbanking', label: 'Net banking', apps: [] },
  { value: 'wallet', label: 'Wallet', apps: [] },
]

export const DEMO_PAYMENT_OUTCOMES = ['Success', 'Failed', 'Cancelled']

export const DEMO_CONFIRMED_BOOKINGS_KEY = 'mechvo-demo-confirmed-bookings'

function normalizeConfirmation(value) {
  const bookingId = value && typeof value === 'object' ? value.bookingId : value
  if (bookingId === undefined || bookingId === null) return null
  const parsedAmount = value && typeof value === 'object' && value.amount != null
    ? Number(value.amount)
    : null
  return {
    bookingId: String(bookingId),
    amount: Number.isFinite(parsedAmount) && parsedAmount >= 0 ? parsedAmount : null,
  }
}

function readConfirmations(storage) {
  try {
    const records = JSON.parse(storage.getItem(DEMO_CONFIRMED_BOOKINGS_KEY) || '[]')
    return Array.isArray(records) ? records.map(normalizeConfirmation).filter(Boolean) : []
  } catch {
    return []
  }
}

function resolveConfirmationStorage(storage) {
  if (storage) return storage

  let persistentStorage
  let sessionStorage
  try {
    persistentStorage = globalThis.localStorage
  } catch {
    persistentStorage = null
  }
  try {
    sessionStorage = globalThis.sessionStorage
  } catch {
    sessionStorage = null
  }
  if (!persistentStorage) return sessionStorage

  if (sessionStorage && sessionStorage !== persistentStorage) {
    const sessionConfirmations = readConfirmations(sessionStorage)
    if (sessionConfirmations.length) {
      try {
        const merged = new Map(readConfirmations(persistentStorage)
          .map((record) => [record.bookingId, record]))
        let changed = false
        for (const record of sessionConfirmations) {
          const current = merged.get(record.bookingId)
          if (!current || (current.amount == null && record.amount != null)) {
            merged.set(record.bookingId, record)
            changed = true
          }
        }
        if (changed) {
          persistentStorage.setItem(
            DEMO_CONFIRMED_BOOKINGS_KEY,
            JSON.stringify([...merged.values()]),
          )
        }
      } catch {
        // Keep the existing session marker usable if persistent storage is blocked.
        return sessionStorage
      }
    }
  }
  return persistentStorage
}

export function addDemoBookingConfirmation(bookingId, storage, amount = null) {
  if (bookingId === undefined || bookingId === null) return
  try {
    const targetStorage = resolveConfirmationStorage(storage)
    const records = readConfirmations(targetStorage)
    const normalizedId = String(bookingId)
    const existing = records.find((record) => record.bookingId === normalizedId)
    const parsedAmount = amount == null ? null : Number(amount)
    const confirmation = {
      bookingId: normalizedId,
      amount: Number.isFinite(parsedAmount) && parsedAmount >= 0
        ? parsedAmount
        : existing?.amount ?? null,
    }
    targetStorage.setItem(
      DEMO_CONFIRMED_BOOKINGS_KEY,
      JSON.stringify([
        ...records.filter((record) => record.bookingId !== normalizedId),
        confirmation,
      ]),
    )
  } catch {
    // The confirmation is a visual convenience; storage may be unavailable.
  }
}

export function recordDemoBookingConfirmation(bookingId, outcome, storage, amount = null) {
  if (outcome !== 'Success') return
  addDemoBookingConfirmation(bookingId, storage, amount)
}

export function getDemoBookingConfirmation(bookingId, storage) {
  if (bookingId === undefined || bookingId === null) return null
  try {
    const targetStorage = resolveConfirmationStorage(storage)
    return readConfirmations(targetStorage).find((record) => record.bookingId === String(bookingId)) || null
  } catch {
    return null
  }
}

export function hasDemoBookingConfirmation(bookingId, storage) {
  return Boolean(getDemoBookingConfirmation(bookingId, storage))
}
export const DEMO_PAYMENT_MODE_NOTICE = 'DEMO MODE — No real money was charged.'

export const DEMO_PAYMENT_RESULT_CONTENT = {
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
}

export function getDemoPaymentResult(outcome) {
  if (outcome === 'Success') {
    return {
      outcome,
      message: 'Demo payment successful. No real money was charged.',
    }
  }
  if (outcome === 'Failed') {
    return {
      outcome,
      message: 'Demo payment failed. No real money was charged.',
    }
  }
  return {
    outcome: 'Cancelled',
    message: 'Demo payment cancelled. No real money was charged.',
  }
}

export function getDemoPaymentResultPageData(booking, outcome, paymentMethod) {
  return {
    ...getDemoPaymentResult(outcome),
    bookingReference: `BK-${booking.id}`,
    equipmentName: booking.equipment_name,
    amount: Number(booking.remainingBalance),
    previouslyRecordedPaid: Number(booking.totalPaid ?? 0),
    bookingTotal: Number(booking.bookingTotal ?? booking.totalPrice ?? booking.total_amount ?? 0),
    paymentMethod,
  }
}
