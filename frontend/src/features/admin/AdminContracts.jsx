import { useEffect, useMemo, useRef, useState } from 'react'
import {
  createAdminContractFromBooking,
  getAdminContract,
  listAdminContracts,
  updateAdminContractStatus,
} from '../../api/adminContracts.js'
import { listBookings } from '../../api/bookings.js'
import {
  ALL_CONTRACTS,
  CONTRACT_STATUSES,
  createContractAndRefresh,
  filterAdminContracts,
  formatContractDate,
  getAllowedContractTransitions,
  getContractActionError,
  getAdminContractsPageState,
  getContractDuration,
  loadEligibleContractBookings,
  mapAdminContract,
  runExclusively,
  updateContractStatusAndRefresh,
} from './adminContractsData.js'
import './AdminContracts.css'

const money = (value) =>
  `$${value.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`

function contractStatusClass(status) {
  return `admin-contract-status contract-${status.toLowerCase()}`
}

function expiryLabel(daysUntilExpiry) {
  if (daysUntilExpiry < 0) {
    const days = Math.abs(daysUntilExpiry)
    return `Ended ${days} ${days === 1 ? 'day' : 'days'} ago`
  }
  if (daysUntilExpiry === 0) return 'Ends today'
  return `${daysUntilExpiry} days remaining`
}

function CreateContractDialog({ contracts, onClose, onCreate, submitting }) {
  const [bookings, setBookings] = useState([])
  const [selectedId, setSelectedId] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [requestVersion, setRequestVersion] = useState(0)

  useEffect(() => {
    let active = true

    async function loadBookings() {
      try {
        const eligible = await loadEligibleContractBookings(
          listBookings,
          contracts,
        )
        if (active) setBookings(eligible)
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Approved bookings could not be loaded.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadBookings()
    return () => {
      active = false
    }
  }, [contracts, requestVersion])

  function retryBookings() {
    setError('')
    setLoading(true)
    setRequestVersion((version) => version + 1)
  }

  return (
    <div
      className="admin-contract-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose()
      }}
    >
      <section
        className="admin-contract-detail-drawer admin-contract-booking-picker"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-contract-title"
      >
        <header className="admin-contract-detail-controls">
          <div>
            <p className="admin-contract-eyebrow">Create from booking</p>
            <h2 id="create-contract-title">Select an approved booking</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close create contract"
            disabled={submitting}
          >
            ×
          </button>
        </header>

        <p className="admin-contract-picker-intro">
          A Draft contract will be created using the selected booking’s
          customer, equipment, rental dates, and total amount.
        </p>

        {loading && (
          <div className="admin-contract-state" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">
              progress_activity
            </span>
            <p>Loading approved bookings…</p>
          </div>
        )}

        {!loading && error && (
          <div className="admin-contract-state" role="alert">
            <p>{error}</p>
            <button
              className="admin-contract-retry"
              type="button"
              onClick={retryBookings}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && bookings.length === 0 && (
          <div className="admin-contract-empty">
            <span className="material-symbols-outlined" aria-hidden="true">
              event_busy
            </span>
            <h3>No eligible bookings</h3>
            <p>
              There are no Approved bookings without an existing contract.
            </p>
          </div>
        )}

        {!loading && !error && bookings.length > 0 && (
          <div className="admin-contract-booking-options">
            {bookings.map((booking) => (
              <label
                className={`admin-contract-booking-option${String(booking.id) === selectedId ? ' selected' : ''}`}
                key={booking.id}
              >
                <input
                  type="radio"
                  name="contract-booking"
                  value={booking.id}
                  checked={String(booking.id) === selectedId}
                  onChange={(event) => setSelectedId(event.target.value)}
                  disabled={submitting}
                />
                <span className="admin-contract-booking-option-content">
                  <strong>Booking #{booking.id}</strong>
                  <span>{booking.customerName}</span>
                  <span>{booking.equipmentName}</span>
                  <small>
                    {formatContractDate(booking.startDate)} –{' '}
                    {formatContractDate(booking.endDate)}
                  </small>
                  <b>{money(booking.totalAmount)}</b>
                </span>
              </label>
            ))}
          </div>
        )}

        <footer className="admin-contract-detail-actions">
          <button type="button" onClick={onClose} disabled={submitting}>
            Cancel
          </button>
          <button
            type="button"
            className="admin-contract-create-action"
            disabled={loading || Boolean(error) || !selectedId || submitting}
            onClick={() => void onCreate(Number(selectedId))}
          >
            {submitting ? 'Creating draft…' : 'Create Draft Contract'}
          </button>
        </footer>
      </section>
    </div>
  )
}

function ContractCard({ contract, onView }) {
  const { customer, equipment } = contract.booking

  return (
    <article className="admin-contract-card">
      <div className="admin-contract-card-head">
        <div>
          <strong>{contract.contractNumber}</strong>
          <small>Created {formatContractDate(contract.createdAt)}</small>
        </div>
        <span className={contractStatusClass(contract.status)}>
          {contract.status}
        </span>
      </div>
      <h3>{customer.fullName}</h3>
      <p>{customer.email}</p>
      <div className="admin-contract-card-equipment">
        <div>
          <strong>{equipment.name}</strong>
          <small>
            {formatContractDate(contract.booking.startDate)} –{' '}
            {formatContractDate(contract.booking.endDate)} ·{' '}
            {getContractDuration(
              contract.booking.startDate,
              contract.booking.endDate,
            )}{' '}
            days
          </small>
          <small>{expiryLabel(contract.daysUntilExpiry)}</small>
        </div>
      </div>
      <div className="admin-contract-card-bottom">
        <span>Booking #{contract.bookingId}</span>
        <strong>{money(contract.booking.totalAmount)}</strong>
      </div>
      {contract.expiryReminder && (
        <p className="admin-contract-expiry-reminder">
          <span className="material-symbols-outlined" aria-hidden="true">
            notifications_active
          </span>
          Active contract · {expiryLabel(contract.daysUntilExpiry)}
        </p>
      )}
      <div className="admin-contract-card-actions">
        <button type="button" onClick={() => onView(contract.id)}>
          View details
        </button>
      </div>
    </article>
  )
}

function ContractDetails({ contractId, onClose, onStatusUpdate }) {
  const [contract, setContract] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [actionError, setActionError] = useState('')
  const [actionMessage, setActionMessage] = useState('')
  const [savingStatus, setSavingStatus] = useState(false)
  const [requestVersion, setRequestVersion] = useState(0)
  const statusGuard = useRef(false)

  useEffect(() => {
    let active = true

    async function loadContract() {
      try {
        const response = await getAdminContract(contractId)
        if (active) setContract(mapAdminContract(response))
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'The contract details could not be loaded.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadContract()
    return () => {
      active = false
    }
  }, [contractId, requestVersion])

  function retryContract() {
    setContract(null)
    setError('')
    setLoading(true)
    setRequestVersion((version) => version + 1)
  }

  async function changeStatus(status) {
    const result = await runExclusively(statusGuard, async () => {
      setSavingStatus(true)
      setActionError('')
      setActionMessage('')
      try {
        const updated = await onStatusUpdate(
          contract.id,
          contract.status,
          contract.daysUntilExpiry,
          status,
        )
        setContract(updated)
        setActionMessage(`Contract status updated to ${updated.status}.`)
      } catch (requestError) {
        setActionError(getContractActionError(requestError))
      } finally {
        setSavingStatus(false)
      }
    })
    return result
  }

  const customer = contract?.booking.customer
  const equipment = contract?.booking.equipment
  const allowedTransitions = contract
    ? getAllowedContractTransitions(
        contract.status,
        contract.daysUntilExpiry,
      )
    : []

  return (
    <div
      className="admin-contract-overlay"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <section
        className="admin-contract-detail-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="contract-detail-title"
      >
        <header className="admin-contract-detail-controls">
          <div>
            {contract && (
              <span className={contractStatusClass(contract.status)}>
                {contract.status}
              </span>
            )}
            <h2 id="contract-detail-title">
              {contract ? contract.contractNumber : 'Contract details'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close contract details"
          >
            ×
          </button>
        </header>

        {loading && (
          <div className="admin-contract-state" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">
              progress_activity
            </span>
            <p>Loading contract details…</p>
          </div>
        )}

        {!loading && error && (
          <div className="admin-contract-state" role="alert">
            <p>{error}</p>
            <button
              className="admin-contract-retry"
              type="button"
              onClick={retryContract}
            >
              Retry
            </button>
          </div>
        )}

        {!loading && !error && contract && (
          <>
            <article className="admin-contract-print-sheet">
              <header className="print-contract-brand">
                <img
                  src="/mechvo-logo.png"
                  alt="MECHVO Smart Equipment Rentals"
                />
                <div>
                  <span>MECHVO · CONTRACT RECORD</span>
                  <h1>Contract details</h1>
                  <strong>{contract.contractNumber}</strong>
                </div>
              </header>
              <div className="print-contract-watermark">
                DATABASE RECORD · NOT A SIGNED AGREEMENT
              </div>
              <div className="print-contract-parties">
                <section>
                  <span>Customer</span>
                  <strong>{customer.fullName}</strong>
                  <small>{customer.email}</small>
                  {customer.phone && <small>{customer.phone}</small>}
                </section>
                <section>
                  <span>Equipment</span>
                  <strong>{equipment.name}</strong>
                  <small>{equipment.category}</small>
                  {(equipment.brand || equipment.model) && (
                    <small>
                      {[equipment.brand, equipment.model]
                        .filter(Boolean)
                        .join(' ')}
                    </small>
                  )}
                  {equipment.location && <small>{equipment.location}</small>}
                </section>
              </div>
              <div className="print-contract-grid">
                <div>
                  <span>Contract number</span>
                  <strong>{contract.contractNumber}</strong>
                </div>
                <div>
                  <span>Contract status</span>
                  <strong>{contract.status}</strong>
                </div>
                <div>
                  <span>Booking ID</span>
                  <strong>#{contract.bookingId}</strong>
                </div>
                <div>
                  <span>Booking status</span>
                  <strong>{contract.booking.status}</strong>
                </div>
                <div>
                  <span>Rental start date</span>
                  <strong>{formatContractDate(contract.booking.startDate)}</strong>
                </div>
                <div>
                  <span>Rental end date</span>
                  <strong>{formatContractDate(contract.booking.endDate)}</strong>
                </div>
                <div>
                  <span>Rental duration</span>
                  <strong>
                    {getContractDuration(
                      contract.booking.startDate,
                      contract.booking.endDate,
                    )}{' '}
                    days
                  </strong>
                </div>
                <div>
                  <span>Booking total</span>
                  <strong>{money(contract.booking.totalAmount)}</strong>
                </div>
                <div>
                  <span>Created</span>
                  <strong>{formatContractDate(contract.createdAt)}</strong>
                </div>
                <div>
                  <span>Last updated</span>
                  <strong>{formatContractDate(contract.updatedAt)}</strong>
                </div>
                <div>
                  <span>Expiry information</span>
                  <strong>{expiryLabel(contract.daysUntilExpiry)}</strong>
                </div>
              </div>
              <footer className="print-contract-footer">
                <strong>READ-ONLY DATABASE DETAILS</strong>
                <p>
                  This view reflects the contract and linked booking records.
                  It is not a signed or electronically verified agreement.
                </p>
              </footer>
            </article>
            <footer className="admin-contract-detail-actions">
              <button type="button" onClick={() => window.print()}>
                <span className="material-symbols-outlined" aria-hidden="true">
                  print
                </span>
                Print details
              </button>
            </footer>
            <section
              className="admin-contract-status-actions"
              aria-label="Contract status actions"
            >
              <h3>Update status</h3>
              <p>
                Contract details are linked to the booking and cannot be edited
                here.
              </p>
              {actionError && (
                <p className="admin-contract-error" role="alert">
                  {actionError}
                </p>
              )}
              {actionMessage && (
                <p className="admin-contract-message" role="status">
                  {actionMessage}
                </p>
              )}
              {allowedTransitions.length > 0 ? (
                <div className="admin-contract-status-buttons">
                  {allowedTransitions.map((nextStatus) => (
                    <button
                      type="button"
                      key={nextStatus}
                      disabled={savingStatus}
                      onClick={() => void changeStatus(nextStatus)}
                    >
                      {savingStatus
                        ? 'Updating…'
                        : `Mark ${nextStatus}`}
                    </button>
                  ))}
                </div>
              ) : (
                <p className="admin-contract-terminal-note">
                  {contract.status} contracts cannot be moved to another
                  status.
                </p>
              )}
            </section>
          </>
        )}
      </section>
    </div>
  )
}

export default function AdminContracts() {
  const [contracts, setContracts] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState(ALL_CONTRACTS)
  const [viewingId, setViewingId] = useState(null)
  const [requestVersion, setRequestVersion] = useState(0)
  const [createDialogOpen, setCreateDialogOpen] = useState(false)
  const [creatingContract, setCreatingContract] = useState(false)
  const [notice, setNotice] = useState('')
  const submissionGuard = useRef(false)

  useEffect(() => {
    let active = true

    async function loadContracts() {
      try {
        const response = await listAdminContracts()
        if (!Array.isArray(response)) {
          throw new Error('The contracts API returned an invalid response.')
        }
        const mappedContracts = response.map(mapAdminContract)
        if (active) setContracts(mappedContracts)
      } catch (requestError) {
        if (active) {
          setError(
            requestError instanceof Error
              ? requestError.message
              : 'Contracts could not be loaded.',
          )
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    void loadContracts()
    return () => {
      active = false
    }
  }, [requestVersion])

  function retryContracts() {
    setError('')
    setLoading(true)
    setRequestVersion((version) => version + 1)
  }

  async function refreshContractList() {
    try {
      const response = await listAdminContracts()
      if (!Array.isArray(response)) {
        throw new Error('The contracts API returned an invalid response.')
      }
      setContracts(response.map(mapAdminContract))
      setError('')
      return true
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : 'Contracts could not be refreshed.',
      )
      return false
    }
  }

  async function createContract(bookingId) {
    const result = await runExclusively(submissionGuard, async () => {
      setCreatingContract(true)
      setNotice('')
      try {
        const contract = await createContractAndRefresh({
          bookingId,
          create: createAdminContractFromBooking,
          refresh: async () => {
            const refreshed = await refreshContractList()
            if (!refreshed) {
              setNotice(
                'Contract created, but the list could not be refreshed. Use Retry to reload.',
              )
            }
          },
        })
        setCreateDialogOpen(false)
        setViewingId(contract.id)
        setNotice(`${contract.contractNumber} was created as a Draft contract.`)
      } catch (requestError) {
        const message = getContractActionError(requestError)
        if (/already exists|duplicate/i.test(message)) {
          const refreshed = await refreshContractList()
          setNotice(
            refreshed
              ? `${message} The contract list was refreshed.`
              : `${message} The contract list could not be refreshed; use Retry.`,
          )
          return
        }
        setNotice(message)
      } finally {
        setCreatingContract(false)
      }
    })
    return result
  }

  async function changeContractStatus(
    contractId,
    currentStatus,
    daysUntilExpiry,
    nextStatus,
  ) {
    return updateContractStatusAndRefresh({
      contractId,
      currentStatus,
      daysUntilExpiry,
      status: nextStatus,
      update: updateAdminContractStatus,
      refresh: async (updatedContract) => {
        setContracts((current) => [
          updatedContract,
          ...current.filter((item) => item.id !== updatedContract.id),
        ])
        const refreshed = await refreshContractList()
        if (!refreshed) {
          setNotice(
            `Status changed to ${updatedContract.status}, but the list could not be refreshed. Use Retry to reload.`,
          )
        } else {
          setNotice(
            `${updatedContract.contractNumber} status changed to ${updatedContract.status}.`,
          )
        }
      },
    })
  }

  const pageState = getAdminContractsPageState({ loading, error, contracts })
  const counts = useMemo(
    () =>
      contracts.reduce(
        (result, contract) => {
          result.all += 1
          result[contract.status.toLowerCase()] += 1
          return result
        },
        { all: 0, draft: 0, active: 0, expired: 0, cancelled: 0 },
      ),
    [contracts],
  )
  const filtered = useMemo(
    () => filterAdminContracts(contracts, status, search),
    [contracts, search, status],
  )
  const reminders = useMemo(
    () =>
      contracts
        .filter((contract) => contract.expiryReminder)
        .sort((left, right) => left.daysUntilExpiry - right.daysUntilExpiry),
    [contracts],
  )
  const statuses = [ALL_CONTRACTS, ...CONTRACT_STATUSES]
  const countValue = (count) =>
    loading || error ? '—' : count

  return (
    <section
      className="admin-contracts-page"
      aria-labelledby="admin-contracts-title"
    >
      <div className="admin-contracts-breadcrumb">
        <span>Fleet Operations</span>
        <span>/</span>
        <strong>Legal &amp; Agreements</strong>
        <span className="admin-contracts-sample">
          <i />
          Database contracts
        </span>
      </div>

      <header className="admin-contracts-heading">
        <div>
          <p className="admin-contract-eyebrow">
            Fleet operations · Legal &amp; agreements
          </p>
          <div className="admin-contract-title-line">
            <h1 id="admin-contracts-title">Contract Management</h1>
            <span>{countValue(counts.all)} Total Contracts</span>
          </div>
          <p>
            Review contracts, linked bookings, rental dates, amounts, and
            expiry information.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setNotice('')
            setCreateDialogOpen(true)
          }}
        >
          <span className="material-symbols-outlined" aria-hidden="true">
            add_circle
          </span>
          Create Contract
        </button>
      </header>

      {notice && (
        <p className="admin-contract-message" role="status">
          {notice}
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </p>
      )}

      <section className="admin-contract-metrics" aria-label="Contract totals">
        <article>
          <span>Total contracts</span>
          <strong>{countValue(counts.all)}</strong>
          <small>Saved contracts</small>
        </article>
        <article>
          <span>Active contracts</span>
          <strong>{countValue(counts.active)}</strong>
          <small>Current status</small>
        </article>
        <article>
          <span>Draft agreements</span>
          <strong>{countValue(counts.draft)}</strong>
          <small>Current status</small>
        </article>
        <article>
          <span>Expired / cancelled</span>
          <strong>{countValue(counts.expired + counts.cancelled)}</strong>
          <small>Closed contracts</small>
        </article>
      </section>

      {reminders.length > 0 && (
        <section
          className="admin-contract-renewals"
          aria-label="Upcoming contract expiries"
        >
          <div className="renewal-heading">
            <span className="material-symbols-outlined" aria-hidden="true">
              event_upcoming
            </span>
            <div>
              <strong>Upcoming contract expiries</strong>
              <small>Active contracts flagged by the API</small>
            </div>
          </div>
          <div className="renewal-items">
            {reminders.map((contract) => (
              <button
                type="button"
                key={contract.id}
                onClick={() => setViewingId(contract.id)}
              >
                <span>{contract.contractNumber}</span>
                <strong>{contract.booking.customer.fullName}</strong>
                <small>
                  {expiryLabel(contract.daysUntilExpiry)} ·{' '}
                  {formatContractDate(contract.booking.endDate)}
                </small>
              </button>
            ))}
          </div>
        </section>
      )}

      <section
        className="admin-contract-toolbar"
        aria-label="Search and filter contracts"
      >
        <div
          className="admin-contract-tabs"
          role="tablist"
          aria-label="Filter contracts by status"
        >
          {statuses.map((item) => {
            const count =
              item === ALL_CONTRACTS
                ? counts.all
                : counts[item.toLowerCase()]
            return (
              <button
                type="button"
                key={item}
                role="tab"
                aria-selected={status === item}
                className={status === item ? 'selected' : ''}
                onClick={() => setStatus(item)}
              >
                {item}
                <span>{countValue(count)}</span>
              </button>
            )
          })}
        </div>
        <label className="admin-contract-search">
          <span className="material-symbols-outlined" aria-hidden="true">
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search contract, customer, or equipment..."
            aria-label="Search contracts"
          />
        </label>
      </section>

      <section className="admin-contract-directory">
        <header>
          <div>
            <h2>Rental contracts</h2>
            <p>
              {pageState === 'ready'
                ? `Showing ${filtered.length} of ${contracts.length} contracts`
                : 'Contracts from the database'}
            </p>
          </div>
          <span>Live API data</span>
        </header>

        {pageState === 'loading' && (
          <div className="admin-contract-state" role="status">
            <span className="material-symbols-outlined" aria-hidden="true">
              progress_activity
            </span>
            <p>Loading contracts…</p>
          </div>
        )}

        {pageState === 'error' && (
          <div className="admin-contract-state" role="alert">
            <p>{error}</p>
            <button
              className="admin-contract-retry"
              type="button"
              onClick={retryContracts}
            >
              Retry
            </button>
          </div>
        )}

        {pageState === 'empty' && (
          <div className="admin-contract-empty">
            <span className="material-symbols-outlined" aria-hidden="true">
              description
            </span>
            <h3>No contracts available</h3>
            <p>The API did not return any contract records.</p>
          </div>
        )}

        {pageState === 'ready' && (
          <>
            {filtered.length === 0 ? (
              <div className="admin-contract-empty">
                <span
                  className="material-symbols-outlined"
                  aria-hidden="true"
                >
                  search_off
                </span>
                <h3>No matching contracts</h3>
                <p>Try another search or status filter.</p>
              </div>
            ) : (
              <>
                <div className="admin-contract-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Contract</th>
                        <th>Customer</th>
                        <th>Equipment</th>
                        <th>Rental dates</th>
                        <th>Booking total</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((contract) => (
                        <tr key={contract.id}>
                          <td>
                            <strong>{contract.contractNumber}</strong>
                            <small>Booking #{contract.bookingId}</small>
                          </td>
                          <td>
                            {contract.booking.customer.fullName}
                            <small>{contract.booking.customer.email}</small>
                          </td>
                          <td>
                            {contract.booking.equipment.name}
                            <small>{contract.booking.equipment.category}</small>
                          </td>
                          <td>
                            {formatContractDate(contract.booking.startDate)}
                            <small>
                              to {formatContractDate(contract.booking.endDate)}
                            </small>
                            <small>{expiryLabel(contract.daysUntilExpiry)}</small>
                          </td>
                          <td>
                            <strong>
                              {money(contract.booking.totalAmount)}
                            </strong>
                          </td>
                          <td>
                            <span
                              className={contractStatusClass(contract.status)}
                            >
                              {contract.status}
                            </span>
                          </td>
                          <td>
                            <div className="admin-contract-row-actions">
                              <button
                                type="button"
                                onClick={() => setViewingId(contract.id)}
                              >
                                View
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="admin-contract-mobile-list">
                  {filtered.map((contract) => (
                    <ContractCard
                      key={contract.id}
                      contract={contract}
                      onView={setViewingId}
                    />
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </section>

      {viewingId !== null && (
        <ContractDetails
          key={viewingId}
          contractId={viewingId}
          onClose={() => setViewingId(null)}
          onStatusUpdate={changeContractStatus}
        />
      )}
      {createDialogOpen && (
        <CreateContractDialog
          contracts={contracts}
          onClose={() => setCreateDialogOpen(false)}
          onCreate={createContract}
          submitting={creatingContract}
        />
      )}
      <p className="admin-contract-disclaimer">
        Contract information is read-only and reflects records supplied by the
        contracts API.
      </p>
    </section>
  )
}
