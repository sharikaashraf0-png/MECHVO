import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { listEquipment } from '../../api/equipment.js'
import { listAdminRentalListings, listRentalRequests, linkRentalListingUnit, unlinkRentalListingUnit, updateRentalListing } from '../../api/rentalListings.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { formatAdminDailyRate } from './adminRentalListingPrice.js'
import { getLinkablePhysicalUnits, getPhysicalUnitLinkGuidance } from './adminRentalListingInventory.js'
import { filterAdminRentalListings, getAdminRentalListingUpdatePayload, getRentalListingAvailabilityOptions, getRentalListingCategories } from './adminRentalListingsUtils.js'
import './AdminRentalListings.css'

function titleCase(value) {
  return String(value || '').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export default function AdminRentalListings() {
  const [listings, setListings] = useState([])
  const [units, setUnits] = useState([])
  const [requests, setRequests] = useState([])
  const [drafts, setDrafts] = useState({})
  const [loading, setLoading] = useState(true)
  const [feedback, setFeedback] = useState(null)
  const [expandedId, setExpandedId] = useState(null)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All Categories')
  const [size, setSize] = useState('All Sizes')
  const [availability, setAvailability] = useState('All Availability')
  const pendingScrollPosition = useRef(null)

  useLayoutEffect(() => {
    if (!pendingScrollPosition.current) return
    const { x, y } = pendingScrollPosition.current
    pendingScrollPosition.current = null
    window.scrollTo(x, y)
  }, [feedback, listings])

  const refresh = useCallback(async ({ showLoading = true, clearFeedback = true } = {}) => {
    if (showLoading) setLoading(true)
    if (clearFeedback) setFeedback(null)
    try {
      const [listingRows, equipmentRows, requestRows] = await Promise.all([
        listAdminRentalListings(), listEquipment(), listRentalRequests(),
      ])
      setListings(listingRows)
      setUnits(equipmentRows)
      setRequests(requestRows)
      setDrafts(Object.fromEntries(listingRows.map((item) => [item.id, {
        daily_rate: item.daily_rate ?? '',
        image_url: item.image_url || '',
        is_active: item.is_active,
      }])))
      return ''
    } catch (requestError) {
      const errorMessage = requestError.message || 'Rental listing management could not be loaded.'
      setFeedback({ type: 'error', message: errorMessage })
      return errorMessage
    } finally {
      if (showLoading) setLoading(false)
    }
  }, [])

  useEffect(() => { Promise.resolve().then(refresh) }, [refresh])

  async function finishAction(successMessage, request) {
    setFeedback(null)
    try {
      await request()
    } catch (requestError) {
      setFeedback({ type: 'error', message: requestError.message || 'The requested change could not be saved.' })
      return
    }

    const refreshError = await refresh({ showLoading: false, clearFeedback: false })
    setFeedback(refreshError
      ? { type: 'error', message: `${successMessage} The change succeeded, but the page could not refresh: ${refreshError}` }
      : { type: 'success', message: successMessage })
  }

  async function save(item, event) {
    event?.preventDefault()
    const draft = drafts[item.id] || {}
    try {
      const payload = getAdminRentalListingUpdatePayload(draft)
      setFeedback(null)
      const savedListing = await updateRentalListing(item.id, payload)
      if (!savedListing || Number(savedListing.id) !== Number(item.id)) {
        throw new Error('The server response did not confirm the saved listing. Refresh the page and check the listing before retrying.')
      }
      pendingScrollPosition.current = { x: window.scrollX, y: window.scrollY }
      setExpandedId(null)
      setListings((current) => current.map((listing) => (
        listing.id === item.id ? savedListing : listing
      )))
      setDrafts((current) => ({
        ...current,
        [item.id]: {
          daily_rate: savedListing.daily_rate ?? '',
          image_url: payload.image_url || '',
          is_active: savedListing.is_active,
        },
      }))
      setFeedback({ type: 'success', message: `${item.name} saved.` })
    } catch (validationError) {
      setFeedback({
        type: 'error',
        message: validationError.message || 'The rental listing could not be saved. Please try again.',
      })
    }
  }

  async function link(item, equipmentId) {
    if (!equipmentId) return
    await finishAction(`Linked the physical unit to ${item.name}.`, () => linkRentalListingUnit(item.id, equipmentId))
  }

  async function unlink(item, equipmentId) {
    const confirmed = window.confirm(`Unlink EQ-${equipmentId} from ${item.name}? The physical equipment record will remain unchanged.`)
    if (!confirmed) return
    await finishAction(`EQ-${equipmentId} was unlinked from ${item.name}; its equipment record remains unchanged.`, () => unlinkRentalListingUnit(item.id, equipmentId))
  }

  const filteredListings = useMemo(() => filterAdminRentalListings(listings, {
    search, category, size, availability,
  }), [availability, category, listings, search, size])
  const categories = useMemo(() => getRentalListingCategories(listings), [listings])
  const availabilityOptions = useMemo(() => getRentalListingAvailabilityOptions(listings), [listings])
  const physicalCount = listings.reduce((sum, item) => sum + (Number(item.physical_stock) || 0), 0)
  const availableCount = listings.reduce((sum, item) => sum + (Number(item.available_stock) || 0), 0)

  function updateDraft(item, change) {
    setDrafts((previous) => ({
      ...previous,
      [item.id]: { ...(previous[item.id] || {}), ...change },
    }))
  }

  return <section className="admin-rental-listings">
    <header className="rental-listings-heading">
      <div><span className="rental-listings-eyebrow">MECHVO RENTAL CATALOGUE</span><h1>Rental Listings</h1><p>Manage listing prices, approved photos and links to physical fleet units.</p></div>
      <button type="button" className="rental-refresh-button" onClick={() => refresh()}>Refresh</button>
    </header>

    <div className="admin-rental-summary" aria-label="Rental listing summary">
      <article><span>Rental Listings</span><strong>{listings.length}</strong></article>
      <article><span>Linked Physical Units</span><strong>{physicalCount}</strong></article>
      <article><span>Available Now</span><strong>{availableCount}</strong></article>
    </div>

    {feedback && <p className={`admin-rental-feedback is-${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>{feedback.message}</p>}
    {loading && <p role="status">Loading rental listings…</p>}

    <section className="admin-rental-toolbar" aria-label="Search and filter rental listings">
      <label className="rental-search"><span className="material-symbols-outlined" aria-hidden="true">search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search listings…" aria-label="Search rental listings" /></label>
      <label><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option>All Categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label><span className="sr-only">Filter by size</span><select value={size} onChange={(event) => setSize(event.target.value)}><option>All Sizes</option>{['Small', 'Medium', 'Large'].map((item) => <option key={item}>{item}</option>)}</select></label>
      <label><span className="sr-only">Filter by availability</span><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option>All Availability</option>{availabilityOptions.map((item) => <option key={item} value={item}>{titleCase(item)}</option>)}</select></label>
      <button type="button" className="rental-reset-button" onClick={() => { setSearch(''); setCategory('All Categories'); setSize('All Sizes'); setAvailability('All Availability') }}>Reset</button>
    </section>

    <div className="admin-rental-results-heading"><h2>Listings</h2><span>{filteredListings.length} of {listings.length}</span></div>
    {!loading && (filteredListings.length ? <div className="admin-rental-listing-stack">{filteredListings.map((item) => {
      const draft = drafts[item.id] || {}
      const expanded = expandedId === item.id
      const candidates = getLinkablePhysicalUnits(item, units, listings)
      const linkGuidance = getPhysicalUnitLinkGuidance(item, candidates)
      return <article className={`admin-rental-listing-card${expanded ? ' is-expanded' : ''}`} key={item.id}>
        <button type="button" className="admin-rental-listing-summary" aria-expanded={expanded} onClick={() => setExpandedId(expanded ? null : item.id)}>
          <EquipmentImage className="admin-rental-listing-photo" src={item.image_url} alt={`${item.name} listing`} />
          <span className="admin-rental-listing-name"><strong>{item.name}</strong><small>{item.category} · {item.equipment_size || 'Size not set'}</small></span>
          <span className="admin-rental-listing-price"><small>Daily rate</small><strong>{formatAdminDailyRate(item.daily_rate)}</strong></span>
          <span className="admin-rental-listing-stock"><small>Linked units</small><strong>{item.physical_stock}</strong></span>
          <span className={`admin-rental-state state-${item.availability_state}`}><i aria-hidden="true" />{titleCase(item.availability_state)}</span>
          <span className="material-symbols-outlined rental-expand-icon" aria-hidden="true">{expanded ? 'expand_less' : 'expand_more'}</span>
        </button>
        {expanded && <div className="admin-rental-listing-editor">
          <div className="admin-rental-edit-fields">
            <label>Daily rental price<input type="number" min="0.01" step="0.01" placeholder="Enter daily price" value={draft.daily_rate ?? ''} onChange={(event) => updateDraft(item, { daily_rate: event.target.value })} /></label>
            <label>Approved photo URL<input type="url" placeholder="Leave blank to use a linked photo or placeholder" value={draft.image_url ?? ''} onChange={(event) => updateDraft(item, { image_url: event.target.value })} /></label>
            <label className="admin-rental-toggle"><input type="checkbox" checked={Boolean(draft.is_active)} onChange={(event) => updateDraft(item, { is_active: event.target.checked })} /> Booking enabled</label>
          </div>
          <section className="admin-rental-linked-units" aria-label={`Linked physical units for ${item.name}`}>
            <div className="admin-rental-section-heading"><div><h3>Linked physical units</h3><p>Physical equipment records remain unchanged when unlinked.</p></div><strong>{item.physical_stock} total · {item.available_stock} available now</strong></div>
            {item.physical_units?.length ? <div className="admin-rental-unit-list">{item.physical_units.map((unit) => <div className="admin-rental-unit" key={unit.id}><span><strong>EQ-{unit.id} · {unit.name}</strong><small>{unit.location || 'Location not provided'}</small></span><span className={`rental-unit-status status-${unit.availability_status}`}>{titleCase(unit.availability_status)}</span><button type="button" className="rental-unlink-button" onClick={() => unlink(item, unit.id)}>Unlink</button></div>)}</div> : <p className="admin-rental-muted">No physical units are linked to this listing.</p>}
            {linkGuidance && <p className="admin-rental-link-guidance">{linkGuidance}</p>}
            {candidates.length > 0 && <label className="admin-rental-link-select">Link a matching physical unit<select aria-label={`Link real physical equipment to ${item.name}`} value="" onChange={(event) => link(item, event.target.value)}><option value="">Select an existing unit…</option>{candidates.map((unit) => <option key={unit.id} value={unit.id}>EQ-{unit.id} · {unit.name} · {titleCase(unit.availability_status)}</option>)}</select></label>}
          </section>
          <div className="admin-rental-editor-actions"><button type="button" className="rental-save-button" onClick={(event) => save(item, event)}>Save listing</button></div>
        </div>}
      </article>
    })}</div> : <div className="admin-rental-empty"><h3>{listings.length ? 'No listings match these filters' : 'No rental listings available'}</h3><p>{listings.length ? 'Try changing the search or filters.' : 'Rental listing records will appear here when available.'}</p></div>)}

    <section className="admin-rental-requests">
      <div className="admin-rental-requests-heading"><div><h2>Customer Rental Requests</h2><p>Open the complete review in Booking Management; request decisions are made there.</p></div><span>{requests.length}</span></div>
      {!requests.length && !loading ? <p className="admin-rental-muted">No customer requests.</p> : requests.map((request) => <article key={request.id}><div><strong>{request.equipment_name}</strong><span>{request.customer_name} · {request.start_date} to {request.end_date}</span><small>Request RR-{request.id} · {formatAdminDailyRate(request.daily_rate_at_request)} · {request.notes || 'No additional requirements'}</small></div><span>{titleCase(request.status)}</span><a href={`/admin/bookings?requestId=${encodeURIComponent(request.id)}`}>Open review</a></article>)}
    </section>
  </section>
}
