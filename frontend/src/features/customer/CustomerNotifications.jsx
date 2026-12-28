import { useEffect, useMemo, useRef, useState } from 'react'
import { listNotifications, markNotificationRead, notificationChangeEvent } from '../../api/notifications.js'
import {
  filterNotifications,
  getNotificationFilterCounts,
  notificationFilters,
  runNotificationReadOnce,
} from './notificationUtils.js'
import './CustomerNotifications.css'

const NOTIFICATION_POLL_INTERVAL_MS = 30_000

function formatNotificationTime(value) {
  return new Intl.DateTimeFormat('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
  }).format(new Date(value))
}

export default function CustomerNotifications() {
  const [notifications, setNotifications] = useState([])
  const [activeFilter, setActiveFilter] = useState('all')
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [actionError, setActionError] = useState('')
  const [markingAll, setMarkingAll] = useState(false)
  const previousUnreadCount = useRef(null)
  const refreshNotifications = useRef(null)
  const readRequests = useRef(new Map())

  useEffect(() => {
    let active = true
    let requestInFlight = false

    async function loadNotifications() {
      if (!active || requestInFlight) return
      requestInFlight = true
      try {
        const records = await listNotifications()
        if (!active) return
        const nextUnreadCount = records.filter((item) => !item.read).length
        if (
          previousUnreadCount.current !== null
          && previousUnreadCount.current !== nextUnreadCount
        ) {
          window.dispatchEvent(new Event(notificationChangeEvent))
        }
        previousUnreadCount.current = nextUnreadCount
        setNotifications(records)
        setHasLoaded(true)
        setLoadError('')
      } catch (loadError) {
        if (active) setLoadError(loadError.message || 'Notifications could not be loaded.')
      } finally {
        requestInFlight = false
        if (active) setLoading(false)
      }
    }

    refreshNotifications.current = loadNotifications
    loadNotifications()
    const intervalId = window.setInterval(loadNotifications, NOTIFICATION_POLL_INTERVAL_MS)
    return () => {
      active = false
      refreshNotifications.current = null
      window.clearInterval(intervalId)
    }
  }, [])

  const unreadCount = useMemo(() => notifications.filter((item) => !item.read).length, [notifications])
  const filterCounts = useMemo(() => getNotificationFilterCounts(notifications), [notifications])
  const filteredNotifications = useMemo(
    () => filterNotifications(notifications, activeFilter),
    [activeFilter, notifications],
  )

  function retryLoad() {
    setLoadError('')
    if (!hasLoaded) setLoading(true)
    refreshNotifications.current?.()
  }

  async function markRead(notificationId) {
    if (readRequests.current.has(notificationId)) return readRequests.current.get(notificationId)
    const notification = notifications.find((item) => item.id === notificationId)
    if (!notification || notification.read) return undefined

    setActionError('')
    setNotifications((current) => current.map((item) => (
      item.id === notificationId ? { ...item, read: true } : item
    )))
    previousUnreadCount.current = Math.max(0, (previousUnreadCount.current ?? unreadCount) - 1)
    return runNotificationReadOnce(notificationId, readRequests.current, async () => {
      try {
        const updated = await markNotificationRead(notificationId)
        setNotifications((current) => current.map((item) => item.id === updated.id ? updated : item))
        window.dispatchEvent(new Event(notificationChangeEvent))
        return updated
      } catch (updateError) {
        setNotifications((current) => current.map((item) => (
          item.id === notificationId ? { ...item, read: false } : item
        )))
        previousUnreadCount.current = (previousUnreadCount.current ?? 0) + 1
        window.dispatchEvent(new Event(notificationChangeEvent))
        setActionError(updateError.message || 'Notification read state could not be saved.')
        throw updateError
      }
    })
  }

  async function markAllRead() {
    const unread = notifications.filter((item) => !item.read)
    if (!unread.length || markingAll) return
    setMarkingAll(true)
    setActionError('')
    const results = await Promise.allSettled(unread.map((item) => markNotificationRead(item.id)))
    const updatedNotifications = results
      .filter((result) => result.status === 'fulfilled')
      .map((result) => result.value)
    if (updatedNotifications.length) {
      const updatedById = new Map(updatedNotifications.map((item) => [item.id, item]))
      previousUnreadCount.current = unread.length - updatedNotifications.length
      setNotifications((current) => current.map((item) => updatedById.get(item.id) || item))
      window.dispatchEvent(new Event(notificationChangeEvent))
    }
    const failure = results.find((result) => result.status === 'rejected')
    if (failure?.status === 'rejected') {
      setActionError(failure.reason?.message || 'Some notifications could not be marked as read.')
    }
    setMarkingAll(false)
  }

  return (
    <section className="customer-notifications-page" aria-labelledby="customer-notifications-title">
      <div className="customer-notifications-breadcrumb"><span>Portal</span><span>/</span><span>Customer Center</span><span>/</span><strong>Notifications</strong><span className="notifications-live-tag">Periodic booking updates</span></div>

      <div className="customer-reminders-banner"><div className="customer-reminders-icon"><span className="material-symbols-outlined" aria-hidden="true">notifications_active</span></div><div><span className="customer-notifications-eyebrow">Booking updates and rental reminders</span><h2>Stay updated on your bookings</h2><p>Status changes and date-based delivery, rental, and return reminders are saved to your account.</p></div><span className="customer-reminders-status">Checks every 30 seconds</span></div>

      <header className="customer-notifications-heading">
        <div><p className="customer-notifications-eyebrow">Customer updates</p><h1 id="customer-notifications-title">Notifications</h1><p>Review booking updates and rental reminders, and mark them as read.</p></div>
        <div className="customer-unread-summary"><span className="material-symbols-outlined" aria-hidden="true">notifications</span><div><strong>{unreadCount}</strong><span>Unread {unreadCount === 1 ? 'notification' : 'notifications'}</span></div></div>
      </header>

      <div className="customer-notifications-toolbar">
        <div className="customer-notification-tabs" role="tablist" aria-label="Filter notifications">
          {notificationFilters.map((filter) => <button key={filter.value} type="button" role="tab" aria-selected={activeFilter === filter.value} className={activeFilter === filter.value ? 'customer-notification-tab is-active' : 'customer-notification-tab'} onClick={() => setActiveFilter(filter.value)}>{filter.label}<span>{filterCounts[filter.value]}</span></button>)}
        </div>
        <button type="button" className="customer-mark-all-read" onClick={markAllRead} disabled={unreadCount === 0 || markingAll}><span className="material-symbols-outlined" aria-hidden="true">done_all</span>{markingAll ? 'Saving…' : 'Mark All as Read'}</button>
      </div>

      {actionError && <p className="customer-notification-error" role="alert">{actionError}</p>}
      {loadError && <div className="customer-notification-error customer-notification-load-error" role="alert"><p>{loadError}</p><button type="button" onClick={retryLoad}>Retry</button></div>}
      {loading && !hasLoaded && <p className="customer-notification-loading" role="status">Loading notifications…</p>}
      {hasLoaded && <div className="customer-notification-list" aria-live="polite">
        {filteredNotifications.length ? filteredNotifications.map((notification) => (
          <article className={`customer-notification-card${notification.read ? ' is-read' : ' is-unread'}`} key={notification.id} onClick={() => { markRead(notification.id)?.catch(() => {}) }} onKeyDown={(event) => {
            if (event.target !== event.currentTarget) return
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              markRead(notification.id)?.catch(() => {})
            }
          }} tabIndex={notification.read ? undefined : 0}>
            <div className={`customer-notification-icon notification-${notification.category}`}><span className="material-symbols-outlined" aria-hidden="true">{notification.icon}</span></div>
            <div className="customer-notification-content">
              <div className="customer-notification-meta"><span className={`customer-notification-category notification-${notification.category}`}>{notification.kind}</span>{!notification.read && <span className="customer-notification-unread-dot" aria-label="Unread" title="Unread" />}</div>
              <h2>{notification.title}</h2>
              <p>{notification.message}</p>
              <div className="customer-notification-footer"><time dateTime={notification.occurredAt}><span className="material-symbols-outlined" aria-hidden="true">schedule</span>{formatNotificationTime(notification.occurredAt)}</time><div className="customer-notification-actions"><a href={notification.actionHref} onClick={(event) => {
                if (notification.read) return
                event.preventDefault()
                markRead(notification.id)
                  .catch(() => {})
                  .finally(() => window.location.assign(notification.actionHref))
              }}>{notification.actionLabel}<span aria-hidden="true"> &rarr;</span></a></div></div>
            </div>
          </article>
        )) : <div className="customer-notifications-empty"><span className="material-symbols-outlined" aria-hidden="true">notifications_off</span><h2>No notifications in this filter</h2><p>{notifications.length ? 'Choose another filter to see your booking updates.' : 'Booking updates and date-based rental reminders will appear here.'}</p></div>}
      </div>}

      <aside className="customer-notification-help"><span className="material-symbols-outlined" aria-hidden="true">info</span><p>Booking updates and rental reminders are stored in your MECHVO account and remain available after you sign out or refresh this page.</p></aside>
    </section>
  )
}
