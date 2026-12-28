export const CONTRACT_STATUSES = [
  'Draft',
  'Active',
  'Expired',
  'Cancelled',
];

export const ALL_CONTRACTS = 'All Contracts';

const CONTRACT_STATUS_TRANSITIONS = {
  Draft: ['Active', 'Cancelled'],
  Active: ['Expired', 'Cancelled'],
  Expired: [],
  Cancelled: [],
};

function requireId(value, field) {
  if (!Number.isInteger(value) || value <= 0) {
    throw new Error(`The contracts API returned an invalid ${field}.`);
  }

  return value;
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error(`The contracts API returned an invalid ${field}.`);
  }

  return value;
}

function optionalText(value) {
  return typeof value === 'string' ? value : '';
}

function requireDate(value, field) {
  return requireText(value, field);
}

export function mapAdminContract(record) {
  if (!record || typeof record !== 'object') {
    throw new Error('The contracts API returned an invalid contract.');
  }

  const booking = record.booking;
  const customer = booking?.customer;
  const equipment = booking?.equipment;

  if (!booking || !customer || !equipment) {
    throw new Error('The contracts API returned incomplete contract details.');
  }

  if (!CONTRACT_STATUSES.includes(record.status)) {
    throw new Error('The contracts API returned an unsupported contract status.');
  }

  const totalAmount = Number(booking.total_amount);
  if (!Number.isFinite(totalAmount)) {
    throw new Error('The contracts API returned an invalid booking amount.');
  }

  if (!Number.isInteger(record.days_until_expiry)) {
    throw new Error('The contracts API returned invalid expiry information.');
  }

  if (typeof record.expiry_reminder !== 'boolean') {
    throw new Error('The contracts API returned invalid expiry reminder information.');
  }

  return {
    id: requireId(record.id, 'contract ID'),
    contractNumber: requireText(record.contract_number, 'contract number'),
    bookingId: requireId(record.booking_id, 'booking ID'),
    status: record.status,
    createdAt: requireDate(record.created_at, 'creation date'),
    updatedAt: requireDate(record.updated_at, 'updated date'),
    daysUntilExpiry: record.days_until_expiry,
    expiryReminder: record.expiry_reminder,
    booking: {
      id: requireId(booking.id, 'booking ID'),
      status: requireText(booking.booking_status, 'booking status'),
      startDate: requireDate(booking.start_date, 'rental start date'),
      endDate: requireDate(booking.end_date, 'rental end date'),
      totalAmount,
      customer: {
        id: requireId(customer.id, 'customer ID'),
        fullName: requireText(customer.full_name, 'customer name'),
        email: requireText(customer.email, 'customer email'),
        phone: optionalText(customer.phone),
      },
      equipment: {
        id: requireId(equipment.id, 'equipment ID'),
        name: requireText(equipment.name, 'equipment name'),
        category: requireText(equipment.category, 'equipment category'),
        brand: optionalText(equipment.brand),
        model: optionalText(equipment.model),
        location: optionalText(equipment.location),
      },
    },
  };
}

export function buildAdminContractDirectoryRows(
  contractRecords,
  documentRecords,
  bookingRecords,
) {
  if (
    !Array.isArray(contractRecords) ||
    !Array.isArray(documentRecords) ||
    !Array.isArray(bookingRecords)
  ) {
    throw new Error('The contract directory APIs returned an invalid response.');
  }

  const contracts = contractRecords.map(mapAdminContract);
  const agreementsByBooking = new Map();

  for (const document of documentRecords) {
    if (document?.document_type !== 'agreement' || document.booking_id == null) {
      continue;
    }
    if (
      !Number.isInteger(document.id) ||
      document.id <= 0 ||
      !Number.isInteger(document.booking_id) ||
      document.booking_id <= 0 ||
      typeof document.original_filename !== 'string' ||
      typeof document.document_status !== 'string'
    ) {
      throw new Error('The documents API returned an invalid agreement record.');
    }

    const bookingDocuments = agreementsByBooking.get(document.booking_id) || [];
    bookingDocuments.push(document);
    agreementsByBooking.set(document.booking_id, bookingDocuments);
  }

  const contractBookingIds = new Set(contracts.map((contract) => contract.bookingId));
  const rows = contracts.map((contract) => ({
    key: `contract-${contract.id}`,
    contractId: contract.id,
    contractNumber: contract.contractNumber,
    contractStatus: contract.status,
    bookingId: contract.bookingId,
    customerName: contract.booking.customer.fullName,
    customerEmail: contract.booking.customer.email,
    equipmentName: contract.booking.equipment.name,
    equipmentCategory: contract.booking.equipment.category,
    rentalStartDate: contract.booking.startDate,
    rentalEndDate: contract.booking.endDate,
    documents: agreementsByBooking.get(contract.bookingId) || [],
  }));
  const bookingById = new Map(
    bookingRecords
      .filter((booking) => Number.isInteger(booking?.id) && booking.id > 0)
      .map((booking) => [booking.id, booking]),
  );
  const documentOnlyRows = [];

  for (const [bookingId, documents] of agreementsByBooking) {
    if (contractBookingIds.has(bookingId)) continue;
    const booking = bookingById.get(bookingId);
    const document = documents[0];
    documentOnlyRows.push({
      key: `agreement-${bookingId}`,
      contractId: null,
      contractNumber: '',
      contractStatus: '',
      bookingId,
      customerName: document.customer_name || booking?.customer_name || '',
      customerEmail: booking?.customer_email || '',
      equipmentName: document.equipment_name || booking?.equipment_name || '',
      equipmentCategory: booking?.equipment_category || '',
      rentalStartDate: booking?.start_date || '',
      rentalEndDate: booking?.end_date || '',
      documents,
    });
  }

  return [...rows, ...documentOnlyRows];
}

export function getAdminContractsPageState({ loading, error, contracts }) {
  if (loading) return 'loading';
  if (error) return 'error';
  if (contracts.length === 0) return 'empty';
  return 'ready';
}

export function filterAdminContracts(contracts, status, search) {
  const query = search.trim().toLowerCase();

  return contracts.filter((contract) => {
    const matchesStatus =
      status === ALL_CONTRACTS || contract.status === status;
    if (!matchesStatus) return false;
    if (!query) return true;

    const searchableFields = [
      contract.contractNumber,
      String(contract.bookingId),
      contract.booking.customer.fullName,
      contract.booking.customer.email,
      contract.booking.customer.phone,
      contract.booking.equipment.name,
      contract.booking.equipment.category,
    ];

    return searchableFields.some((value) =>
      value.toLowerCase().includes(query),
    );
  });
}

export function getAllowedContractTransitions(status, daysUntilExpiry) {
  const transitions = CONTRACT_STATUS_TRANSITIONS[status] || [];
  if (status === 'Active' && !(daysUntilExpiry < 0)) {
    return transitions.filter((nextStatus) => nextStatus !== 'Expired');
  }
  return transitions;
}

export function getEligibleContractBookings(bookings, contracts) {
  if (!Array.isArray(bookings) || !Array.isArray(contracts)) {
    throw new Error('The bookings API returned an invalid response.');
  }

  const linkedBookingIds = new Set(contracts.map((contract) => contract.bookingId));
  return bookings
    .filter(
      (booking) =>
        typeof booking?.booking_status === 'string' &&
        booking.booking_status.toLowerCase() === 'approved' &&
        Number.isInteger(booking.id) &&
        booking.id > 0 &&
        !linkedBookingIds.has(booking.id),
    )
    .map((booking) => {
      const totalAmount = Number(booking.total_amount);
      if (
        typeof booking.customer_name !== 'string' ||
        typeof booking.equipment_name !== 'string' ||
        typeof booking.start_date !== 'string' ||
        typeof booking.end_date !== 'string' ||
        !Number.isFinite(totalAmount)
      ) {
        throw new Error('The bookings API returned incomplete booking details.');
      }

      return {
        id: booking.id,
        customerName: booking.customer_name,
        equipmentName: booking.equipment_name,
        startDate: booking.start_date,
        endDate: booking.end_date,
        totalAmount,
      };
    });
}

export async function loadEligibleContractBookings(loadBookings, contracts) {
  const bookings = await loadBookings();
  return getEligibleContractBookings(bookings, contracts);
}

export async function createContractAndRefresh({
  bookingId,
  create,
  refresh,
}) {
  const response = await create(bookingId);
  const contract = mapAdminContract(response);
  await refresh();
  return contract;
}

export async function updateContractStatusAndRefresh({
  contractId,
  currentStatus,
  daysUntilExpiry,
  status,
  update,
  refresh,
}) {
  if (
    !getAllowedContractTransitions(currentStatus, daysUntilExpiry).includes(
      status,
    )
  ) {
    throw new Error(
      `A contract cannot move from ${currentStatus} to ${status}.`,
    );
  }

  const response = await update(contractId, status);
  const contract = mapAdminContract(response);
  await refresh(contract);
  return contract;
}

export async function runExclusively(guard, action) {
  if (guard.current) return { skipped: true };

  guard.current = true;
  try {
    return { skipped: false, value: await action() };
  } finally {
    guard.current = false;
  }
}

export function getContractActionError(error) {
  const message =
    error instanceof Error ? error.message : 'The request could not be completed.';

  if (/already exists|duplicate/i.test(message)) {
    return 'A contract already exists for this booking.';
  }

  return message;
}

export function formatContractDate(value) {
  if (!value) return '—';

  const date = new Date(
    /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00` : value,
  );
  if (Number.isNaN(date.getTime())) return '—';

  return new Intl.DateTimeFormat(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function getContractDuration(startDate, endDate) {
  const start = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);

  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 0;
  return Math.max(0, Math.round((end - start) / 86_400_000));
}
