export function isCompletedBooking(status) {
  return String(status || '').toLowerCase() === 'completed'
}

export function getAdminBookingPermissions(status) {
  const readOnly = isCompletedBooking(status)
  return {
    readOnly,
    canManageQuotation: !readOnly,
    canScheduleDelivery: !readOnly,
    canManageDocuments: !readOnly,
    canManageMobilization: !readOnly,
  }
}
