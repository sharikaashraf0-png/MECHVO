import { formatRentalDailyRate } from './rentalListingPrice.js'

export const EQUIPMENT_ASSISTANT_SUGGESTIONS = [
  'I want to prepare land for gardening.',
  'I need equipment for road construction.',
  'I want to dig a foundation.',
  'I need to lift heavy materials.',
]

export const EQUIPMENT_ASSISTANT_WELCOME_MESSAGE = {
  id: 'welcome',
  role: 'assistant',
  text: "Hello! I'm MECHVO AI, your friendly rental companion. Tell me about your project or share a photo of your land or garden. Let's find the right equipment together!",
  showSuggestions: true,
  includeInHistory: false,
}

export const EQUIPMENT_ASSISTANT_OPENING_PLACEHOLDER = 'Tell me about your project or upload a photo...'
export const EQUIPMENT_ASSISTANT_FOLLOW_UP_PLACEHOLDER = 'Ask a follow-up about your equipment or project.'

export function getEquipmentAssistantPlaceholder(messages) {
  return messages.some((message) => message.role === 'customer')
    ? EQUIPMENT_ASSISTANT_FOLLOW_UP_PLACEHOLDER
    : EQUIPMENT_ASSISTANT_OPENING_PLACEHOLDER
}

export function getAssistantHistory(messages, limit = 12) {
  const eligible = messages
    .filter((message) => (
      message.includeInHistory !== false
      && (message.role === 'customer' || message.role === 'assistant')
      && String(message.text || '').trim()
    ))
    .slice(-limit)
  const recent = []
  let totalLength = 0
  for (let index = eligible.length - 1; index >= 0; index -= 1) {
    const message = eligible[index]
    const content = String(message.text || '').trim()
    if (totalLength + content.length > 12_000) break
    recent.push({
      role: message.role === 'customer' ? 'user' : 'assistant',
      content,
    })
    totalLength += content.length
  }
  return recent.reverse()
}

export function buildListingRecommendation(listing) {
  const physicalStock = Number(listing?.physical_stock) || 0
  const availableStock = Number(listing?.available_stock) || 0
  const canBook = Boolean(listing?.can_book) && availableStock > 0
  let availabilityLabel

  if (canBook) {
    availabilityLabel = `${availableStock} available`
  } else if (availableStock === 0) {
    availabilityLabel = physicalStock > 0
      ? 'Enquiry only · no linked units currently available'
      : 'Enquiry only · no linked physical units'
  } else if (listing?.availability_state === 'price_pending'
    || listing?.daily_rate === null
    || listing?.daily_rate === undefined) {
    availabilityLabel = 'Enquiry only · price on request'
  } else {
    availabilityLabel = 'Temporarily unavailable'
  }

  return {
    name: listing?.name || '',
    category: listing?.category || '',
    equipmentSize: listing?.equipment_size || '',
    dailyRateLabel: formatRentalDailyRate(listing?.daily_rate),
    availabilityLabel,
    canBook,
  }
}

export function toggleAssistantOpen(isOpen) {
  return !isOpen
}

export function shouldShowBrowseListings(message) {
  return message?.needsClarification !== true
    && Array.isArray(message?.listings)
    && message.listings.length === 0
}

export function appendAssistantResponse(messages, responseMessage) {
  return [...messages, responseMessage]
}
