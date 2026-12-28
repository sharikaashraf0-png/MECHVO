const inrDailyRateFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
})

export function formatAdminDailyRate(dailyRate) {
  if (dailyRate === null || dailyRate === undefined || dailyRate === '') {
    return 'Price on Request'
  }

  const amount = Number(dailyRate)
  if (!Number.isFinite(amount) || amount <= 0) return 'Price on Request'

  return `${inrDailyRateFormatter.format(amount)} / day`
}

export function parsePositiveAdminDailyRate(value) {
  if (typeof value !== 'string' && typeof value !== 'number') {
    throw new Error('Enter a daily rental price before saving.')
  }

  const cleaned = String(value).trim()
  if (!cleaned) throw new Error('Enter a daily rental price before saving.')
  if (!/^-?(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(cleaned)) {
    throw new Error('Enter a valid numeric price with up to two decimal places.')
  }

  const amount = Number(cleaned)
  if (!Number.isFinite(amount)) {
    throw new Error('Enter a valid numeric price with up to two decimal places.')
  }
  if (amount <= 0) {
    throw new Error('Daily rental price must be greater than zero.')
  }

  return amount
}
