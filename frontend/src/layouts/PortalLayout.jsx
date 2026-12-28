import { useEffect, useMemo, useRef, useState } from 'react'
import { listNotifications, notificationChangeEvent } from '../api/notifications.js'
import { listAdminNotifications } from '../api/adminNotifications.js'
import { adminNotificationChangeEvent } from '../features/admin/adminNotificationsData.js'
import CustomerFloatingEquipmentAssistant from '../features/customer/CustomerFloatingEquipmentAssistant.jsx'
import { AdminFloatingAI } from '../features/admin/AdminChatbot.jsx'
import { clearAuthSession, fetchCurrentUser, getAccessToken } from '../api/auth.js'
import {
  confirmCustomerLogout,
  CUSTOMER_LOGOUT_PATH,
  getCustomerSidebarNavigation,
} from './customerSidebarNavigation.js'
import {
  ADMIN_LOGOUT_PATH,
  confirmAdminLogout,
  getAdminExpandedSectionPaths,
  getAdminSidebarNavigation,
  getUnreadAdminNotificationCount,
} from './adminSidebarNavigation.js'
import './PortalLayout.css'

const roleLabels = {
  admin: 'Admin portal',
  customer: 'Customer portal',
}

const iconShapes = {
  house: <><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" /><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></>,
  'layout-dashboard': <><rect x="3" y="3" width="8" height="8" rx="1" /><rect x="13" y="3" width="8" height="5" rx="1" /><rect x="13" y="10" width="8" height="11" rx="1" /><rect x="3" y="13" width="8" height="8" rx="1" /></>,
  construction: <><rect x="2" y="6" width="20" height="8" rx="1" /><path d="M17 14v7M7 14v7M17 3v3M7 3v3M10 14 2.3 6.3m11.7-.3 7.7 7.7m-13.7-7.7 8 8" /></>,
  boxes: <><path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z" /><path d="m4 12 8 4.5 8-4.5M4 16.5 12 21l8-4.5M12 12v9" /></>,
  'clipboard-list': <><rect x="5" y="4" width="14" height="17" rx="2" /><path d="M9 4.5V3h6v1.5M9 10h6M9 14h6M9 18h3" /></>,
  'calendar-days': <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M16 3v4M8 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01M16 17h.01" /></>,
  truck: <><path d="M10 17h4V5H2v12h3M14 9h4l4 4v4h-3M14 17h1" /><circle cx="7.5" cy="17.5" r="2.5" /><circle cx="17.5" cy="17.5" r="2.5" /></>,
  'credit-card': <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20M6 15h4" /></>,
  calculator: <><rect x="5" y="2" width="14" height="20" rx="2" /><path d="M8 6h8v4H8zM8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01M16 18h.01" /></>,
  'file-text': <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6M8 13h8M8 17h8" /></>,
  bell: <><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></>,
  'user-round': <><circle cx="12" cy="8" r="5" /><path d="M20 21a8 8 0 0 0-16 0" /></>,
  'message-circle': <><path d="M21 11.5a8.5 8.5 0 0 1-12.4 7.6L3 21l1.9-5.6A8.5 8.5 0 1 1 21 11.5Z" /></>,
  'circle-help': <><circle cx="12" cy="12" r="10" /><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01" /></>,
  wrench: <><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.1-3.1a6 6 0 0 1-7.9 7.9l-6.8 6.8a2.1 2.1 0 0 1-3-3l6.8-6.8a6 6 0 0 1 7.9-7.9z" /></>,
  'chevron-down': <><path d="m6 9 6 6 6-6" /></>,
  'chevron-up': <><path d="m6 15 6-6 6 6" /></>,
  menu: <><path d="M4 6h16M4 12h16M4 18h16" /></>,
  close: <><path d="m18 6-12 12M6 6l12 12" /></>,
  'log-out': <><path d="M10 17l5-5-5-5M15 12H3M12 3h6a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-6" /></>,
}

function CustomerIcon({ name, className = '' }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {iconShapes[name] || iconShapes['circle-help']}
    </svg>
  )
}

export default function PortalLayout({ role, routes, activePath, children }) {
  const [unreadNotifications, setUnreadNotifications] = useState(0)
  const [notificationError, setNotificationError] = useState('')
  const [access, setAccess] = useState(null)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [expandedAdminSections, setExpandedAdminSections] = useState(
    () => new Set(getAdminExpandedSectionPaths(activePath)),
  )
  const mobileMenuButton = useRef(null)
  const firstCustomerLink = useRef(null)
  const accessStatus = access?.role === role ? access.status : 'loading'
  const isCustomer = role === 'customer'
  const isAdmin = role === 'admin'
  const isPortal = isCustomer || isAdmin
  const customerNavigation = isCustomer ? getCustomerSidebarNavigation(routes) : null
  const adminNavigation = useMemo(
    () => isAdmin ? getAdminSidebarNavigation(routes) : null,
    [isAdmin, routes],
  )

  useEffect(() => {
    let active = true
    Promise.resolve()
      .then(() => {
        const token = getAccessToken()
        if (!token) throw new Error('Sign in to access this portal.')
        return fetchCurrentUser(token)
      })
      .then((user) => {
        if (!active) return
        if (user.role !== role) {
          setAccess({
            role,
            status: 'denied',
            message: `This account does not have access to the ${roleLabels[role]}.`,
          })
          return
        }
        setAccess({ role, status: 'allowed', message: '' })
      })
      .catch((error) => {
        if (!active) return
        setAccess({
          role,
          status: 'denied',
          message: error.message || 'Your account could not be verified. Please sign in again.',
        })
      })

    return () => { active = false }
  }, [role])

  useEffect(() => {
    if (!isPortal || !mobileNavOpen) return undefined

    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    firstCustomerLink.current?.focus()
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') {
        setMobileNavOpen(false)
        mobileMenuButton.current?.focus()
      }
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => {
      document.body.style.overflow = previousOverflow
      window.removeEventListener('keydown', closeOnEscape)
    }
  }, [isPortal, mobileNavOpen])

  function closeMobileNavigation() {
    setMobileNavOpen(false)
    mobileMenuButton.current?.focus()
  }

  function renderCustomerNavigationLink(route, index, isMainLink = false) {
    const isActive = route.path === activePath
    return (
      <a
        key={route.path}
        ref={isMainLink && index === 0 ? firstCustomerLink : undefined}
        href={route.path}
        className={isActive ? 'portal-nav-link is-active' : 'portal-nav-link'}
        aria-label={route.label}
        aria-current={isActive ? 'page' : undefined}
        title={route.label}
        data-tooltip={route.label}
        onClick={closeMobileNavigation}
      >
        <CustomerIcon name={route.icon} className="portal-nav-icon" />
        <span className="portal-link-label">{route.label}</span>
      </a>
    )
  }

  function renderAdminNavigationItem(route, index, isMainLink = false) {
    const isActive = route.path === activePath
    const hasChildren = route.children.length > 0
    const isExpanded = expandedAdminSections.has(route.path)
    const childListId = `admin-subnav-${route.path.replaceAll('/', '-')}`
    return (
      <div className="portal-admin-nav-section" key={route.path}>
        <div className="portal-admin-nav-parent-row">
          <a
            ref={isMainLink && index === 0 ? firstCustomerLink : undefined}
            href={route.path}
            className={isActive ? 'portal-nav-link is-active' : 'portal-nav-link'}
            aria-current={isActive ? 'page' : undefined}
            aria-label={route.label}
            title={route.label}
            data-tooltip={route.label}
            onClick={() => setMobileNavOpen(false)}
          >
            <CustomerIcon name={route.icon} className="portal-nav-icon" />
            <span className="portal-link-label">{route.label}</span>
          </a>
          {hasChildren && <button
            type="button"
            className="portal-admin-nav-toggle"
            aria-label={`${isExpanded ? 'Collapse' : 'Expand'} ${route.label}`}
            aria-expanded={isExpanded}
            aria-controls={childListId}
            onClick={() => setExpandedAdminSections((current) => {
              const next = new Set(current)
              if (next.has(route.path)) next.delete(route.path)
              else next.add(route.path)
              return next
            })}
          ><CustomerIcon name={isExpanded ? 'chevron-up' : 'chevron-down'} /></button>}
        </div>
        {hasChildren && isExpanded && <div className="portal-admin-subnav" id={childListId}>
          {route.children.map((child) => {
            const childIsActive = child.path === activePath
            return <a
              key={child.path}
              href={child.path}
              className={childIsActive ? 'portal-nav-link is-active' : 'portal-nav-link'}
              aria-current={childIsActive ? 'page' : undefined}
              aria-label={child.label}
              title={child.label}
              data-tooltip={child.label}
              onClick={() => setMobileNavOpen(false)}
            ><span className="portal-link-label">{child.label}</span></a>
          })}
        </div>}
      </div>
    )
  }

  useEffect(() => {
    let active = true
    const updateUnreadCount = () => {
      if (role === 'admin') {
        listAdminNotifications()
          .then((notifications) => {
            if (!active) return
            setUnreadNotifications(getUnreadAdminNotificationCount(notifications))
            setNotificationError('')
          })
          .catch((error) => {
            if (!active) return
            setUnreadNotifications(0)
            setNotificationError(error.message || 'Admin notifications could not be loaded.')
          })
        return
      }
      listNotifications()
        .then((notifications) => {
          if (!active) return
          setUnreadNotifications(notifications.filter((item) => !item.read).length)
          setNotificationError('')
        })
        .catch((error) => {
          if (!active) return
          setUnreadNotifications(0)
          setNotificationError(error.message || 'Notifications could not be loaded.')
        })
    }
    updateUnreadCount()
    const eventName = role === 'admin' ? adminNotificationChangeEvent : notificationChangeEvent
    window.addEventListener(eventName, updateUnreadCount)
    return () => {
      active = false
      window.removeEventListener(eventName, updateUnreadCount)
    }
  }, [role])

  if (accessStatus !== 'allowed') {
    return (
      <main className="portal-access-message" role={accessStatus === 'loading' ? 'status' : 'alert'}>
        <img src="/mechvo-logo.png" alt="MECHVO" />
        <h1>{accessStatus === 'loading' ? 'Verifying your account…' : 'Access unavailable'}</h1>
        {accessStatus === 'denied' && <p>{access.message}</p>}
        {accessStatus === 'denied' && <a href="/login">Return to sign in</a>}
      </main>
    )
  }

  return (
    <div className={`portal-shell${isCustomer ? ' is-customer' : ''}${isAdmin ? ' is-admin' : ''}${activePath === '/admin/maintenance' ? ' is-maintenance' : ''}`}>
      {isPortal && (
        <header className="portal-mobile-header">
          <a className="portal-mobile-brand" href={isCustomer ? '/customer/dashboard' : '/admin/dashboard'} aria-label={isCustomer ? 'MECHVO Customer Dashboard' : 'MECHVO Admin Dashboard'}>
            <img src="/mechvo-logo.png" alt="" />
          </a>
          <button
            ref={mobileMenuButton}
            className="portal-mobile-menu-toggle"
            type="button"
            aria-label={`${mobileNavOpen ? 'Close' : 'Open'} ${isCustomer ? 'customer' : 'Admin portal'} navigation`}
            aria-expanded={mobileNavOpen}
            aria-controls={isCustomer ? 'customer-navigation-drawer' : 'admin-navigation-drawer'}
            onClick={() => setMobileNavOpen((open) => !open)}
          >
            <CustomerIcon name={mobileNavOpen ? 'close' : 'menu'} />
          </button>
        </header>
      )}
      {isPortal && mobileNavOpen && (
        <button
          type="button"
          className="portal-drawer-backdrop"
          aria-label={isCustomer ? 'Close customer navigation' : 'Close Admin portal navigation'}
          onClick={closeMobileNavigation}
        />
      )}
      <aside
        id={isPortal ? `${role}-navigation-drawer` : undefined}
        className={`portal-sidebar${isPortal ? ' portal-customer-sidebar' : ''}${isAdmin ? ' portal-admin-sidebar' : ''}${mobileNavOpen ? ' is-open' : ''}`}
        aria-label={isCustomer ? 'Customer navigation drawer' : isAdmin ? 'Admin portal navigation drawer' : undefined}
      >
        <div className="portal-sidebar-header">
          <a className="portal-brand" href={isCustomer ? '/customer/dashboard' : isAdmin ? '/admin/dashboard' : '/login'} aria-label="MECHVO home">
            <img className="portal-brand-image" src="/mechvo-logo.png" alt="MECHVO equipment logo" />
            <span><small>{roleLabels[role]}</small></span>
          </a>
          {isPortal && (
            <button
              className="portal-drawer-close"
              type="button"
              aria-label={isCustomer ? 'Close customer navigation' : 'Close Admin portal navigation'}
              onClick={closeMobileNavigation}
            >
              <CustomerIcon name="close" />
            </button>
          )}
        </div>

        {isCustomer ? (
          <>
            <nav className="portal-nav portal-customer-nav" aria-label="Customer main navigation">
              {customerNavigation.main.map((route, index) => renderCustomerNavigationLink(route, index, true))}
            </nav>
            <div className="portal-customer-nav-bottom">
              <nav className="portal-nav portal-customer-nav" aria-label="Customer support navigation">
                {customerNavigation.bottom.map((route, index) => renderCustomerNavigationLink(route, index))}
              </nav>
              <a
                className="portal-sign-out"
                href={CUSTOMER_LOGOUT_PATH}
                aria-label="Logout and return to login"
                title="Logout"
                data-tooltip="Logout"
                onClick={(event) => {
                  if (!confirmCustomerLogout(
                    () => window.confirm('Sign out and return to the MECHVO login page?'),
                    clearAuthSession,
                  )) event.preventDefault()
                }}
              >
                <CustomerIcon name="log-out" />
                <span className="portal-link-label">Logout</span>
              </a>
            </div>
          </>
        ) : isAdmin ? (
          <>
            <nav className="portal-nav portal-customer-nav portal-admin-nav" aria-label="Admin main navigation">
              {adminNavigation.main.map((route, index) => renderAdminNavigationItem(route, index, true))}
            </nav>
            <div className="portal-customer-nav-bottom portal-admin-nav-bottom">
              <nav className="portal-nav portal-customer-nav portal-admin-nav" aria-label="Admin account navigation">
                {adminNavigation.bottom.map((route) => {
                  const isActive = route.path === activePath
                  return <a
                    key={route.path}
                    href={route.path}
                    className={isActive ? 'portal-nav-link is-active' : 'portal-nav-link'}
                    aria-current={isActive ? 'page' : undefined}
                    aria-label={route.label}
                    title={route.label}
                    data-tooltip={route.label}
                    onClick={() => setMobileNavOpen(false)}
                  >
                    <CustomerIcon name={route.icon} className="portal-nav-icon" />
                    <span className="portal-link-label">{route.label}</span>
                    {route.path === '/admin/notifications' && unreadNotifications > 0 && <span className="portal-notification-count" aria-label={`${unreadNotifications} unread admin notifications`}>{unreadNotifications}</span>}
                    {route.path === '/admin/notifications' && notificationError && <span className="portal-notification-count" title={notificationError} aria-label={notificationError}>!</span>}
                  </a>
                })}
              </nav>
              <a
                className="portal-sign-out"
                href={ADMIN_LOGOUT_PATH}
                aria-label="Sign Out"
                title="Sign Out"
                data-tooltip="Sign Out"
                onClick={(event) => {
                  if (!confirmAdminLogout(
                    () => window.confirm('Sign out of MECHVO Admin?'),
                    clearAuthSession,
                  )) event.preventDefault()
                }}
              >
                <CustomerIcon name="log-out" />
                <span className="portal-link-label">Sign Out</span>
              </a>
            </div>
          </>
        ) : (
          <nav className="portal-nav" aria-label={`${roleLabels[role]} navigation`}>
            {routes.map((route) => <a key={route.path} href={route.path} className={route.path === activePath ? 'portal-nav-link is-active' : 'portal-nav-link'} aria-current={route.path === activePath ? 'page' : undefined}>{route.label}</a>)}
          </nav>
        )}
      </aside>

      <main className="portal-content">{children}</main>
      {isCustomer && <CustomerFloatingEquipmentAssistant />}
      {isAdmin && <AdminFloatingAI page={activePath} />}
    </div>
  )
}
