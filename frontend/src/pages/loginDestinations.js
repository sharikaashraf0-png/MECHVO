import { CUSTOMER_HOME_PATH } from '../features/customer/customerRoutes.js'

const loginDestinations = {
  admin: '/admin/dashboard',
  customer: CUSTOMER_HOME_PATH,
}

export function getLoginDestination(role) {
  return loginDestinations[role] || '/login'
}

export function shouldShowCustomerRegistration(role) {
  return role === 'customer'
}
