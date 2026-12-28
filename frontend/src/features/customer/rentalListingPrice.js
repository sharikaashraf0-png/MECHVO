const createInrFormatter = (minimumFractionDigits = 0, maximumFractionDigits = 0) => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits,
  maximumFractionDigits,
})

const inrDailyRateFormatter = createInrFormatter()

export function formatRentalDailyRate(dailyRate) {
  if (dailyRate === null || dailyRate === undefined || dailyRate === '') {
    return 'Price on Request'
  }

  const amount = Number(dailyRate)
  if (!Number.isFinite(amount) || amount <= 0) return 'Price on Request'

  return `${formatRentalAmount(amount)} / day`
}

export function formatRentalAmount(amount, options = {}) {
  const value = Number(amount)
  if (!Number.isFinite(value) || value < 0) return '—'
  const { minimumFractionDigits = 0, maximumFractionDigits = 0 } = options
  if (minimumFractionDigits === 0 && maximumFractionDigits === 0) {
    return inrDailyRateFormatter.format(value)
  }
  return createInrFormatter(minimumFractionDigits, maximumFractionDigits).format(value)
}
