
import { useState } from 'react'
import { authenticatedRequest } from '../../api/auth.js'
import { getRentalListingBookingHref } from './bookingRequestUtils.js'

const path = '/customer-assistant/workspace'

function post(url, body) {
  return authenticatedRequest(url, {
    method: 'POST',
    body: JSON.stringify(body),
  })
}

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 8,
  border: '1px solid #cbd5e1',
  borderRadius: 7,
  font: 'inherit',
}

const formatAmount = value => new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
}).format(Number(value))

export default function CustomerRentalWorkspace({
  disabled,
  onAsk,
}) {
  const [mode, setMode] = useState('watch')
  const [listings, setListings] = useState([])
  const [records, setRecords] = useState([])
  const [listing, setListing] = useState('')
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [title, setTitle] = useState('')
  const [notes, setNotes] = useState('')
  const [options, setOptions] = useState(null)
  const [loaded, setLoaded] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function run(action) {
    if (disabled || busy) return

    setBusy(true)
    setError('')
    setNotice('')

    try {
      await action()
    } catch (problem) {
      setError(problem.message || 'Workspace operation failed.')
    } finally {
      setBusy(false)
    }
  }

  function refresh() {
    return run(async () => {
      const [saved, equipment] = await Promise.all([
        authenticatedRequest(path),
        authenticatedRequest('/rental-listings'),
      ])

      setRecords(saved)
      setListings(equipment.filter(item => item.is_active))
      setLoaded(true)
    })
  }

  function dates() {
    if (!listing || !start || !end || end <= start) {
      throw new Error('Choose equipment and valid rental dates.')
    }

    return {
      listing_id: Number(listing),
      start_date: start,
      end_date: end,
    }
  }

  function save(event) {
    event.preventDefault()

    return run(async () => {
      const body = mode === 'watch'
        ? {
          kind: 'watch',
          title: 'Availability watch',
          ...dates(),
        }
        : {
          kind: 'project',
          title: title.trim(),
          notes: notes.trim(),
        }

      const saved = await post(path, body)

      setRecords(current => [saved, ...current])
      setTitle('')
      setNotes('')
      setNotice('Saved to your MECHVO workspace.')
    })
  }

  function findAlternatives() {
    setOptions(null)

    return run(async () => {
      const result = await post(`${path}/find-dates`, dates())
      setOptions(result)
    })
  }

  function check(record) {
    return run(async () => {
      const result = await post(`${path}/${record.id}/check`, {})

      setRecords(current => current.map(item =>
        item.id === record.id ? result.item : item
      ))

      setNotice(
        result.status_changed
          ? `Availability changed: ${result.item.last_status}.`
          : `Latest status: ${result.item.last_status}.`
      )
    })
  }

  function remove(id) {
    return run(async () => {
      await authenticatedRequest(`${path}/${id}`, {
        method: 'DELETE',
      })

      setRecords(current => current.filter(item => item.id !== id))
      setNotice('Workspace item removed.')
    })
  }

  const locked = disabled || busy

  return (
    <details style={{
      margin: 8,
      padding: 12,
      border: '1px solid #cbd5e1',
      borderRadius: 10,
    }}>
      <summary style={{ fontWeight: 600, cursor: 'pointer' }}>
        My Projects & Availability Watch
      </summary>

      <div style={{
        display: 'grid',
        gap: 10,
        marginTop: 12,
      }}>
        <button
          type="button"
          disabled={locked}
          onClick={refresh}
        >
          {loaded ? 'Refresh workspace' : 'Open my workspace'}
        </button>

        {loaded && (
          <form onSubmit={save} style={{
            display: 'grid',
            gap: 8,
          }}>
            <label>
              Workspace tool

              <select
                style={inputStyle}
                value={mode}
                disabled={locked}
                onChange={event => {
                  setMode(event.target.value)
                  setOptions(null)
                }}
              >
                <option value="watch">Watch equipment availability</option>
                <option value="project">Save a project plan</option>
              </select>
            </label>

            {mode === 'watch' ? (
              <>
                <label>
                  Equipment
                  <select
                    required
                    style={inputStyle}
                    value={listing}
                    disabled={locked}
                    onChange={event => {
                      setListing(event.target.value)
                      setOptions(null)
                    }}
                  >
                    <option value="">Select equipment</option>

                    {listings.map(item => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Start date
                  <input
                    type="date"
                    required
                    disabled={locked}
                    style={inputStyle}
                    value={start}
                    onChange={event => {
                      setStart(event.target.value)
                      setOptions(null)
                    }}
                  />
                </label>

                <label>
                  End date
                  <input
                    type="date"
                    required
                    disabled={locked}
                    style={inputStyle}
                    value={end}
                    onChange={event => {
                      setEnd(event.target.value)
                      setOptions(null)
                    }}
                  />
                </label>

                <button type="submit" disabled={locked}>
                  Save availability watch
                </button>

                <button
                  type="button"
                  disabled={locked}
                  onClick={findAlternatives}
                >
                  Find available dates
                </button>

                <small>
                  Watches are checked when you request a refresh.
                  Automatic background alerts are not enabled.
                </small>
              </>
            ) : (
              <>
                <label>
                  Project name
                  <input
                    required
                    style={inputStyle}
                    value={title}
                    maxLength={150}
                    disabled={locked}
                    onChange={event => setTitle(event.target.value)}
                  />
                </label>

                <label>
                  Tasks, budget, estimates or planning notes
                  <textarea
                    rows={4}
                    style={inputStyle}
                    value={notes}
                    maxLength={2000}
                    disabled={locked}
                    onChange={event => setNotes(event.target.value)}
                  />
                </label>

                <button type="submit" disabled={locked}>
                  Save project
                </button>
              </>
            )}
          </form>
        )}

        {busy && <p role="status">Processing workspace...</p>}
        {error && <p role="alert">{error}</p>}
        {notice && <p role="status">{notice}</p>}

        {options && (
          <section>
            <strong>Available rental windows: {options.name}</strong>

            {!options.options.length && (
              <p>No bookable windows found in the searched date range.</p>
            )}

            {options.options.map(item => (
              <div key={item.start_date} style={{
                padding: 10,
                border: '1px solid #cbd5e1',
                borderRadius: 8,
                marginTop: 8,
              }}>
                <strong>{item.start_date} to {item.end_date}</strong>

                <p>
                  Available units: {item.available_stock}
                </p>

                <p>
                  Rental estimate: {
                    formatAmount(item.estimated_rent)
                  }
                </p>

                <a href={getRentalListingBookingHref(
                  options.listing_id,
                  {
                    startDate: item.start_date,
                    endDate: item.end_date,
                  }
                )}>
                  Continue to booking request
                </a>
              </div>
            ))}

            <small>
              Stock and prices may change.
              Delivery charges excluded. No reservation has been made.
            </small>
          </section>
        )}

        {loaded && (
          <section>
            <strong>Saved workspace ({records.length})</strong>

            {!records.length && <p>No saved projects or watches.</p>}

            {records.map(record => (
              <article key={record.id} style={{
                padding: 10,
                marginTop: 8,
                border: '1px solid #cbd5e1',
                borderRadius: 8,
              }}>
                <strong>{record.title}</strong>

                {record.kind === 'watch' ? (
                  <>
                    <p>
                      {record.start_date} to {record.end_date}
                    </p>

                    <p>
                      Status: {record.last_status || 'Not checked'}
                    </p>

                    {record.last_checked_at && (
                      <small>
                        Checked: {
                          new Date(record.last_checked_at)
                            .toLocaleString('en-IN')
                        }
                      </small>
                    )}

                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => check(record)}
                    >
                      Check latest availability
                    </button>

                    {record.last_status === 'available' && (
                      <p>
                        <a href={getRentalListingBookingHref(
                          record.listing_id,
                          {
                            startDate: record.start_date,
                            endDate: record.end_date,
                          }
                        )}>
                          Open booking request
                        </a>
                      </p>
                    )}
                  </>
                ) : (
                  <>
                    <p style={{ whiteSpace: 'pre-wrap' }}>
                      {record.notes}
                    </p>

                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => onAsk(
                        `Help me plan my saved project "${record.title}". ` +
                        `Project notes: ${record.notes.slice(0, 1500)}`
                      )}
                    >
                      Discuss project with MECHVO AI
                    </button>
                  </>
                )}

                <button
                  type="button"
                  disabled={locked}
                  onClick={() => remove(record.id)}
                  style={{ marginTop: 8 }}
                >
                  Remove
                </button>
              </article>
            ))}
          </section>
        )}
      </div>
    </details>
  )
}
