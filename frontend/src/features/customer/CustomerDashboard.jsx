import { useEffect, useMemo, useState } from 'react'
import { fetchCurrentUser, getAccessToken } from '../../api/auth.js'
import { listBookings, toBookingView } from '../../api/bookings.js'
import { listEquipment, toEquipmentView } from '../../api/equipment.js'
import { listNotifications } from '../../api/notifications.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { formatRentalAmount } from './rentalListingPrice.js'
import './CustomerDashboard.css'

const currency = (amount) => formatRentalAmount(amount || 0, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const displayDate = (value) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(`${value.slice(0, 10)}T12:00:00`))
const statusLabel = (status) => ({
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  active: 'Active',
  completed: 'Completed',
}[status] || status)

const stats = [
  { key: 'all', label: 'Total Bookings', icon: 'calendar_month', note: 'Bookings on your account', href: '/customer/my-bookings' },
  { key: 'active', label: 'Active Rentals', icon: 'precision_manufacturing', note: 'Currently in progress', href: '/customer/my-bookings?status=active' },
  { key: 'pending', label: 'Pending Requests', icon: 'pending_actions', note: 'Awaiting review', href: '/customer/my-bookings?status=pending' },
  { key: 'completed', label: 'Completed Rentals', icon: 'task_alt', note: 'Successfully completed', href: '/customer/my-bookings?status=completed' },
]

function initials(name = '') {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || '').join('').toUpperCase() || 'ME'
}

function SummaryCard({ item, value, index }) {
  return (
    <a className={`dashboard-stat-card dashboard-stat-link dashboard-stat-${index + 1}`} href={item.href} aria-label={`${item.label}: ${value}. View bookings.`}>
      <span className="dashboard-stat-icon material-symbols-outlined" aria-hidden="true">{item.icon}</span>
      <p>{item.label}</p>
      <strong>{value}</strong>
      <small>{item.note}</small>
    </a>
  )
}

function BookingRow({ booking }) {
  return (
    <article className="dashboard-booking-row">
      <div className="dashboard-booking-symbol material-symbols-outlined" aria-hidden="true">construction</div>
      <div className="dashboard-booking-details">
        <div className="dashboard-booking-title">
          <strong>{booking.equipment.name}</strong>
          <span className={`dashboard-status status-${booking.status}`}>{statusLabel(booking.status)}</span>
        </div>
        <span className="dashboard-booking-id">Booking {booking.bookingCode}</span>
        <span className="dashboard-booking-dates">{displayDate(booking.startDate)} – {displayDate(booking.endDate)}</span>
      </div>
      <strong className="dashboard-booking-amount">{currency(booking.totalPrice)}</strong>
    </article>
  )
}

function EquipmentCard({ equipment }) {
  return (
    <article className="dashboard-equipment-card">
      <a className="dashboard-equipment-photo" href={`/customer/equipment/${equipment.id}`} aria-label={`View ${equipment.name}`}>
        <EquipmentImage src={equipment.image} alt={equipment.name} loading="lazy" />
        <span className={`equipment-availability availability-${equipment.apiAvailability}`}>{equipment.availability}</span>
      </a>
      <div className="dashboard-equipment-copy">
        <span>{equipment.category}</span>
        <h3>{equipment.name}</h3>
        <div className="dashboard-equipment-price">{currency(equipment.price)}<small> / day</small></div>
        <a className="dashboard-equipment-link" href={`/customer/equipment/${equipment.id}`}>View Details <span aria-hidden="true">→</span></a>
      </div>
    </article>
  )
}

function NotificationRow({ notification }) {
  return (
    <a className={`dashboard-notification${notification.read ? '' : ' is-unread'}`} href={notification.actionHref}>
      <span className="dashboard-notification-icon material-symbols-outlined" aria-hidden="true">{notification.icon}</span>
      <span className="dashboard-notification-copy">
        <strong>{notification.title}</strong>
        <span>{notification.message}</span>
        <time dateTime={notification.occurredAt}>{displayDate(notification.occurredAt)}</time>
      </span>
      {!notification.read && <i className="dashboard-unread-dot" aria-label="Unread" />}
    </a>
  )
}

function ResourceError({ children }) {
  return <p className="dashboard-inline-error" role="alert">{children}</p>
}

function ResourceEmpty({ icon, title, description, href, action }) {
  return (
    <div className="dashboard-empty">
      <span className="material-symbols-outlined" aria-hidden="true">{icon}</span>
      <strong>{title}</strong>
      <p>{description}</p>
      {href && <a href={href}>{action} <span aria-hidden="true">→</span></a>}
    </div>
  )
}

export default function CustomerDashboard() {
  const [customer, setCustomer] = useState(null)
  const [bookings, setBookings] = useState([])
  const [equipment, setEquipment] = useState([])
  const [notifications, setNotifications] = useState([])
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState({ customer: true, bookings: true, equipment: true, notifications: true })
  const [search, setSearch] = useState('')

  useEffect(() => {
    let active = true
    const load = (key, request, onSuccess) => {
      request
        .then((result) => { if (active) onSuccess(result) })
        .catch((error) => {
          if (active) setErrors((current) => ({ ...current, [key]: error.message || `${key} could not be loaded.` }))
        })
        .finally(() => { if (active) setLoading((current) => ({ ...current, [key]: false })) })
    }

    const token = getAccessToken()
    const request = (callback) => token
      ? Promise.resolve().then(callback)
      : Promise.reject(new Error('Your sign-in session has expired. Please sign in again.'))
    load('customer', request(() => fetchCurrentUser(token)), setCustomer)
    load('bookings', request(() => listBookings().then((records) => records.map(toBookingView))), setBookings)
    load('equipment', request(() => listEquipment().then((records) => records.map(toEquipmentView))), setEquipment)
    load('notifications', request(() => listNotifications()), setNotifications)

    return () => { active = false }
  }, [])

  const counts = useMemo(() => bookings.reduce((result, booking) => {
    result.all += 1
    if (Object.hasOwn(result, booking.status)) result[booking.status] += 1
    return result
  }, { all: 0, active: 0, pending: 0, completed: 0 }), [bookings])

  const recentBookings = bookings.slice(0, 4)
  const availableEquipment = equipment.filter((item) => item.apiAvailability === 'available')
  const filteredEquipment = useMemo(() => {
    const query = search.trim().toLowerCase()
    return availableEquipment
      .filter((item) => !query || `${item.name} ${item.category} ${item.brand} ${item.model}`.toLowerCase().includes(query))
      .slice(0, 6)
  }, [availableEquipment, search])
  const recentNotifications = notifications.slice(0, 3)
  const unreadCount = notifications.filter((item) => !item.read).length
  const customerName = customer?.full_name || 'Customer'

  return (
    <main className="customer-dashboard" aria-labelledby="customer-dashboard-title">
      <header className="dashboard-topbar">
        <label className="dashboard-global-search"><span className="material-symbols-outlined" aria-hidden="true">search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search available equipment..." aria-label="Search recommended equipment" /><kbd>⌕</kbd></label>
        <div className="dashboard-topbar-actions">
          <a className="dashboard-notification-button" href="/customer/notifications" aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}><span className="material-symbols-outlined" aria-hidden="true">notifications</span>{unreadCount > 0 && <i>{unreadCount}</i>}</a>
          <a className="dashboard-profile-link" href="/customer/profile"><span className="dashboard-profile-avatar">{initials(customerName)}</span><span><strong>{loading.customer ? 'Loading profile' : customerName}</strong><small>Customer account</small></span><span className="material-symbols-outlined dashboard-profile-chevron" aria-hidden="true">expand_more</span></a>
        </div>
      </header>

      <section className="dashboard-welcome">
        <div className="dashboard-welcome-content">
          <span className="dashboard-eyebrow"><i /> CUSTOMER OPERATIONS</span>
          <h1 id="customer-dashboard-title">Good day, {customerName.split(/\s+/)[0]}</h1>
          <p>Manage your equipment rentals and keep your projects moving.</p>
          {errors.customer && <ResourceError>{errors.customer}</ResourceError>}
        </div>
        <a className="dashboard-primary-action" href="/customer/equipment"><span className="material-symbols-outlined" aria-hidden="true">add</span>Browse Equipment</a>
      </section>

      <section className="dashboard-stat-grid" aria-label="Booking statistics">
        {stats.map((item, index) => <SummaryCard key={item.key} item={item} value={loading.bookings ? '—' : errors.bookings ? '—' : counts[item.key]} index={index} />)}
      </section>

      <section className="dashboard-section" aria-labelledby="dashboard-bookings-title">
        <div className="dashboard-section-heading"><div><span className="dashboard-section-kicker">YOUR RENTALS</span><h2 id="dashboard-bookings-title">Recent Bookings</h2><p>Track booking details and current status.</p></div><a href="/customer/my-bookings">View all bookings <span aria-hidden="true">→</span></a></div>
        <div className="dashboard-panel dashboard-booking-list">
          {loading.bookings ? <p className="dashboard-loading" role="status">Loading your bookings…</p>
            : errors.bookings ? <ResourceError>{errors.bookings}</ResourceError>
            : recentBookings.length ? recentBookings.map((booking) => <BookingRow key={booking.id} booking={booking} />)
            : <ResourceEmpty icon="event_busy" title="No bookings yet" description="Your rental requests will appear here after you book equipment." href="/customer/equipment" action="Browse equipment" />}
        </div>
      </section>

      <section className="dashboard-section" aria-labelledby="dashboard-equipment-title">
        <div className="dashboard-section-heading"><div><span className="dashboard-section-kicker">READY FOR YOUR NEXT PROJECT</span><h2 id="dashboard-equipment-title">Recommended Equipment</h2><p>Available machines from the MECHVO equipment list.</p></div><a href="/customer/equipment">Browse all equipment <span aria-hidden="true">→</span></a></div>
        {errors.equipment && <ResourceError>{errors.equipment}</ResourceError>}
        {loading.equipment ? <div className="dashboard-panel dashboard-loading" role="status">Loading available equipment…</div>
          : !errors.equipment && filteredEquipment.length ? <div className="dashboard-equipment-grid">{filteredEquipment.map((item) => <EquipmentCard key={item.id} equipment={item} />)}</div>
          : !errors.equipment && <div className="dashboard-panel"><ResourceEmpty icon={search ? 'search_off' : 'construction'} title={search ? 'No matching equipment' : 'No equipment available right now'} description={search ? 'Try another equipment name or category.' : 'Check back soon or browse the full equipment list.'} href="/customer/equipment" action="Open equipment catalog" /></div>}
      </section>

      <div className="dashboard-lower-grid">
        <section className="dashboard-section dashboard-quick-actions" aria-labelledby="dashboard-actions-title">
          <div className="dashboard-section-heading"><div><span className="dashboard-section-kicker">SHORTCUTS</span><h2 id="dashboard-actions-title">Quick Actions</h2><p>Get where you need to go.</p></div></div>
          <div className="dashboard-panel dashboard-action-list">
            <a href="/customer/equipment"><span className="dashboard-action-icon material-symbols-outlined" aria-hidden="true">search</span><span><strong>Browse Equipment</strong><small>Find a machine for your project</small></span><span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></a>
            <a href="/customer/my-bookings"><span className="dashboard-action-icon material-symbols-outlined" aria-hidden="true">calendar_month</span><span><strong>My Bookings</strong><small>Review rental requests and dates</small></span><span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></a>
            <a href="/customer/payments"><span className="dashboard-action-icon material-symbols-outlined" aria-hidden="true">payments</span><span><strong>Payments</strong><small>Check your payment records</small></span><span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></a>
            <a href="/customer/help-support"><span className="dashboard-action-icon material-symbols-outlined" aria-hidden="true">support_agent</span><span><strong>Support</strong><small>Get help with your rental</small></span><span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></a>
          </div>
        </section>

        <section className="dashboard-section dashboard-recent-notifications" aria-labelledby="dashboard-notifications-title">
          <div className="dashboard-section-heading"><div><span className="dashboard-section-kicker">ACCOUNT UPDATES</span><h2 id="dashboard-notifications-title">Recent Notifications</h2><p>Updates related to your bookings.</p></div><a className="dashboard-icon-link" href="/customer/notifications" aria-label="View all notifications"><span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></a></div>
          <div className="dashboard-panel dashboard-notification-list">
            {loading.notifications ? <p className="dashboard-loading" role="status">Loading notifications…</p>
              : errors.notifications ? <ResourceError>{errors.notifications}</ResourceError>
              : recentNotifications.length ? recentNotifications.map((item) => <NotificationRow key={item.id} notification={item} />)
              : <ResourceEmpty icon="notifications_off" title="You're all caught up" description="Booking updates from MECHVO will appear here." />}
          </div>
        </section>
      </div>
      <footer className="dashboard-footer"><span>MECHVO Customer Portal</span><span>Equipment rentals, organized.</span></footer>
    </main>
  )
}
