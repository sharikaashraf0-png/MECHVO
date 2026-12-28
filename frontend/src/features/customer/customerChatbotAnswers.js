const statusDescriptions = {
  pending: 'Pending — your request is waiting for Admin review.',
  approved: 'Approved — Admin approved your request. You will see an update in Notifications.',
  active: 'Active — your rental is in progress.',
  cancellation_requested: 'Cancellation requested — your booking remains approved while Admin reviews the request.',
  cancelled: 'Cancelled — this booking is no longer active.',
  rejected: 'Rejected — Admin did not approve this request.',
  completed: 'Completed — the rental has been completed.',
}

const equipmentSearchStopWords = new Set([
  'a', 'an', 'and', 'are', 'calculate', 'calculated', 'calculation', 'can',
  'cost', 'costs', 'day', 'daily', 'does', 'do', 'equipment', 'estimate',
  'estimated', 'for', 'how', 'i', 'is', 'machine', 'machines', 'me', 'much',
  'of', 'on', 'per', 'please', 'price', 'prices', 'pricing', 'rate', 'rates',
  'rental', 'rentals', 'rent', 'tell', 'the', 'what', 'whats',
])

function normalizeWords(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
}

function equipmentTermsFromQuestion(question) {
  return normalizeWords(question).filter((word) => !equipmentSearchStopWords.has(word))
}

function isCancellationQuestion(query) {
  return /\b(cancel|cancellation|cancelled|canceled)\b/.test(query)
}

function isBookingStatusQuestion(query) {
  return /\b(status|approved|rejected|pending|active|completed|cancelled|canceled)\b/.test(query)
}

function isPriceQuestion(query) {
  return /\b(price|prices|pricing|cost|costs|rate|rates|estimate|estimated|charge|charges)\b/.test(query)
}

function isEquipmentQuestion(query) {
  return /\b(equipment|machine|machines|available|availability|inventory|excavator|crane|dozer|bulldozer|loader)\b/.test(query)
}

function isInventoryQuestion(query) {
  return /\b(equipment|machine|machines|available|availability|inventory)\b/.test(query)
    && !/\b(book|booking|reserve|request)\b/.test(query)
}

function equipmentMatchesTerms(equipment, terms) {
  const recordTerms = new Set(
    normalizeWords(`${equipment.name || ''} ${equipment.category || ''}`)
      .map((word) => word.endsWith('s') && word.length > 4 ? word.slice(0, -1) : word),
  )

  return terms.every((term) => {
    const normalizedTerm = term.endsWith('s') && term.length > 4
      ? term.slice(0, -1)
      : term
    const aliases = normalizedTerm === 'bulldozer'
      ? ['bulldozer', 'dozer']
      : normalizedTerm === 'dozer'
        ? ['dozer', 'bulldozer']
        : normalizedTerm === 'cat'
          ? ['cat', 'caterpillar']
          : [normalizedTerm]
    return aliases.some((alias) => recordTerms.has(alias))
  })
}

function formatDailyRate(value) {
  const rate = Number(value)
  return Number.isFinite(rate)
    ? `$${rate.toLocaleString('en-US', { maximumFractionDigits: 2 })}/day`
    : 'Daily rate not provided'
}

function formatAvailability(value) {
  const labels = {
    available: 'Available',
    rented: 'Rented',
    maintenance: 'Under maintenance',
    unavailable: 'Unavailable',
  }
  const status = String(value || '').toLowerCase()
  return labels[status] || (status ? `Status: ${status}` : 'Status not provided')
}

function formatBookingStatus(value) {
  return statusDescriptions[value] || `Status: ${value || 'not provided'}`
}

function bookingStatusResponse(bookings, question) {
  const approvalExplanation = /\bapproved\b/.test(question)
    ? 'After Admin approves a request, its status becomes Approved. You will see an update in Notifications; the booking may later become Active and then Completed.'
    : ''
  const statusGuide = Object.values(statusDescriptions).join(' ')

  if (!bookings.length) {
    return {
      text: `${approvalExplanation ? `${approvalExplanation} ` : ''}You do not have any bookings yet. ${statusGuide}`,
      actions: [
        { label: 'Browse Equipment', href: '/customer/equipment' },
        { label: 'Booking Request', href: '/customer/book-equipment' },
      ],
    }
  }

  const bookingList = bookings.map((booking) => (
    `BK-${booking.id} — ${booking.equipment_name}, ${booking.start_date} to ${booking.end_date}: ${formatBookingStatus(booking.booking_status)}`
  )).join(' ')

  return {
    text: `${approvalExplanation ? `${approvalExplanation} ` : ''}Your bookings: ${bookingList} Status guide: ${statusGuide}`,
    actions: [
      { label: 'My Bookings', href: '/customer/my-bookings' },
      { label: 'Notifications', href: '/customer/notifications' },
    ],
  }
}

async function equipmentListResponse(listEquipment) {
  const equipment = await listEquipment()
  if (!Array.isArray(equipment)) {
    throw new Error('The equipment response was not in the expected format.')
  }
  if (equipment.length === 0) {
    return {
      text: 'No equipment records are currently listed in MECHVO.',
      actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
    }
  }

  const availableCount = equipment.filter((item) => item.availability_status === 'available').length
  const inventory = equipment.map((item) => (
    `${item.name} — ${formatDailyRate(item.daily_rate)} — ${formatAvailability(item.availability_status)}`
  )).join('; ')
  const availabilityMessage = availableCount
    ? `${availableCount} ${availableCount === 1 ? 'item is' : 'items are'} currently marked Available by the equipment API.`
    : 'No equipment is currently marked Available by the equipment API.'

  return {
    text: `${availabilityMessage} Current inventory: ${inventory}. Availability for your rental dates is checked when you submit a booking request.`,
    actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
  }
}

async function equipmentPriceResponse(question, listEquipment) {
  const terms = equipmentTermsFromQuestion(question)
  if (!terms.length) {
    return {
      text: 'Rental cost is based on the equipment daily rate and the number of rental days. Browse Equipment for current rates, or ask for a specific machine’s daily rate. The final total is calculated when you choose your dates.',
      actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
    }
  }

  const equipment = await listEquipment()
  if (!Array.isArray(equipment)) {
    throw new Error('The equipment response was not in the expected format.')
  }
  const matches = equipment.filter((item) => equipmentMatchesTerms(item, terms))
  if (!matches.length) {
    return {
      text: `I could not find equipment matching “${terms.join(' ')}” in the current equipment list.`,
      actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
    }
  }

  const rates = matches.map((item) => (
    `${item.name}: ${formatDailyRate(item.daily_rate)}; availability: ${formatAvailability(item.availability_status)}`
  )).join(' ')
  return {
    text: `Current rates from MECHVO’s equipment list: ${rates}`,
    actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
  }
}

export function getChatbotLoadingMessage(question) {
  const query = question.toLowerCase()
  if (isBookingStatusQuestion(query)) return 'Loading your bookings…'
  if (isPriceQuestion(query) && equipmentTermsFromQuestion(query).length) {
    return 'Checking current equipment and daily rates…'
  }
  if (isEquipmentQuestion(query)) return 'Checking current equipment…'
  return ''
}

export function getChatbotApiErrorResponse(question, error) {
  const query = question.toLowerCase()
  const message = error?.message || 'Please try again in a moment.'
  if (isBookingStatusQuestion(query)) {
    return {
      text: `I could not load your bookings. ${message}`,
      actions: [{ label: 'My Bookings', href: '/customer/my-bookings' }],
    }
  }
  return {
    text: `I could not load current equipment information. ${message}`,
    actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
  }
}

export async function buildBotResponse(question, { listEquipment, listBookings }) {
  const query = question.toLowerCase()

  if (/support|contact|phone|call|help desk/.test(query)) {
    return {
      text: 'For this demo, you can contact the MECHVO dispatch desk at (800) 555-MECH. The phone link is a sample contact option; no support service is connected to this chat.',
      actions: [{ label: 'Call Sample Support', href: 'tel:18005555324' }],
    }
  }

  if (/payment|pay|invoice|billing/.test(query)) {
    return {
      text: 'Online payment processing is not connected. You can review your payment records on Payments. Rental costs depend on the equipment daily rate and rental days.',
      actions: [{ label: 'Payments', href: '/customer/payments' }, { label: 'Browse Equipment', href: '/customer/equipment' }],
    }
  }

  if (/return|pickup|pick up|end date|extend/.test(query)) {
    return {
      text: 'Check the end date in My Bookings and prepare the equipment for the agreed pickup. If you need an extension, contact the rental team to confirm availability. This chat cannot schedule a pickup or change a booking.',
      actions: [{ label: 'My Bookings', href: '/customer/my-bookings' }, { label: 'Notifications', href: '/customer/notifications' }],
    }
  }

  if (isCancellationQuestion(query)) {
    return {
      text: 'You can cancel a Pending booking directly from My Bookings. For an Approved booking, submit a cancellation request; an Admin must approve it. If your request is already waiting for Admin review, wait for the decision. Active, Completed, and Rejected bookings cannot be cancelled.',
      actions: [{ label: 'My Bookings', href: '/customer/my-bookings' }],
    }
  }

  if (isBookingStatusQuestion(query)) {
    const bookings = await listBookings()
    if (!Array.isArray(bookings)) {
      throw new Error('The bookings response was not in the expected format.')
    }
    return bookingStatusResponse(bookings, query)
  }

  if (isPriceQuestion(query)) {
    return equipmentPriceResponse(query, listEquipment)
  }

  if (isInventoryQuestion(query)) {
    return equipmentListResponse(listEquipment)
  }

  if (/\b(book|booking|reserve|request|rent|rental)\b/.test(query)) {
    return {
      text: 'To request a rental, browse equipment and choose a machine marked Available. Select Book Now, choose your start and end dates, then submit the request. It is saved to your account as Pending for Admin review. Availability is checked again when you submit. Track updates in My Bookings.',
      actions: [
        { label: 'Browse Equipment', href: '/customer/equipment' },
        { label: 'Booking Request', href: '/customer/book-equipment' },
        { label: 'My Bookings', href: '/customer/my-bookings' },
      ],
    }
  }

  if (isEquipmentQuestion(query)) {
    return equipmentListResponse(listEquipment)
  }

  return {
    text: 'I can help with live equipment availability and rates, booking steps, your booking status, payments, returns, and general rental questions. Choose a quick question below or try rephrasing.',
    actions: [{ label: 'Browse Equipment', href: '/customer/equipment' }],
  }
}
