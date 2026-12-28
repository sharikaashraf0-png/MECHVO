import { useEffect, useMemo, useState } from 'react'
import { listAdminCustomers } from '../../api/adminCustomers.js'
import { listBookings } from '../../api/bookings.js'
import {
  addCustomerBookings,
  filterAdminCustomers,
  formatCustomerDate,
  getAdminCustomerCounts,
  loadAdminCustomerBookings,
  loadAdminCustomers,
} from './adminCustomerUtils.js'
import './AdminCustomers.css'

const customerStatuses = ['All', 'Active', 'Inactive']

function initials(name = '') {
  return name.trim().split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase() || 'ME'
}

function bookingCountText(customer, isLoading, error) {
  if (isLoading) return 'Loading…'
  if (error) return 'Unavailable'
  const count = customer.bookings.length
  return `${count} ${count === 1 ? 'booking' : 'bookings'}`
}

function CustomerDetails({ customer, bookingsLoading, bookingsError, onClose }) {
  if (!customer) return null
  const bookings = customer.bookings

  return (
    <div className="admin-customer-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="admin-customer-detail" role="dialog" aria-modal="true" aria-labelledby="customer-detail-title">
        <button className="admin-customer-detail-close" type="button" onClick={onClose} aria-label="Close customer details">×</button>
        <div className="admin-customer-detail-profile">
          <div className="admin-customer-avatar detail-avatar">{initials(customer.name)}</div>
          <div>
            <span className={`admin-customer-status status-${customer.status.toLowerCase()}`}>{customer.status}</span>
            <h2 id="customer-detail-title">{customer.name}</h2>
          </div>
        </div>
        <dl className="admin-customer-detail-fields">
          <div><dt>Customer ID</dt><dd>#{customer.id}</dd></div>
          <div><dt>Email</dt><dd><a href={`mailto:${customer.email}`}>{customer.email}</a></dd></div>
          <div><dt>Phone</dt><dd>{customer.phone ? <a href={`tel:${customer.phone}`}>{customer.phone}</a> : 'Not provided'}</dd></div>
          <div><dt>Company</dt><dd>{customer.company || 'Not provided'}</dd></div>
          <div><dt>Registered</dt><dd>{formatCustomerDate(customer.registrationDate)}</dd></div>
          <div><dt>Account status</dt><dd>{customer.status}</dd></div>
        </dl>
        <section className="admin-customer-booking-history" aria-label="Customer booking history">
          <div><h3>Booking history</h3><span>{bookingCountText(customer, bookingsLoading, bookingsError)}</span></div>
          {bookingsLoading
            ? <p className="admin-customer-no-bookings" role="status">Loading booking information…</p>
            : bookingsError
              ? <p className="admin-customer-no-bookings" role="alert">Booking information could not be loaded.</p>
              : bookings.length === 0
                ? <p className="admin-customer-no-bookings">No booking records.</p>
                : <ul>{bookings.map((booking) => (
                  <li key={booking.id}>
                    <div>
                      <strong>BK-{booking.id} · {booking.equipmentName || 'Equipment unavailable'}</strong>
                      <small>{formatCustomerDate(booking.startDate)} – {formatCustomerDate(booking.endDate)}</small>
                    </div>
                    <span>{booking.status ? booking.status.replaceAll('_', ' ') : 'Status unavailable'}</span>
                  </li>
                ))}</ul>}
        </section>
      </section>
    </div>
  )
}

function CustomerRow({ customer, bookingsLoading, bookingsError, onView }) {
  return (
    <tr>
      <td><div className="admin-customer-identity"><span className="admin-customer-avatar" aria-hidden="true">{initials(customer.name)}</span><strong>{customer.name}</strong></div></td>
      <td><a className="admin-customer-email" href={`mailto:${customer.email}`}>{customer.email}</a></td>
      <td>{customer.phone ? <a className="admin-customer-phone" href={`tel:${customer.phone}`}>{customer.phone}</a> : <span className="admin-customer-muted">Not provided</span>}</td>
      <td><strong>#{customer.id}</strong></td>
      <td>{formatCustomerDate(customer.registrationDate)}</td>
      <td>{bookingCountText(customer, bookingsLoading, bookingsError)}</td>
      <td><span className={`admin-customer-status status-${customer.status.toLowerCase()}`}><i />{customer.status}</span></td>
      <td><button className="admin-customer-view-button" type="button" onClick={() => onView(customer.id)}>View details</button></td>
    </tr>
  )
}

function CustomerCard({ customer, bookingsLoading, bookingsError, onView }) {
  return (
    <article className="admin-customer-card">
      <div className="admin-customer-card-top">
        <div className="admin-customer-identity"><span className="admin-customer-avatar" aria-hidden="true">{initials(customer.name)}</span><strong>{customer.name}</strong></div>
        <span className={`admin-customer-status status-${customer.status.toLowerCase()}`}><i />{customer.status}</span>
      </div>
      <div className="admin-customer-card-meta">
        <span><small>Customer ID</small><strong>#{customer.id}</strong></span>
        <span><small>Registered</small><strong>{formatCustomerDate(customer.registrationDate)}</strong></span>
        <span><small>Bookings</small><strong>{bookingCountText(customer, bookingsLoading, bookingsError)}</strong></span>
      </div>
      <div className="admin-customer-card-contact"><a href={`mailto:${customer.email}`}>{customer.email}</a>{customer.phone ? <a href={`tel:${customer.phone}`}>{customer.phone}</a> : <span>Not provided</span>}</div>
      <button className="admin-customer-view-button" type="button" onClick={() => onView(customer.id)}>View details</button>
    </article>
  )
}

export default function AdminCustomers() {
  const [customers, setCustomers] = useState([])
  const [bookingsByCustomer, setBookingsByCustomer] = useState({})
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('All Customers')
  const [detailsCustomerId, setDetailsCustomerId] = useState(null)
  const [isLoading, setIsLoading] = useState(true)
  const [bookingsLoading, setBookingsLoading] = useState(true)
  const [error, setError] = useState('')
  const [bookingsError, setBookingsError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true

    loadAdminCustomers(listAdminCustomers)
      .then((records) => { if (active) setCustomers(records) })
      .catch((requestError) => { if (active) setError(requestError.message || 'Customer accounts could not be loaded.') })
      .finally(() => { if (active) setIsLoading(false) })

    loadAdminCustomerBookings(listBookings)
      .then((records) => { if (active) setBookingsByCustomer(records) })
      .catch((requestError) => { if (active) setBookingsError(requestError.message || 'Booking information could not be loaded.') })
      .finally(() => { if (active) setBookingsLoading(false) })

    return () => { active = false }
  }, [retryKey])

  const customersWithBookings = useMemo(
    () => addCustomerBookings(customers, bookingsByCustomer),
    [bookingsByCustomer, customers],
  )
  const counts = useMemo(() => getAdminCustomerCounts(customersWithBookings), [customersWithBookings])
  const countsLoaded = !isLoading && !error
  const displayCount = (count) => countsLoaded ? count.toLocaleString() : '—'
  const visibleCustomers = useMemo(
    () => filterAdminCustomers(customersWithBookings, query, status),
    [customersWithBookings, query, status],
  )
  const detailsCustomer = customersWithBookings.find((customer) => customer.id === detailsCustomerId)

  function retry() {
    setIsLoading(true)
    setBookingsLoading(true)
    setError('')
    setBookingsError('')
    setRetryKey((current) => current + 1)
  }

  return (
    <section className="admin-customers-page" aria-labelledby="admin-customers-title">
      <header className="admin-customers-header"><div><h1 id="admin-customers-title">Customer Management</h1><p>Search customer accounts and review their booking history.</p></div></header>

      <section className="admin-customer-summary" aria-label="Customer totals">
        <article><span>Total customers</span><strong>{displayCount(counts.all)}</strong><small>Registered customer accounts</small></article>
        <article><span>Active customers</span><strong>{displayCount(counts.active)}</strong><small>Accounts enabled</small></article>
        <article><span>Inactive</span><strong>{displayCount(counts.inactive)}</strong><small>Accounts disabled</small></article>
      </section>

      <section className="admin-customers-filters" aria-label="Customer search and filters">
        <div className="admin-customer-tabs" role="tablist" aria-label="Filter customers by status">
          {customerStatuses.map((item) => {
            const count = item === 'All' ? counts.all : counts[item.toLowerCase()]
            return <button key={item} type="button" role="tab" aria-selected={status === item} className={status === item ? 'is-selected' : ''} onClick={() => setStatus(item)}>{item}<span>{displayCount(count)}</span></button>
          })}
        </div>
        <label className="admin-customer-search"><span className="material-symbols-outlined" aria-hidden="true">search</span><input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search name, email, or customer ID" aria-label="Search by customer name, email, or ID" /></label>
      </section>

      {isLoading && <p className="admin-customer-state" role="status">Loading customer accounts…</p>}
      {!isLoading && error && <div className="admin-customer-state admin-customer-load-error" role="alert"><p>{error}</p><button type="button" onClick={retry}>Retry</button></div>}

      {!isLoading && !error && <section className="admin-customer-directory">
        <div className="admin-customer-directory-heading"><div><h2>Customers</h2><p>Showing {visibleCustomers.length.toLocaleString()} of {customers.length.toLocaleString()}</p></div></div>
        {bookingsError && <p className="admin-customer-bookings-warning" role="status">Customer records loaded, but booking information is unavailable. <button type="button" onClick={retry}>Retry</button></p>}
        {customers.length > 0 && visibleCustomers.length > 0 && <>
          <div className="admin-customer-table-scroll"><table><thead><tr><th>Customer</th><th>Email</th><th>Phone</th><th>Customer ID</th><th>Registration Date</th><th>Bookings</th><th>Account Status</th><th>View Details</th></tr></thead><tbody>{visibleCustomers.map((customer) => <CustomerRow key={customer.id} customer={customer} bookingsLoading={bookingsLoading} bookingsError={bookingsError} onView={setDetailsCustomerId} />)}</tbody></table></div>
          <div className="admin-customer-mobile-list">{visibleCustomers.map((customer) => <CustomerCard key={customer.id} customer={customer} bookingsLoading={bookingsLoading} bookingsError={bookingsError} onView={setDetailsCustomerId} />)}</div>
        </>}
        {customers.length === 0 && <div className="admin-customers-empty"><span className="material-symbols-outlined" aria-hidden="true">person_search</span><h3>No registered customers</h3><p>Customer accounts will appear here after registration.</p></div>}
        {customers.length > 0 && visibleCustomers.length === 0 && <div className="admin-customers-empty"><span className="material-symbols-outlined" aria-hidden="true">person_search</span><h3>No customers found</h3><p>Change the search or status filter and try again.</p></div>}
      </section>}

      {detailsCustomer && <CustomerDetails customer={detailsCustomer} bookingsLoading={bookingsLoading} bookingsError={bookingsError} onClose={() => setDetailsCustomerId(null)} />}
      <p className="admin-customer-disclaimer">This directory shows registered account details and booking statuses, dates, and equipment. It does not display delivery addresses, payment balances, or authentication data.</p>
    </section>
  )
}
