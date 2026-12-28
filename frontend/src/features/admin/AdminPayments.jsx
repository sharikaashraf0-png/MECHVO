import { useEffect, useMemo, useRef, useState } from 'react'
import { createPendingPayment, fetchPaymentBookings, fetchPayments, updatePayment } from '../../api/payments.js'
import { calculatePaymentBalances, getBookingPaymentAction } from '../payments/paymentBalances.js'
import './AdminPayments.css'

const paymentMethods = ['Bank Transfer', 'Cash', 'Check', 'Other']
const paymentStatuses = ['All', 'Pending', 'Paid', 'Failed', 'Refunded']
const transitions = {
  pending: ['pending', 'paid', 'failed'],
  failed: ['failed', 'pending', 'paid'],
  paid: ['paid', 'refunded'],
  refunded: ['refunded'],
}
const money = (value) => {
  if (value === null || value === undefined || value === '') return 'Not available'
  const amount = Number(value)
  return Number.isFinite(amount)
    ? new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(amount)
    : 'Invalid amount'
}
const displayDate = (value) => value ? new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(new Date(value)) : '—'
const statusClass = (status) => `admin-payment-status payment-${status.toLowerCase()}`
const bookingCode = (id) => `BK-${id}`

function createIdempotencyKey() {
  if (typeof window.crypto?.randomUUID === 'function') return window.crypto.randomUUID()
  if (typeof window.crypto?.getRandomValues === 'function') {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16))
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  }
  throw new Error('This browser cannot securely create a payment request key.')
}

function PendingPaymentForm({ bookings, payments, onClose, onCreated }) {
  const payableBookings = bookings.filter((booking) => getBookingPaymentAction(booking, payments).eligible)
  const firstBooking = payableBookings[0]
  const [bookingId, setBookingId] = useState(String(firstBooking?.id || ''))
  const [amount, setAmount] = useState(firstBooking ? firstBooking.remainingBalance.toFixed(2) : '')
  const [method, setMethod] = useState(paymentMethods[0])
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const idempotencyKey = useRef('')
  const selectedBooking = payableBookings.find((booking) => String(booking.id) === bookingId)

  function updateBooking(event) {
    const nextBookingId = event.target.value
    const nextBooking = payableBookings.find((booking) => String(booking.id) === nextBookingId)
    setBookingId(nextBookingId)
    setAmount(nextBooking ? nextBooking.remainingBalance.toFixed(2) : '')
    idempotencyKey.current = ''
  }

  async function submit(event) {
    event.preventDefault()
    const parsedAmount = Number(amount)
    if (saving) return
    if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) {
      setError('Enter a valid INR amount with up to two decimal places.')
      return
    }
    if (!bookingId || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError('Choose a booking and enter an amount greater than zero.')
      return
    }
    if (!selectedBooking || parsedAmount > selectedBooking.remainingBalance) {
      setError(`Amount cannot exceed the remaining balance of ${money(selectedBooking?.remainingBalance || 0)}.`)
      return
    }
    setSaving(true)
    setError('')
    try {
      if (!idempotencyKey.current) idempotencyKey.current = createIdempotencyKey()
      const payment = await createPendingPayment({
        booking_id: Number(bookingId),
        amount: parsedAmount.toFixed(2),
        payment_method: method,
        idempotency_key: idempotencyKey.current,
      })
      onCreated(payment)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  function updateAmount(event) {
    setAmount(event.target.value)
    idempotencyKey.current = ''
  }

  function updateMethod(event) {
    setMethod(event.target.value)
    idempotencyKey.current = ''
  }

  return <div className="payment-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}><form className="payment-dialog" onSubmit={submit} role="dialog" aria-modal="true" aria-labelledby="payment-form-title"><header><div><span className="payment-eyebrow">PENDING PAYMENT RECORD</span><h2 id="payment-form-title">Record a payment</h2><p>This creates a pending record only. No money is processed.</p></div><button type="button" onClick={onClose} aria-label="Close" disabled={saving}>×</button></header>
    {payableBookings.length ? <div className="payment-form-grid"><label className="payment-wide">Booking *<select required disabled={saving} value={bookingId} onChange={updateBooking}>{payableBookings.map((booking) => <option key={booking.id} value={booking.id}>{bookingCode(booking.id)} · {booking.customer_name} · {booking.equipment_name} · Remaining {money(booking.remainingBalance)}</option>)}</select></label><label>Amount (INR) *<input type="number" min="0.01" max={selectedBooking?.remainingBalance} step="0.01" required disabled={saving} value={amount} onChange={updateAmount} /><small>Remaining balance: {money(selectedBooking?.remainingBalance)}</small></label><label>Payment method *<select disabled={saving} value={method} onChange={updateMethod}>{paymentMethods.map((item) => <option key={item}>{item}</option>)}</select></label></div> : <p className="payment-error">No eligible bookings with an outstanding balance. Review booking approval, customer confirmation and pending payments.</p>}
    <p className="payment-manual-note">Only an Admin can later mark this record paid, and only after independently verifying the transaction.</p>{error && <p className="payment-error" role="alert">{error}</p>}<footer><button type="button" className="payment-secondary" onClick={onClose} disabled={saving}>Cancel</button><button className="payment-primary" type="submit" disabled={saving || !payableBookings.length}>{saving ? 'Saving…' : 'Create pending record'}</button></footer></form></div>
}

function PaymentDetails({ payment, balance, onClose, onUpdated }) {
  const [nextStatus, setNextStatus] = useState(payment.payment_status)
  const [reference, setReference] = useState(payment.transaction_reference || '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const availableStatuses = transitions[payment.payment_status] || [payment.payment_status]

  async function submit(event) {
    event.preventDefault()
    if (saving) return
    if (nextStatus === 'paid' && payment.payment_status !== 'paid' && !reference.trim()) {
      setError('Enter the verified transaction reference or cash receipt number.')
      return
    }
    if (nextStatus === 'paid' && payment.payment_status !== 'paid' && !window.confirm('Confirm that this transaction was independently verified before marking it paid?')) return
    if (
      nextStatus === 'refunded' &&
      payment.payment_status !== 'refunded' &&
      !window.confirm('Confirm that the full amount was refunded externally. This action restores the booking balance and cannot be reversed.')
    ) return

    setSaving(true)
    setError('')
    try {
      const updated = await updatePayment(payment.id, {
        payment_status: nextStatus,
        transaction_reference: ['paid', 'refunded'].includes(payment.payment_status)
          ? null
          : reference.trim() || null,
      })
      onUpdated(updated)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSaving(false)
    }
  }

  return <div className="payment-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}><section className="payment-dialog payment-detail" role="dialog" aria-modal="true" aria-labelledby="payment-detail-title"><div className="print-invoice"><header className="print-brand"><div><strong>MECHVO</strong><small>PAYMENT RECORD · NOT A RECEIPT</small></div><span>MANUALLY RECORDED</span></header><div className="invoice-detail-head"><div><span className="payment-eyebrow">PAYMENT RECORD</span><h2 id="payment-detail-title">PAY-{payment.id}</h2><span className={statusClass(payment.payment_status)}>{payment.payment_status}</span></div><button className="no-print" type="button" disabled={saving} onClick={onClose} aria-label="Close">×</button></div><div className="invoice-parties"><div><small>CUSTOMER</small><strong>{payment.customer_name}</strong><span>{payment.customer_email}</span></div><div><small>BOOKING</small><span>{bookingCode(payment.booking_id)} · {payment.booking_status}</span><span>{payment.equipment_name}</span><span>{displayDate(payment.booking_start_date)} – {displayDate(payment.booking_end_date)}</span></div></div>    <div className="invoice-detail-lines"><div><span>Payment amount</span><strong>{money(payment.amount)}</strong></div><div><span>Booking total</span><strong>{money(balance?.bookingTotal ?? payment.booking_total_amount)}</strong></div><div><span>Total paid</span><strong>{money(balance?.totalPaid)}</strong></div><div><span>Remaining balance</span><strong>{money(balance?.remainingBalance)}</strong></div>{balance?.overpaidAmount > 0 && <div><span>Historical overpayment</span><strong>{money(balance.overpaidAmount)}</strong></div>}<div><span>Payment method</span><strong>{payment.payment_method}</strong></div><div><span>Created</span><strong>{displayDate(payment.created_at)}</strong></div><div><span>Transaction reference</span><strong>{payment.transaction_reference || 'Not recorded'}</strong></div><div><span>Marked paid</span><strong>{displayDate(payment.paid_at)}</strong></div></div><p className="payment-receipt-note">
      {payment.payment_status === 'paid'
        ? 'This acknowledgement reflects a manually verified payment record. It is not a tax invoice or bank-issued receipt.'
        : 'This record does not establish that funds were received.'}
    </p>
    <section className="payment-history no-print"><h3>Admin status update</h3><form className="payment-status-form" onSubmit={submit}><label>Status<select value={nextStatus} onChange={(event) => setNextStatus(event.target.value)} disabled={saving}>{availableStatuses.map((item) => <option key={item} value={item}>{item}</option>)}</select></label><label>Transaction reference<input value={reference} onChange={(event) => setReference(event.target.value)} maxLength="150" placeholder="Transaction reference or cash receipt number" disabled={saving || ['paid', 'refunded'].includes(payment.payment_status)} /></label><small>Mark paid only after confirming funds were actually received. MECHVO does not process or verify payments.</small>{error && <p className="payment-error" role="alert">{error}</p>}<button type="submit" className="payment-primary" disabled={saving || (nextStatus === payment.payment_status && reference === (payment.transaction_reference || ''))}>{saving ? 'Saving…' : 'Save status'}</button></form></section></div><footer className="no-print invoice-actions"><button className="payment-secondary" disabled={saving} onClick={onClose}>Close</button><button className="payment-primary" onClick={() => window.print()}>{payment.payment_status === 'paid' ? 'Print acknowledgement' : 'Print record'}</button></footer></section></div>
}

export default function AdminPayments() {
  const [payments, setPayments] = useState([])
  const [bookings, setBookings] = useState([])
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('All')
  const [showCreate, setShowCreate] = useState(false)
  const [selected, setSelected] = useState(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let active = true
    Promise.all([fetchPayments(), fetchPaymentBookings()])
      .then(([paymentRecords, bookingRecords]) => {
        if (active) {
          setPayments(paymentRecords)
          setBookings(bookingRecords)
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message) })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [])

  const filtered = useMemo(() => payments.filter((payment) => {
    const matchesStatus = filter === 'All' || payment.payment_status.toLowerCase() === filter.toLowerCase()
    const query = search.trim().toLowerCase()
    const matchesSearch = !query || [
      `pay-${payment.id}`,
      bookingCode(payment.booking_id),
      payment.customer_name,
      payment.customer_email,
      payment.equipment_name,
      payment.transaction_reference || '',
    ].some((value) => String(value ?? '').toLowerCase().includes(query))
    return matchesStatus && matchesSearch
  }), [payments, filter, search])

  const bookingBalances = useMemo(
    () => calculatePaymentBalances(bookings, payments),
    [bookings, payments],
  )
  const balanceByBookingId = useMemo(
    () => new Map(bookingBalances.map((booking) => [Number(booking.id), booking])),
    [bookingBalances],
  )
  const totals = useMemo(() => {
    const cents = (amount) => Math.round(Number(amount || 0) * 100)
    const pendingCents = payments.reduce(
      (sum, payment) => sum + (payment.payment_status === 'pending' ? cents(payment.amount) : 0),
      0,
    )
    return {
      bookingTotal: bookingBalances.reduce((sum, booking) => sum + cents(booking.bookingTotal), 0) / 100,
      paid: bookingBalances.reduce((sum, booking) => sum + cents(booking.totalPaid), 0) / 100,
      remaining: bookingBalances.reduce((sum, booking) => sum + cents(booking.remainingBalance), 0) / 100,
      pending: pendingCents / 100,
    }
  }, [bookingBalances, payments])

  function addPayment(payment) {
    setPayments((current) => [payment, ...current.filter((item) => item.id !== payment.id)])
    setShowCreate(false)
    setNotice(`Pending payment record PAY-${payment.id} saved. No money was processed.`)
    setError('')
  }

  function saveUpdatedPayment(payment) {
    setPayments((current) => current.map((item) => item.id === payment.id ? payment : item))
    setSelected(payment)
    setNotice(`Payment record PAY-${payment.id} updated.`)
  }

  return <main className="admin-payments-page"><div className="admin-payments-heading"><div><p className="payment-eyebrow">OPERATIONS CORE / PAYMENT LEDGER</p><h1>Payments</h1><p>Review payment records linked to customer bookings.</p></div><button className="payment-primary" type="button" onClick={() => setShowCreate(true)} disabled={loading || Boolean(error) || !bookingBalances.some((booking) => getBookingPaymentAction(booking, payments).eligible)}>＋ Record pending payment</button></div><div className="payment-sample-banner"><b>MANUAL RECORDS ONLY</b> MECHVO does not charge customers or connect to a payment gateway.</div>{notice && <p className="payment-notice" role="status">{notice}</p>}{error && <p className="payment-error" role="alert">{error}</p>}
    <section className="payment-summary"><article><span>Booking total</span><strong>{money(totals.bookingTotal)}</strong><small>{bookings.length} customer bookings</small></article><article><span>Net paid</span><strong>{money(totals.paid)}</strong><small>Verified paid records, excluding refunds</small></article><article><span>Remaining balance</span><strong>{money(totals.remaining)}</strong><small>Recorded booking balances</small></article><article><span>Pending</span><strong>{money(totals.pending)}</strong><small>Awaiting external verification</small></article></section>
    <section className="payment-records"><header><div><span className="payment-eyebrow">PAYMENT LEDGER</span><h2>Payment records</h2></div><label className="payment-search">⌕<input aria-label="Search payments" placeholder="Search payment, customer, equipment or booking" value={search} onChange={(event) => setSearch(event.target.value)} /></label></header><div className="payment-filter-row"><div className="payment-filter-tabs">{paymentStatuses.map((item) => <button type="button" key={item} className={filter === item ? 'active' : ''} onClick={() => setFilter(item)}>{item}{item === 'All' ? ` (${payments.length})` : ` (${payments.filter((payment) => payment.payment_status.toLowerCase() === item.toLowerCase()).length})`}</button>)}</div><small>{loading ? 'Loading records…' : `${filtered.length} shown`}</small></div><div className="payment-table-wrap"><table><thead><tr><th>Payment ID</th><th>Customer</th><th>Equipment &amp; booking</th><th>Booking balance</th><th>Recorded</th><th>Amount / method</th><th>Status</th><th>Actions</th></tr></thead><tbody>{filtered.map((payment) => { const balance = balanceByBookingId.get(Number(payment.booking_id)); return <tr key={payment.id}><td><strong>PAY-{payment.id}</strong><small>{payment.transaction_reference || 'No transaction reference'}</small></td><td><strong>{payment.customer_name}</strong><small>{payment.customer_email}</small></td><td><strong>{payment.equipment_name}</strong><small>{bookingCode(payment.booking_id)}</small></td><td className="payment-booking-balance">{balance ? <><strong>Total {money(balance.bookingTotal)}</strong><small>Paid {money(balance.totalPaid)}</small><small>Remaining {money(balance.remainingBalance)}</small>{balance.overpaidAmount > 0 && <small className="payment-overpaid-note">Overpaid {money(balance.overpaidAmount)}</small>}</> : <small>Balance unavailable</small>}</td><td>{displayDate(payment.created_at)}</td><td><strong>{money(payment.amount)}</strong><small>{payment.payment_method}</small></td><td><span className={statusClass(payment.payment_status)}>{payment.payment_status}</span></td><td><div className="payment-row-actions"><button type="button" onClick={() => setSelected(payment)}>View / update</button></div></td></tr> })}</tbody></table>{!loading && filtered.length === 0 && <p className="payment-empty">{error ? 'Payment records could not be loaded.' : 'No payment records match this search or status.'}</p>}</div><div className="payment-mobile-list">{filtered.map((payment) => { const balance = balanceByBookingId.get(Number(payment.booking_id)); return <article key={payment.id}><header><div><strong>PAY-{payment.id}</strong><small>{payment.customer_name} · {payment.customer_email}</small></div><span className={statusClass(payment.payment_status)}>{payment.payment_status}</span></header><p>{payment.equipment_name} · {bookingCode(payment.booking_id)}</p><div className="payment-mobile-facts"><span>Booking total: {money(balance?.bookingTotal)}</span><span>Total paid: {money(balance?.totalPaid)}</span><span>Remaining: {money(balance?.remainingBalance)}</span>{balance?.overpaidAmount > 0 && <span>Overpaid: {money(balance.overpaidAmount)}</span>}<span>Recorded: {displayDate(payment.created_at)}</span><span>Amount: {money(payment.amount)}</span><span>Method: {payment.payment_method}</span><span>Reference: {payment.transaction_reference || '—'}</span></div><footer><button type="button" onClick={() => setSelected(payment)}>View / update status</button></footer></article> })}</div></section><p className="payment-footnote">Payment records are stored in the backend. A paid status must reflect an independently verified transaction; no payment is processed by this page.</p>
    {showCreate && <PendingPaymentForm bookings={bookingBalances} payments={payments} onClose={() => setShowCreate(false)} onCreated={addPayment} />}{selected && <PaymentDetails key={`${selected.id}-${selected.payment_status}-${selected.transaction_reference || ""}`} payment={selected} balance={balanceByBookingId.get(Number(selected.booking_id))} onClose={() => setSelected(null)} onUpdated={saveUpdatedPayment} />}
  </main>
}
