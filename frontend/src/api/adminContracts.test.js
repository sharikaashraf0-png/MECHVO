import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createAdminContractFromBooking,
  updateAdminContractStatus,
} from './adminContracts.js';

function installRequestMocks(t, { response, accessToken = 'test-token' }) {
  const previousWindow = globalThis.window;
  const previousFetch = globalThis.fetch;
  const requests = [];

  globalThis.window = {
    sessionStorage: {
      getItem: () => accessToken,
    },
  };
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return {
      ok: response.ok ?? true,
      json: async () => response.body ?? {},
    };
  };

  t.after(() => {
    if (previousWindow === undefined) delete globalThis.window;
    else globalThis.window = previousWindow;
    globalThis.fetch = previousFetch;
  });

  return requests;
}

test('creates a contract with the authenticated booking endpoint and no body', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { id: 5 } } });

  await createAdminContractFromBooking(42);

  assert.equal(requests[0].url, '/api/admin/contracts/from-booking/42');
  assert.equal(requests[0].options.method, 'POST');
  assert.equal(requests[0].options.body, undefined);
  assert.equal(
    requests[0].options.headers.Authorization,
    'Bearer test-token',
  );
});

test('updates only the requested status through the authenticated PATCH endpoint', async (t) => {
  const requests = installRequestMocks(t, { response: { body: { id: 5 } } });

  await updateAdminContractStatus(5, 'Active');

  assert.equal(requests[0].url, '/api/admin/contracts/5');
  assert.equal(requests[0].options.method, 'PATCH');
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    status: 'Active',
  });
  assert.equal(
    requests[0].options.headers.Authorization,
    'Bearer test-token',
  );
});

test('surfaces authenticated API errors without treating them as success', async (t) => {
  installRequestMocks(t, {
    response: {
      ok: false,
      body: { detail: 'A contract already exists for this booking.' },
    },
  });

  await assert.rejects(
    createAdminContractFromBooking(42),
    /A contract already exists/,
  );
});
