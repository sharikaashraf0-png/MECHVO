import { useEffect, useState } from 'react'
import Login from './pages/Login.jsx'
import PasswordReset from './pages/PasswordReset.jsx'
import Registration from './pages/Registration.jsx'
import RentalListings from './features/customer/RentalListings.jsx'
import EquipmentDetails from './features/customer/EquipmentDetails.jsx'
import RentalListingDetails from './features/customer/RentalListingDetails.jsx'
import CustomerDashboard from './features/customer/CustomerDashboard.jsx'
import MyBookings from './features/customer/MyBookings.jsx'
import CustomerMobilizations from './features/customer/CustomerMobilizations.jsx'
import BookingDetails from './features/customer/BookingDetails.jsx'
import BookingRequest from './features/customer/BookingRequest.jsx'
import CustomerProfile from './features/customer/CustomerProfile.jsx'
import CustomerNotifications from './features/customer/CustomerNotifications.jsx'
import CustomerPriceEstimator from './features/customer/CustomerPriceEstimator.jsx'
import CustomerSupportChatbot from './features/customer/CustomerSupportChatbot.jsx'
import CustomerPayments from './features/customer/CustomerPayments.jsx'
import CustomerDocuments from './features/customer/CustomerDocuments.jsx'
import CustomerHelpSupport from './features/customer/CustomerHelpSupport.jsx'
import AdminDashboard from './features/admin/AdminDashboard.jsx'
import AdminEquipment from './features/admin/AdminEquipment.jsx'
import AdminRentalListings from './features/admin/AdminRentalListings.jsx'
import AdminCustomers from './features/admin/AdminCustomers.jsx'
import AdminBookings from './features/admin/AdminBookings.jsx'
import AdminQuotations from './features/admin/AdminQuotations.jsx'
import AdminContracts from './features/admin/AdminContracts.jsx'
import AdminMobilization from './features/admin/AdminMobilization.jsx'
import AdminOperations from './features/admin/AdminOperations.jsx'
import AdminMaintenance from './features/admin/AdminMaintenance.jsx'
import AdminPayments from './features/admin/AdminPayments.jsx'
import AdminSupport from './features/admin/AdminSupport.jsx'
import AdminReports from './features/admin/AdminReports.jsx'
import AdminNotifications from './features/admin/AdminNotifications.jsx'
import AdminProfile from './features/admin/AdminProfile.jsx'
import AdminChatbot from './features/admin/AdminChatbot.jsx'
import ModulePage from './components/ModulePage.jsx'
import PortalLayout from './layouts/PortalLayout.jsx'
import SplashScreen from './components/SplashScreen.jsx'
import { adminRoutes } from './features/admin/adminRoutes.js'
import { CUSTOMER_HOME_PATH, customerRoutes } from './features/customer/customerRoutes.js'

const SPLASH_SEEN_KEY = 'mechvo-splash-seen'

const routeGroups = [
  { role: 'admin', routes: adminRoutes },
  { role: 'customer', routes: customerRoutes },
]

export default function App() {
  const [showSplash] = useState(
    () => !['/forgot-password', '/reset-password'].includes(window.location.pathname.replace(/\/$/, ''))
      && window.sessionStorage.getItem(SPLASH_SEEN_KEY) !== 'true',
  )

  useEffect(() => {
    if (!showSplash) return undefined

    // Remember this visit for the current tab so route changes do not replay it.
    window.sessionStorage.setItem(SPLASH_SEEN_KEY, 'true')
    const splashTimer = window.setTimeout(() => {
      window.location.replace('/login')
    }, 2500)

    return () => window.clearTimeout(splashTimer)
  }, [showSplash])

  if (showSplash) {
    return <SplashScreen />
  }

  const requestedPath = window.location.pathname.replace(/\/$/, '') || '/'
  const currentPath = requestedPath === '/admin/ai-assistant' ? '/admin/chatbot' : requestedPath

  if (currentPath === '/' || currentPath === '/login') {
    return <Login />
  }

  if (currentPath === '/forgot-password') {
    return <PasswordReset mode="request" />
  }

  if (currentPath === '/reset-password') {
    return <PasswordReset mode="reset" />
  }

  if (currentPath === '/register') {
    return <Registration />
  }

  if (currentPath === '/customer') {
    return (
      <PortalLayout role="customer" routes={customerRoutes} activePath={CUSTOMER_HOME_PATH}>
        <CustomerDashboard />
      </PortalLayout>
    )
  }

  if (currentPath === '/admin') {
    return (
      <PortalLayout role="admin" routes={adminRoutes} activePath="/admin/dashboard">
        <AdminDashboard />
      </PortalLayout>
    )
  }

  const rentalListingDetailsMatch = currentPath.match(/^\/customer\/equipment\/listing\/([^/]+)$/)
  if (rentalListingDetailsMatch) {
    return (
      <PortalLayout role="customer" routes={customerRoutes} activePath="/customer/equipment">
        <RentalListingDetails listingId={decodeURIComponent(rentalListingDetailsMatch[1])} />
      </PortalLayout>
    )
  }

  const equipmentDetailsMatch = currentPath.match(/^\/customer\/equipment\/([^/]+)$/)
  if (equipmentDetailsMatch) {
    return (
      <PortalLayout role="customer" routes={customerRoutes} activePath="/customer/equipment">
        <EquipmentDetails equipmentId={decodeURIComponent(equipmentDetailsMatch[1])} />
      </PortalLayout>
    )
  }

  const bookingDetailsMatch = currentPath.match(/^\/customer\/my-bookings\/([^/]+)$/)
  if (bookingDetailsMatch) {
    return (
      <PortalLayout role="customer" routes={customerRoutes} activePath="/customer/my-bookings">
        <BookingDetails bookingId={decodeURIComponent(bookingDetailsMatch[1])} />
      </PortalLayout>
    )
  }

  const mobilizationDetailsMatch = currentPath.match(/^\/customer\/mobilizations\/([^/]+)$/)
  if (mobilizationDetailsMatch) {
    return (
      <PortalLayout role="customer" routes={customerRoutes} activePath="/customer/mobilizations">
        <CustomerMobilizations mobilizationId={decodeURIComponent(mobilizationDetailsMatch[1])} />
      </PortalLayout>
    )
  }

  for (const group of routeGroups) {
    const route = group.routes.find((item) => item.path === currentPath)

    if (route) {
      return (
        <PortalLayout role={group.role} routes={group.routes} activePath={currentPath}>
          {currentPath === '/admin/mobilization'
            ? <AdminMobilization />
            : currentPath === '/admin/reports'
            ? <AdminReports />
            : currentPath === '/admin/notifications'
            ? <AdminNotifications />
            : currentPath === '/admin/chatbot'
            ? <AdminChatbot />
            : currentPath === '/admin/profile'
            ? <AdminProfile />
            : currentPath === '/admin/payments'
            ? <AdminPayments />
            : currentPath === '/admin/support'
            ? <AdminSupport />
            : currentPath === '/admin/maintenance'
            ? <AdminMaintenance />
            : currentPath === '/admin/operations'
            ? <AdminOperations />
            : currentPath === '/admin/contracts'
            ? <AdminContracts />
            : currentPath === '/admin/quotations'
            ? <AdminQuotations />
            : currentPath === '/admin/bookings'
            ? <AdminBookings />
            : currentPath === '/admin/customers'
            ? <AdminCustomers />
            : currentPath === '/admin/equipment'
            ? <AdminEquipment />
            : currentPath === '/admin/rental-listings'
            ? <AdminRentalListings />
            : currentPath === '/admin/dashboard'
            ? <AdminDashboard />
            : currentPath === '/customer/book-equipment'
            ? <BookingRequest />
            : currentPath === '/customer/profile'
              ? <CustomerProfile />
            : currentPath === '/customer/notifications'
              ? <CustomerNotifications />
            : currentPath === '/customer/ai-pricing'
              ? <CustomerPriceEstimator />
            : currentPath === '/customer/ai-assistant'
              ? <CustomerSupportChatbot />
            : currentPath === '/customer/payments'
              ? <CustomerPayments />
            : currentPath === '/customer/documents'
              ? <CustomerDocuments />
            : currentPath === '/customer/mobilizations'
              ? <CustomerMobilizations />
            : currentPath === '/customer/help-support'
              ? <CustomerHelpSupport />
            : currentPath === '/customer/equipment'
            ? <RentalListings />
            : currentPath === '/customer/my-bookings'
              ? <MyBookings />
            : currentPath === CUSTOMER_HOME_PATH
              ? <CustomerDashboard />
            : <ModulePage route={route} />}
        </PortalLayout>
      )
    }
  }

  return (
    <main className="not-found">
      <p className="eyebrow">MECHVO PORTAL</p>
      <h1>Page not found</h1>
      <p>This route is not part of the current project scaffold.</p>
      <a href="/login">Return to login</a>
    </main>
  )
}
