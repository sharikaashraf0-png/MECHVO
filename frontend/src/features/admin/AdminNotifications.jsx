import { useEffect, useState } from 'react'
import {
  listAdminNotifications,
  markAdminNotificationRead,
} from '../../api/adminNotifications.js'
import './AdminNotifications.css'

const moduleLinks = {
  "Bookings": "/admin/bookings",
  "Maintenance": "/admin/maintenance",
  "Payments": "/admin/payments",
  "Customer Support": "/admin/support",
  "Equipment": "/admin/equipment",
  "Operations": "/admin/operations"
}

function getCategory(item) {
  const event = String(item.eventType || '').toLowerCase()
  if (/maintenance|breakdown|service/.test(event)) return 'Maintenance'
  if (/payment|invoice|refund/.test(event)) return 'Payments'
  if (/support|ticket/.test(event)) return 'Customer Support'
  if (/owner|verification/.test(event)) return 'Owners'
  if (/return/.test(event)) return 'Bookings'
  if (/mobilization|dispatch|delivery/.test(event)) return 'Operations'
  if (/cancel|booking|rental|quotation/.test(event)) return 'Bookings'
  if (/equipment|listing/.test(event)) return 'Equipment'
  return 'System'
}

const icons = {
  Bookings: 'calendar_month',
  Maintenance: 'build',
  Payments: 'payments',
  'Customer Support': 'support_agent',
  Owners: 'person',
  Equipment: 'construction',
  Operations: 'local_shipping',
  System: 'notifications',
}

function formatDate(value) {
  const date = new Date(value)

  if (!value || Number.isNaN(date.getTime())) {
    return 'Date unavailable'
  }

  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(date)
}

export default function AdminNotifications() {
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All categories')
  const [filter, setFilter] = useState('All')
  const [busy, setBusy] = useState(false)
  const [refreshVersion, setRefreshVersion] = useState(0)

  useEffect(() => {
    let active = true

    listAdminNotifications()
      .then((items) => {
        if (!Array.isArray(items)) {
          throw new Error('Invalid notification response.')
        }

        if (active) {
          setNotifications(items)
          setLoadError('')
        }
      })
      .catch((error) => {
        if (active) {
          setLoadError(error.message || 'Notifications could not be loaded.')
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [refreshVersion])

  const unread = notifications.filter((item) => !item.read).length

  const categories = [
    'All categories',
    ...new Set(notifications.map(getCategory)),
  ]

  const visible = notifications.filter((item) => {
    const itemCategory = getCategory(item)
    const query = search.trim().toLowerCase()

    const matchesSearch = [
      item.title,
      item.message,
      itemCategory,
      item.bookingId,
    ].join(' ').toLowerCase().includes(query)

    return matchesSearch
      && (category === 'All categories' || category === itemCategory)
      && (filter === 'All' || (filter === 'Unread' ? !item.read : item.read))
  })

  function refresh() {
    setLoading(true)
    setLoadError('')
    setActionError('')
    setNotice('')
    setRefreshVersion((current) => current + 1)
  }

  async function markRead(items) {
    if (busy || loading || loadError) return

    const pending = items.filter((item) => !item.read)
    if (!pending.length) return

    setBusy(true)
    setActionError('')
    setNotice('')

    let completed = 0
    let failed = 0

    try {
      for (const item of pending) {
        try {
          const updated = await markAdminNotificationRead(item.id)

          setNotifications((current) =>
            current.map((entry) =>
              entry.id === updated.id ? updated : entry
            )
          )

          completed += 1
        } catch {
          failed += 1
        }
      }

      if (completed) {
        setNotice(
          `${completed} notification${completed === 1 ? '' : 's'} marked as read.`
        )
      }

      if (failed) {
        setActionError(
          `${failed} notification${failed === 1 ? '' : 's'} could not be updated. Refresh and try again.`
        )
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="admin-notifications-page mechvo-notice-center">
      <header className="admin-notice-heading">
        <div className="notice-heading-main">
          <span className="notice-heading-icon material-symbols-outlined" aria-hidden="true">
            notifications
          </span>
          <div>
            <p className="admin-notice-eyebrow">MECHVO ACTIVITY CENTER</p>
            <h1>Notifications</h1>
            <p>Stay updated with important rental activities.</p>
          </div>
        </div>

        <button
          type="button"
          className="notice-secondary"
          onClick={refresh}
          disabled={loading || busy}
        >
          Refresh
        </button>
      </header>

      <section className="admin-notice-summary" aria-label="Notification summary">
        {[
          ['All', 'Total notifications', notifications.length, 'inbox'],
          ['Unread', 'Unread', unread, 'mark_email_unread'],
          ['Read', 'Read', notifications.length - unread, 'task_alt'],
        ].map(([value, label, count, icon]) => (
          <button
            type="button"
            key={value}
            className={`notice-summary-button ${filter === value ? 'active' : ''}`}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
            disabled={loading || Boolean(loadError)}
          >
            <span className="notice-summary-top">
              {label}
              <span className="material-symbols-outlined" aria-hidden="true">
                {icon}
              </span>
            </span>
            <strong>{loading || loadError ? '\u2014' : count}</strong>
          </button>
        ))}
      </section>

      {notice && <p className="admin-notice-feedback" role="status">{notice}</p>}
      {actionError && <p className="admin-live-error" role="alert">{actionError}</p>}

      <section className="admin-notice-list-panel">
        <header>
          <div>
            <h2>Notification inbox</h2>
            <p className="notice-description">
              Notifications saved in MECHVO.
            </p>
          </div>

          <button
            type="button"
            className="notice-primary"
            disabled={!unread || busy || loading || Boolean(loadError)}
            onClick={() => markRead(notifications)}
          >
            {busy ? 'Saving...' : 'Mark all as read'}
          </button>
        </header>

        <div className="admin-notice-filters">
          <label className="admin-notice-search">
            <span className="material-symbols-outlined" aria-hidden="true">search</span>
            <input
              aria-label="Search notifications"
              placeholder="Search notifications..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            {search && (
              <button
                type="button"
                className="notice-clear"
                onClick={() => setSearch('')}
                aria-label="Clear search"
              >
                x
              </button>
            )}
          </label>

          <select
            aria-label="Notification category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categories.map((item) => <option key={item}>{item}</option>)}
          </select>

          <select
            aria-label="Read status"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option>All</option>
            <option>Unread</option>
            <option>Read</option>
          </select>
        </div>

        {loading ? (
          <p className="admin-live-state" role="status">Loading notifications...</p>
        ) : loadError ? (
          <div className="admin-live-error" role="alert">
            <p>{loadError}</p>
            <button type="button" className="notice-secondary" onClick={refresh}>
              Try again
            </button>
          </div>
        ) : (
          <>
            <p className="notice-result-count" aria-live="polite">
              {visible.length} of {notifications.length} notifications
            </p>

            <div className="admin-notice-cards">
              {visible.map((item) => {
                const itemCategory = getCategory(item)

                return (
                  <article
                    key={item.id}
                    className={`admin-notice-card ${item.read ? 'is-read' : 'is-unread'}`}
                  >
                    <div className={`notice-icon notice-icon-${itemCategory.toLowerCase().replaceAll(' ', '-')}`}>
                      <span className="material-symbols-outlined" aria-hidden="true">
                        {icons[itemCategory]}
                      </span>
                    </div>

                    <div className="notice-card-body">
                      <div className="notice-chip-row">
                        <span>{itemCategory}</span>
                        {!item.read && <span className="notice-unread-chip">Unread</span>}
                      </div>

                      <h3>{item.title}</h3>
                      <p>{item.message}</p>
                      <time>{formatDate(item.occurredAt)}</time>
                    </div>

                    <div className="notice-card-actions">
                      {moduleLinks[itemCategory] && (
  <a href={moduleLinks[itemCategory]}>
    Open module
  </a>
)}

                      <button
                        type="button"
                        disabled={item.read || busy}
                        onClick={() => markRead([item])}
                      >
                        {item.read ? 'Read' : 'Mark as read'}
                      </button>
                    </div>
                  </article>
                )
              })}

              {!visible.length && (
                <div className="notice-empty">
                  <span className="material-symbols-outlined" aria-hidden="true">
                    notifications_none
                  </span>
                  <h3>{notifications.length ? 'No matching notifications' : 'You are all caught up'}</h3>
                  <p>
                    {notifications.length
                      ? 'Try changing your search or filters.'
                      : 'New system notifications will appear here.'}
                  </p>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      className="notice-secondary"
                      onClick={() => {
                        setSearch('')
                        setCategory('All categories')
                        setFilter('All')
                      }}
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </section>

      <p className="admin-notice-footnote">
        Notification read status is saved in MECHVO for your admin account.
      </p>
    </main>
  )
}
