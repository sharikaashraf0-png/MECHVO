export const CUSTOMER_MAIN_NAV_PATHS = [
  '/customer/dashboard',
  '/customer/equipment',
  '/customer/my-bookings',
  '/customer/ai-pricing',
  '/customer/payments',
  '/customer/documents',
  '/customer/profile',
]

export const CUSTOMER_BOTTOM_NAV_PATHS = ['/customer/help-support']
export const CUSTOMER_LOGOUT_PATH = '/login'

export function getCustomerSidebarNavigation(routes) {
  const routesByPath = new Map(routes.map((route) => [route.path, route]))
  const selectRoutes = (paths) => paths.map((path) => routesByPath.get(path)).filter(Boolean)

  return {
    main: selectRoutes(CUSTOMER_MAIN_NAV_PATHS),
    bottom: selectRoutes(CUSTOMER_BOTTOM_NAV_PATHS),
  }
}

export function confirmCustomerLogout(confirmLogout, clearAuthSession) {
  if (!confirmLogout()) return false
  clearAuthSession()
  return true
}
