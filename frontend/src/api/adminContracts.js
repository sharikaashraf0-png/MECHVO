import { authenticatedRequest } from './auth.js';

export function listAdminContracts(status) {
  const query = status
    ? `?${new URLSearchParams({ status }).toString()}`
    : '';

  return authenticatedRequest(`/admin/contracts${query}`);
}

export function getAdminContract(contractId) {
  return authenticatedRequest(
    `/admin/contracts/${encodeURIComponent(contractId)}`,
  );
}

export function createAdminContractFromBooking(bookingId) {
  return authenticatedRequest(
    `/admin/contracts/from-booking/${encodeURIComponent(bookingId)}`,
    { method: 'POST' },
  );
}

export function updateAdminContractStatus(contractId, status) {
  return authenticatedRequest(
    `/admin/contracts/${encodeURIComponent(contractId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
}
