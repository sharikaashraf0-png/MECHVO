import { formatRentalAmount } from './rentalListingPrice.js'

export function formatRentalListingDetailPrice(dailyRate) {
  if (dailyRate === null || dailyRate === undefined || dailyRate === '') {
    return 'Price on Request'
  }
  return formatRentalAmount(dailyRate, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function getRentalListingSizeLabel(size) {
  return ['Small', 'Medium', 'Large'].includes(size) ? size : 'Size not provided'
}

export function getRentalListingAvailability(listing) {
  const readCount = (value) => {
    if (value === null || value === undefined || value === '') return null
    const count = Number(value)
    return Number.isFinite(count) && count >= 0 ? count : null
  }
  const physicalStock = readCount(listing?.physical_stock)
  const availableStock = readCount(listing?.available_stock)
  const hasStockCounts = physicalStock !== null && availableStock !== null

  if (listing?.availability_state === 'available' && listing.can_book === true) {
    return {
      label: 'Available today',
      detail: hasStockCounts
        ? `${availableStock} of ${physicalStock} linked physical units are available today.`
        : 'The listing is currently bookable.',
    }
  }

  if (listing?.availability_state === 'price_pending') {
    return { label: 'Price pending', detail: 'A rental price has not been set for this listing.' }
  }

  if (listing?.availability_state === 'request_only' || (hasStockCounts && physicalStock === 0)) {
    return { label: 'Check availability', detail: 'No registered physical units are linked to this listing.' }
  }

  if (hasStockCounts && availableStock === 0) {
    return {
      label: 'Currently unavailable',
      detail: `0 of ${physicalStock} linked physical units are available today.`,
    }
  }

  return { label: 'Currently unavailable', detail: 'This listing is not currently bookable.' }
}
