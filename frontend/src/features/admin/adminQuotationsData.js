export const QUOTATION_STATUSES = [
  'Draft',
  'Sent',
  'Accepted',
  'Rejected',
]

export const ALL_QUOTATIONS = 'All'

const QUOTATION_STATUS_ACTIONS = {
  Draft: [{ status: 'Sent', label: 'Mark as Sent' }],
  Sent: [
    { status: 'Accepted', label: 'Accept Quotation' },
    { status: 'Rejected', label: 'Reject Quotation' },
  ],
  Accepted: [],
  Rejected: [],
}

const moneyFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function requireMoneyCents(value, field) {
  const text = String(value ?? '').trim() || '0'
  if (!/^\d+(?:\.\d{1,2})?$/.test(text)) {
    throw new Error(`${field} must be a non-negative amount with up to 2 decimals.`)
  }

  const [whole, fraction = ''] = text.split('.')
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  if (!Number.isSafeInteger(cents)) {
    throw new Error(`${field} is outside the supported amount range.`)
  }
  return cents
}

function requirePositiveId(value, field) {
  const id = Number(value)
  if (!Number.isInteger(id) || id <= 0) {
    throw new Error(`Select a valid ${field}.`)
  }
  return id
}

function parseIsoDate(value, field) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(new Date(`${value}T00:00:00Z`).getTime()) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  ) {
    throw new Error(`Enter a valid ${field}.`)
  }
  return value
}

export function getLocalDateInputValue(date = new Date()) {
  const localDate = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return localDate.toISOString().slice(0, 10)
}

export function addDaysToDateInput(value, days) {
  const date = new Date(`${parseIsoDate(value, 'date')}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export async function loadQuotationFormOptions(loadCustomers, loadEquipment) {
  const [customerRecords, equipmentRecords] = await Promise.all([
    loadCustomers(),
    loadEquipment(),
  ])
  if (!Array.isArray(customerRecords)) {
    throw new Error('The customer response was not in the expected format.')
  }
  if (!Array.isArray(equipmentRecords)) {
    throw new Error('The equipment response was not in the expected format.')
  }

  const customers = customerRecords
    .filter((record) => record?.is_active === true)
    .map((record) => ({
      id: requireId(record.id, 'customer ID'),
      name: requireText(record.full_name, 'customer name'),
      email: requireText(record.email, 'customer email'),
      phone: optionalText(record.phone),
      companyName: optionalText(record.company_name),
    }))

  const equipment = equipmentRecords
    .filter((record) => record?.availability_status === 'available')
    .map((record) => ({
      id: requireId(record.id, 'equipment ID'),
      name: requireText(record.name, 'equipment name'),
      category: requireText(record.category, 'equipment category'),
      dailyRate: requireAmount(record.daily_rate, 'equipment daily rate'),
    }))

  return { customers, equipment }
}

export function calculateQuotationEstimate(form, equipment, today = getLocalDateInputValue()) {
  const startDate = parseIsoDate(form.rentalStartDate, 'rental start date')
  const endDate = parseIsoDate(form.rentalEndDate, 'rental end date')
  if (startDate < today) {
    throw new Error('The rental start date cannot be in the past.')
  }
  const rentalDays = Math.round(
    (new Date(`${endDate}T00:00:00Z`) - new Date(`${startDate}T00:00:00Z`)) /
      86_400_000,
  )
  if (rentalDays <= 0) {
    throw new Error('The rental end date must be after the start date.')
  }

  const dailyRateCents = requireMoneyCents(equipment.dailyRate, 'Daily rate')
  if (dailyRateCents <= 0) {
    throw new Error('The selected equipment has an invalid daily rate.')
  }
  const transportationCents = requireMoneyCents(
    form.transportationCharge,
    'Transportation charge',
  )
  const mobilizationCents = requireMoneyCents(
    form.mobilizationCharge,
    'Mobilization charge',
  )
  const otherChargesCents = requireMoneyCents(form.otherCharges, 'Other charges')
  const discountCents = requireMoneyCents(form.discount, 'Discount')
  const rentalSubtotalCents = dailyRateCents * rentalDays
  const beforeDiscountCents =
    rentalSubtotalCents +
    transportationCents +
    mobilizationCents +
    otherChargesCents
  if (
    !Number.isSafeInteger(beforeDiscountCents) ||
    beforeDiscountCents > 99_999_999_999_999
  ) {
    throw new Error('The calculated quotation exceeds the supported amount.')
  }
  if (discountCents > beforeDiscountCents) {
    throw new Error('Discount cannot exceed the amount before discount.')
  }

  return {
    rentalDays,
    rentalSubtotalCents,
    additionalChargesCents:
      transportationCents + mobilizationCents + otherChargesCents,
    discountCents,
    totalCents: beforeDiscountCents - discountCents,
  }
}

export function buildQuotationCreatePayload(form, equipment, today) {
  calculateQuotationEstimate(form, equipment, today)
  return {
    customer_id: requirePositiveId(form.customerId, 'customer'),
    equipment_id: requirePositiveId(form.equipmentId, 'equipment item'),
    rental_start_date: form.rentalStartDate,
    rental_end_date: form.rentalEndDate,
    transportation_charge: (requireMoneyCents(
      form.transportationCharge,
      'Transportation charge',
    ) / 100).toFixed(2),
    mobilization_charge: (requireMoneyCents(
      form.mobilizationCharge,
      'Mobilization charge',
    ) / 100).toFixed(2),
    other_charges: (requireMoneyCents(form.otherCharges, 'Other charges') / 100).toFixed(2),
    discount: (requireMoneyCents(form.discount, 'Discount') / 100).toFixed(2),
    ...(form.notes.trim() ? { notes: form.notes.trim() } : {}),
  }
}

export async function createQuotationAndRefresh({ payload, create, refresh }) {
  const response = await create(payload)
  const quotation = mapAdminQuotation(response)
  try {
    await refresh(quotation)
    return { quotation, refreshed: true, refreshError: '' }
  } catch (error) {
    return {
      quotation,
      refreshed: false,
      refreshError:
        error instanceof Error
          ? error.message
          : 'The quotation list could not be refreshed.',
    }
  }
}

export function getQuotationStatusActions(status) {
  return QUOTATION_STATUS_ACTIONS[status] || []
}

export async function updateQuotationStatusAndRefresh({
  quotation,
  status,
  update,
  refresh,
}) {
  const allowedActions = getQuotationStatusActions(quotation.status)
  if (!allowedActions.some((action) => action.status === status)) {
    throw new Error(
      `A quotation cannot move from ${quotation.status} to ${status}.`,
    )
  }

  const response = await update(quotation.id, status)
  const updatedQuotation = mapAdminQuotation(response)
  try {
    await refresh(updatedQuotation)
    return {
      quotation: updatedQuotation,
      refreshed: true,
      refreshError: '',
    }
  } catch (error) {
    return {
      quotation: updatedQuotation,
      refreshed: false,
      refreshError:
        error instanceof Error
          ? error.message
          : 'The quotation list could not be refreshed.',
    }
  }
}

export async function runQuotationActionExclusively(guard, action) {
  if (guard.current) return { skipped: true }
  guard.current = true
  try {
    return { skipped: false, value: await action() }
  } finally {
    guard.current = false
  }
}

export function formatQuotationMoneyCents(cents) {
  return formatQuotationMoney(cents / 100)
}

export function formatQuotationMoney(value) {
  const amount = Number(value)
  return moneyFormatter.format(Number.isFinite(amount) ? amount : 0)
}

function requireId(value, field) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`The quotations API returned an invalid ${field}.`)
  }

  return value
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`The quotations API returned an invalid ${field}.`)
  }

  return value
}

function optionalText(value) {
  return typeof value === 'string' ? value : ''
}

function requireAmount(value, field) {
  if (
    (typeof value !== 'number' && typeof value !== 'string') ||
    (typeof value === 'string' && value.trim() === '')
  ) {
    throw new Error(`The quotations API returned an invalid ${field}.`)
  }

  const amount = Number(value)
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error(`The quotations API returned an invalid ${field}.`)
  }

  return amount
}

function requireDate(value, field) {
  if (
    typeof value !== 'string' ||
    Number.isNaN(new Date(value).getTime())
  ) {
    throw new Error(`The quotations API returned an invalid ${field}.`)
  }

  return value
}

export function mapAdminQuotation(record) {
  if (!record || typeof record !== 'object') {
    throw new Error('The quotations API returned an invalid quotation.')
  }

  const customer = record.customer
  const equipment = record.equipment

  if (!customer || !equipment) {
    throw new Error('The quotations API returned incomplete quotation details.')
  }
  const customerId = requireId(record.customer_id, 'customer ID')
  const relatedCustomerId = requireId(customer.id, 'customer ID')
  if (customerId !== relatedCustomerId) {
    throw new Error('The quotation customer did not match its related customer.')
  }

  if (!QUOTATION_STATUSES.includes(record.status)) {
    throw new Error('The quotations API returned an unsupported quotation status.')
  }

  if (!Number.isInteger(record.rental_days) || record.rental_days <= 0) {
    throw new Error('The quotations API returned an invalid rental duration.')
  }

  return {
    id: requireId(record.id, 'quotation ID'),
    quotationNumber: requireText(record.quotation_number, 'quotation number'),
    customerId,
    equipmentId: requireId(record.equipment_id, 'equipment ID'),
    bookingId: record.booking_id == null
      ? null
      : requireId(record.booking_id, 'booking ID'),
    rentalStartDate: requireDate(record.rental_start_date, 'rental start date'),
    rentalEndDate: requireDate(record.rental_end_date, 'rental end date'),
    estimatedDeliveryDate: record.estimated_delivery_date == null
      ? null
      : requireDate(record.estimated_delivery_date, 'estimated delivery date'),
    dailyRate: requireAmount(record.daily_rate, 'daily rate'),
    rentalDays: record.rental_days,
    rentalSubtotal: requireAmount(record.rental_subtotal, 'rental subtotal'),
    transportationCharge: requireAmount(
      record.transportation_charge,
      'transportation charge',
    ),
    mobilizationCharge: requireAmount(
      record.mobilization_charge,
      'mobilization charge',
    ),
    otherCharges: requireAmount(record.other_charges, 'other charges'),
    discount: requireAmount(record.discount, 'discount'),
    totalAmount: requireAmount(record.total_amount, 'total amount'),
    status: record.status,
    notes: optionalText(record.notes),
    createdAt: requireDate(record.created_at, 'creation date'),
    updatedAt: requireDate(record.updated_at, 'updated date'),
    customer: {
      id: relatedCustomerId,
      fullName: requireText(customer.full_name, 'customer name'),
      email: requireText(customer.email, 'customer email'),
      phone: optionalText(customer.phone),
      companyName: optionalText(customer.company_name),
    },
    equipment: {
      id: requireId(equipment.id, 'equipment ID'),
      name: requireText(equipment.name, 'equipment name'),
      category: requireText(equipment.category, 'equipment category'),
      brand: optionalText(equipment.brand),
      model: optionalText(equipment.model),
      location: optionalText(equipment.location),
      dailyRate: requireAmount(equipment.daily_rate, 'equipment daily rate'),
      availabilityStatus: requireText(
        equipment.availability_status,
        'equipment availability status',
      ),
    },
  }
}

export function getAdminQuotationsPageState({ loading, error, quotations }) {
  if (loading) return 'loading'
  if (error) return 'error'
  if (quotations.length === 0) return 'empty'
  return 'ready'
}

export function filterAdminQuotations(quotations, status, search) {
  const query = search.trim().toLowerCase()

  return quotations.filter((quotation) => {
    if (status !== ALL_QUOTATIONS && quotation.status !== status) {
      return false
    }

    if (!query) return true

    const searchableFields = [
      quotation.quotationNumber,
      String(quotation.id),
      `QT-${quotation.id}`,
      String(quotation.bookingId ?? ''),
      quotation.bookingId == null ? '' : `BK-${quotation.bookingId}`,
      quotation.customer.fullName,
      quotation.customer.email,
      quotation.customer.companyName,
      quotation.equipment.name,
      quotation.equipment.category,
    ]

    return searchableFields.some((value) =>
      value.toLowerCase().includes(query),
    )
  })
}

export function getAdminQuotationBookingHref(quotation) {
  if (!Number.isInteger(quotation?.bookingId) || quotation.bookingId <= 0) {
    return null
  }
  return `/admin/bookings?bookingId=${encodeURIComponent(quotation.bookingId)}`
}

export function countAdminQuotations(quotations) {
  return quotations.reduce(
    (counts, quotation) => {
      counts.all += 1
      counts[quotation.status.toLowerCase()] += 1
      return counts
    },
    { all: 0, draft: 0, sent: 0, accepted: 0, rejected: 0 },
  )
}

export function sumAdminQuotationTotals(quotations) {
  const totalCents = quotations.reduce(
    (sum, quotation) => sum + Math.round(quotation.totalAmount * 100),
    0,
  )
  return totalCents / 100
}

export function formatQuotationDate(
  value,
  options = { month: 'short', day: 'numeric', year: 'numeric' },
) {
  if (!value) return '—'

  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value,
  )
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(undefined, options).format(date)
}

