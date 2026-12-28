export const ADMIN_LOGOUT_PATH = '/login'

const mainNavigation = [
  { path: '/admin/dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
  { path: '/admin/customers', label: 'Customers', icon: 'user-round' },
  {
    path: '/admin/equipment', label: 'Equipment', icon: 'construction',
    children: [{ path: '/admin/rental-listings', label: 'Rental Listings' }],
  },
  { path: '/admin/bookings', label: 'Bookings', icon: 'calendar-days' },
  { path: '/admin/quotations', label: 'Quotations', icon: 'file-text' },
  {
    path: '/admin/mobilization', label: 'Mobilization & Operations', icon: 'truck',
    children: [{ path: '/admin/operations', label: 'Equipment Usage Log' }],
  },
  { path: '/admin/maintenance', label: 'Maintenance', icon: 'wrench' },
  {
    path: '/admin/payments', label: 'Payments & Reports', icon: 'credit-card',
    children: [{ path: '/admin/reports', label: 'Reports & Analytics' }],
  },
  { path: '/admin/support', label: 'Help & Support', icon: 'circle-help' },
]

const bottomNavigation = [
  { path: '/admin/notifications', label: 'Notifications', icon: 'bell' },
  { path: '/admin/profile', label: 'Profile', icon: 'user-round' },
]

export function getAdminSidebarNavigation(routes) {
  const routesByPath = new Map(routes.map((route) => [route.path, route]))
  const resolve = ({ path, label, icon, children = [] }) => {
    const route = routesByPath.get(path)
    if (!route) return null
    return {
      ...route,
      label,
      icon,
      children: children
        .map((child) => {
          const childRoute = routesByPath.get(child.path)
          return childRoute ? { ...childRoute, label: child.label } : null
        })
        .filter(Boolean),
    }
  }

  return {
    main: mainNavigation.map(resolve).filter(Boolean),
    bottom: bottomNavigation.map(resolve).filter(Boolean),
  }
}

export function getAdminExpandedSectionPaths(activePath) {
  return mainNavigation
    .filter((item) => item.path === activePath || item.children?.some((child) => child.path === activePath))
    .filter((item) => item.children?.length)
    .map((item) => item.path)
}

export function confirmAdminLogout(confirmLogout, clearAuthSession) {
  if (!confirmLogout()) return false
  clearAuthSession()
  return true
}

export function getUnreadAdminNotificationCount(notifications) {
  return notifications.filter((notification) => !notification.read).length
}

