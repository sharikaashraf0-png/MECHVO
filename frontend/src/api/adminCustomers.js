import { authenticatedRequest } from './auth.js'

export function listAdminCustomers() {
  return authenticatedRequest('/admin/customers')
}
