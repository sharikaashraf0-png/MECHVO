import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ALL_CONTRACTS,
  buildAdminContractDirectoryRows,
  createContractAndRefresh,
  filterAdminContracts,
  getAllowedContractTransitions,
  getAdminContractsPageState,
  getContractDuration,
  getContractActionError,
  getEligibleContractBookings,
  loadEligibleContractBookings,
  mapAdminContract,
  runExclusively,
  updateContractStatusAndRefresh,
} from './adminContractsData.js';

const apiContract = {
  id: 12,
  contract_number: 'CTR-2025-0012',
  booking_id: 48,
  status: 'Active',
  created_at: '2025-01-03T10:00:00',
  updated_at: '2025-01-03T10:00:00',
  days_until_expiry: 8,
  expiry_reminder: true,
  booking: {
    id: 48,
    booking_status: 'Approved',
    start_date: '2025-01-05',
    end_date: '2025-01-20',
    total_amount: '1250.00',
    customer: {
      id: 7,
      full_name: 'Alex Customer',
      email: 'alex@example.com',
      phone: '+1 555 0100',
    },
    equipment: {
      id: 9,
      name: 'CAT 320 Hydraulic Excavator',
      category: 'Excavator',
      brand: 'Caterpillar',
      model: '320',
      location: 'North Yard',
    },
  },
};

test('maps API contract fields into safe display data', () => {
  const contract = mapAdminContract(apiContract);

  assert.equal(contract.id, 12);
  assert.equal(contract.contractNumber, 'CTR-2025-0012');
  assert.equal(contract.bookingId, 48);
  assert.equal(contract.booking.customer.fullName, 'Alex Customer');
  assert.equal(contract.booking.equipment.name, 'CAT 320 Hydraulic Excavator');
  assert.equal(contract.booking.totalAmount, 1250);
  assert.equal(contract.daysUntilExpiry, 8);
  assert.equal(contract.expiryReminder, true);
  assert.equal('quotationId' in contract, false);
  assert.equal('companyName' in contract.booking.customer, false);
});

test('rejects incomplete or malformed contract API responses', () => {
  assert.throws(
    () => mapAdminContract({ ...apiContract, status: 'Pending' }),
    /unsupported contract status/,
  );
  assert.throws(
    () => mapAdminContract({ ...apiContract, booking: null }),
    /incomplete contract details/,
  );
});

test('lists persisted contracts and agreement documents without inventing contract records', () => {
  const rows = buildAdminContractDirectoryRows(
    [apiContract],
    [
      {
        id: 21,
        booking_id: 48,
        document_type: 'agreement',
        original_filename: 'rental-agreement.pdf',
        document_status: 'issued',
      },
      {
        id: 22,
        booking_id: 49,
        document_type: 'agreement',
        original_filename: 'signed-agreement.pdf',
        document_status: 'approved',
        customer_name: 'Sam Client',
        equipment_name: 'Mobile Crane',
      },
      {
        id: 23,
        booking_id: 48,
        document_type: 'invoice',
        original_filename: 'invoice.pdf',
        document_status: 'issued',
      },
    ],
    [
      {
        id: 49,
        customer_name: 'Sam Client',
        customer_email: 'sam@example.com',
        equipment_name: 'Mobile Crane',
        equipment_category: 'Cranes',
        start_date: '2025-02-01',
        end_date: '2025-02-05',
      },
    ],
  )

  assert.equal(rows.length, 2)
  assert.equal(rows[0].contractNumber, apiContract.contract_number)
  assert.equal(rows[0].contractStatus, 'Active')
  assert.deepEqual(rows[0].documents.map((document) => document.id), [21])
  assert.equal(rows[1].contractId, null)
  assert.equal(rows[1].bookingId, 49)
  assert.equal(rows[1].customerName, 'Sam Client')
  assert.equal(rows[1].rentalStartDate, '2025-02-01')
  assert.deepEqual(rows[1].documents.map((document) => document.id), [22])
})

test('returns no contract rows when no contract or agreement records exist', () => {
  assert.deepEqual(buildAdminContractDirectoryRows([], [], []), [])
})

test('reports loading, error, empty and ready list states', () => {
  assert.equal(
    getAdminContractsPageState({
      loading: true,
      error: '',
      contracts: [],
    }),
    'loading',
  );
  assert.equal(
    getAdminContractsPageState({
      loading: false,
      error: 'Request failed',
      contracts: [],
    }),
    'error',
  );
  assert.equal(
    getAdminContractsPageState({
      loading: false,
      error: '',
      contracts: [],
    }),
    'empty',
  );
  assert.equal(
    getAdminContractsPageState({
      loading: false,
      error: '',
      contracts: [mapAdminContract(apiContract)],
    }),
    'ready',
  );
});

test('filters real contracts by status and searchable API fields', () => {
  const active = mapAdminContract(apiContract);
  const draft = mapAdminContract({
    ...apiContract,
    id: 13,
    contract_number: 'CTR-2025-0013',
    booking_id: 49,
    status: 'Draft',
    expiry_reminder: false,
    booking: {
      ...apiContract.booking,
      id: 49,
      customer: { ...apiContract.booking.customer, full_name: 'Sam Client' },
    },
  });

  assert.deepEqual(filterAdminContracts([active, draft], 'Active', ''), [
    active,
  ]);
  assert.deepEqual(
    filterAdminContracts([active, draft], ALL_CONTRACTS, 'CTR-2025-0012'),
    [active],
  );
  assert.deepEqual(
    filterAdminContracts([active, draft], ALL_CONTRACTS, 'sam client'),
    [draft],
  );
});

test('calculates rental duration from the linked booking dates', () => {
  assert.equal(getContractDuration('2025-01-05', '2025-01-20'), 15);
});

const apiBooking = (id, status = 'approved') => ({
  id,
  booking_status: status,
  customer_name: `Customer ${id}`,
  equipment_name: `Equipment ${id}`,
  start_date: '2025-02-01',
  end_date: '2025-02-05',
  total_amount: '800.00',
});

test('loads eligible Approved bookings and excludes linked and non-Approved bookings', () => {
  const eligible = getEligibleContractBookings(
    [
      apiBooking(10),
      apiBooking(11, 'pending'),
      apiBooking(12, 'rejected'),
      apiBooking(13, 'cancelled'),
      apiBooking(14, 'active'),
    ],
    [{ bookingId: 10 }],
  );

  assert.deepEqual(eligible, []);
});

test('returns only unlinked Approved bookings with real details', () => {
  const eligible = getEligibleContractBookings(
    [apiBooking(10), apiBooking(11), apiBooking(12, 'pending')],
    [{ bookingId: 10 }],
  );

  assert.deepEqual(eligible, [
    {
      id: 11,
      customerName: 'Customer 11',
      equipmentName: 'Equipment 11',
      startDate: '2025-02-01',
      endDate: '2025-02-05',
      totalAmount: 800,
    },
  ]);
});

test('loads bookings before selecting eligible records and propagates API errors', async () => {
  let loaded = false;
  const bookings = await loadEligibleContractBookings(
    async () => {
      loaded = true;
      return [apiBooking(31), apiBooking(32, 'rejected')];
    },
    [],
  );

  assert.equal(loaded, true);
  assert.deepEqual(bookings.map((booking) => booking.id), [31]);
  await assert.rejects(
    loadEligibleContractBookings(async () => {
      throw new Error('Session expired.');
    }, []),
    /Session expired/,
  );
});

test('creates a Draft contract and refreshes the contract list', async () => {
  const draftResponse = { ...apiContract, status: 'Draft', expiry_reminder: false };
  const calls = [];
  const contract = await createContractAndRefresh({
    bookingId: 48,
    create: async (id) => {
      calls.push(['create', id]);
      return draftResponse;
    },
    refresh: async () => calls.push(['refresh']),
  });

  assert.equal(contract.status, 'Draft');
  assert.deepEqual(calls, [
    ['create', 48],
    ['refresh'],
  ]);
});

test('reports duplicate contract conflicts clearly and refreshes after status changes', async () => {
  assert.equal(
    getContractActionError(new Error('A contract already exists for this booking.')),
    'A contract already exists for this booking.',
  );

  const updatedResponse = { ...apiContract, status: 'Cancelled' };
  const calls = [];
  const contract = await updateContractStatusAndRefresh({
    contractId: 12,
    currentStatus: 'Active',
    status: 'Cancelled',
    update: async (id, status) => {
      calls.push(['update', id, status]);
      return updatedResponse;
    },
    refresh: async (latest) => calls.push(['refresh', latest.status]),
  });

  assert.equal(contract.status, 'Cancelled');
  assert.deepEqual(calls, [
    ['update', 12, 'Cancelled'],
    ['refresh', 'Cancelled'],
  ]);
});

test('allows every valid contract status transition and no invalid or terminal actions', () => {
  assert.deepEqual(getAllowedContractTransitions('Draft'), ['Active', 'Cancelled']);
  assert.deepEqual(getAllowedContractTransitions('Active', -1), ['Expired', 'Cancelled']);
  assert.deepEqual(getAllowedContractTransitions('Active', 0), ['Cancelled']);
  assert.deepEqual(getAllowedContractTransitions('Active', 2), ['Cancelled']);
  assert.deepEqual(getAllowedContractTransitions('Expired'), []);
  assert.deepEqual(getAllowedContractTransitions('Cancelled'), []);

  for (const [current, next] of [
    ['Draft', 'Expired'],
    ['Draft', 'Draft'],
    ['Active', 'Draft'],
    ['Active', 'Expired'],
    ['Expired', 'Active'],
    ['Cancelled', 'Draft'],
  ]) {
    const daysUntilExpiry = current === 'Active' && next === 'Expired' ? 2 : undefined;
    assert.equal(
      getAllowedContractTransitions(current, daysUntilExpiry).includes(next),
      false,
    );
  }
});

test('submits every permitted transition and rejects invalid or terminal updates', async () => {
  for (const [currentStatus, nextStatus, daysUntilExpiry] of [
    ['Draft', 'Active', 8],
    ['Draft', 'Cancelled', 8],
    ['Active', 'Expired', -1],
    ['Active', 'Cancelled', 8],
  ]) {
    let updateCall;
    await updateContractStatusAndRefresh({
      contractId: apiContract.id,
      currentStatus,
      daysUntilExpiry,
      status: nextStatus,
      update: async (...args) => {
        updateCall = args;
        return {
          ...apiContract,
          status: nextStatus,
          days_until_expiry: daysUntilExpiry,
        };
      },
      refresh: async () => {},
    });
    assert.deepEqual(updateCall, [apiContract.id, nextStatus]);
  }

  for (const [currentStatus, nextStatus, daysUntilExpiry] of [
    ['Draft', 'Expired', 8],
    ['Active', 'Draft', 8],
    ['Active', 'Expired', 0],
    ['Active', 'Expired', 2],
    ['Expired', 'Active', -1],
    ['Cancelled', 'Draft', -1],
  ]) {
    await assert.rejects(
      updateContractStatusAndRefresh({
        contractId: apiContract.id,
        currentStatus,
        daysUntilExpiry,
        status: nextStatus,
        update: async () => {
          throw new Error('Must not call update for an invalid transition.');
        },
        refresh: async () => {},
      }),
      /cannot move/,
    );
  }
});

test('propagates API errors and prevents duplicate submissions while pending', async () => {
  let release;
  const waitForAction = new Promise((resolve) => {
    release = resolve;
  });
  const guard = { current: false };
  let calls = 0;
  const first = runExclusively(guard, async () => {
    calls += 1;
    await waitForAction;
    throw new Error('The server is unavailable.');
  });
  const second = await runExclusively(guard, async () => {
    calls += 1;
  });

  assert.equal(second.skipped, true);
  assert.equal(calls, 1);
  release();
  await assert.rejects(first, /server is unavailable/);
  assert.equal(guard.current, false);

  await assert.rejects(
    updateContractStatusAndRefresh({
      contractId: apiContract.id,
      currentStatus: 'Draft',
      status: 'Active',
      update: async () => {
        throw new Error('Session expired.');
      },
      refresh: async () => {},
    }),
    /Session expired/,
  );

  await assert.rejects(
    createContractAndRefresh({
      bookingId: 99,
      create: async () => {
        throw new Error('Session expired.');
      },
      refresh: async () => {},
    }),
    /Session expired/,
  );
});
