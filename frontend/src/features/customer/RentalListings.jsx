import { useEffect, useMemo, useState } from 'react'
import { CANONICAL_EQUIPMENT_CATEGORIES, EQUIPMENT_SIZES } from '../../api/equipmentCatalog.js'
import { listRentalListings, submitRentalRequest } from '../../api/rentalListings.js'
import { getRentalListingImage } from '../../api/rentalListingImages.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { formatRentalDailyRate } from './rentalListingPrice.js'
import { groupRentalListings } from './rentalListingGroups.js'
import { getRentalListingBookingHref, getRentalListingCardAction, getRentalListingDetailsHref } from './bookingRequestUtils.js'
import './RentalListings.css'

const today = new Date().toISOString().slice(0, 10)
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
const dayAfterTomorrow = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10)

function statusText(listing) {
  if (listing.availability_state === 'available' && listing.can_book) return 'Available today'
  if (['price_pending', 'request_only'].includes(listing.availability_state)) return 'Enquiry only'
  return 'Unavailable'
}

export default function RentalListings() {
  const [listings, setListings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [category, setCategory] = useState('All Categories')
  const [size, setSize] = useState('All Sizes')
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('search') || '')
  const [selected, setSelected] = useState(null)
  const [startDate, setStartDate] = useState(tomorrow)
  const [endDate, setEndDate] = useState(dayAfterTomorrow)
  const [deliveryAddress, setDeliveryAddress] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState('')

  async function loadListings() {
    setLoading(true)
    setError('')
    try {
      const response = await listRentalListings()
      if (!Array.isArray(response)) throw new Error('Rental listings returned an invalid response.')
      setListings(response)
    } catch (requestError) {
      setError(requestError.message || 'Rental listings could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { Promise.resolve().then(loadListings) }, [])

  const groups = useMemo(() => groupRentalListings(listings, { category, search, size }), [category, listings, search, size])

  const visibleCount = groups.reduce((count, group) => count + group.count, 0)

  async function requestListing(event) {
    event.preventDefault()
    if (!selected) return
    setSubmitting(true)
    setFeedback('')
    try {
      const result = await submitRentalRequest(selected.id, {
        start_date: startDate,
        end_date: endDate,
        delivery_address: deliveryAddress.trim() || null,
      })
      setFeedback(result.message)
      setSelected(null)
      setDeliveryAddress('')
    } catch (requestError) {
      setFeedback(requestError.message || 'Your rental request could not be submitted.')
    } finally {
      setSubmitting(false)
    }
  }

  return <section className="rental-listings-page">
    <header className="rental-listings-heading">
      <div><span className="rental-kicker">MECHVO RENTAL TYPES</span><h1>Equipment for rent</h1><p>Browse approved equipment types. Availability is based on registered physical units; unstocked types accept requests only.</p></div>
    </header>
    {feedback && <p className="rental-feedback" role="status">{feedback}</p>}
    {error && <p className="rental-error" role="alert">{error} <button type="button" onClick={loadListings}>Retry</button></p>}
    <div className="rental-listing-filters">
      <input type="search" aria-label="Search rental types" placeholder="Search equipment types" value={search} onChange={(event) => setSearch(event.target.value)} />
      <select aria-label="Filter by category" value={category} onChange={(event) => setCategory(event.target.value)}><option>All Categories</option>{CANONICAL_EQUIPMENT_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
      <select aria-label="Filter by size" value={size} onChange={(event) => setSize(event.target.value)}><option>All Sizes</option>{EQUIPMENT_SIZES.map((item) => <option key={item}>{item}</option>)}</select>
    </div>
    {loading && <p role="status">Loading rental listings…</p>}
    {!loading && !error && <div className="rental-size-groups">{groups.map((group) => <section className="rental-size-group" key={group.size} aria-labelledby={`rental-size-${group.size.toLowerCase().replaceAll(' ', '-')}`}>
      <header className="rental-size-group-heading"><h2 id={`rental-size-${group.size.toLowerCase().replaceAll(' ', '-')}`}>{group.size} Equipment</h2></header>
      <div className="rental-listing-grid">{group.listings.map((item) => <article className="rental-listing-card" key={item.id}>
      <a className="rental-listing-image" href={getRentalListingDetailsHref(item.id)} aria-label={`View ${item.name} details`}><EquipmentImage src={getRentalListingImage(item)} alt={item.name} loading="lazy" decoding="async" /><span>{statusText(item)}</span></a>
      <div className="rental-listing-copy"><p>{item.category} · {item.equipment_size || 'Size not set'}</p><h2><a className="rental-listing-title-link" href={getRentalListingDetailsHref(item.id)}>{item.name}</a></h2><p className="rental-description">{item.description || 'Description not provided.'}</p>
        <div className="rental-listing-meta"><strong>{formatRentalDailyRate(item.daily_rate)}</strong></div>
        {(() => {
          const action = getRentalListingCardAction(item)
          if (!action) return null
          if (action.type === 'enquiry') {
            return <button type="button" onClick={() => setSelected(item)}>{action.label}</button>
          }
          if (action.type === 'request') {
            return <a className="rental-request-link" href={getRentalListingBookingHref(item.id)}>{action.label}</a>
          }
          if (action.type === 'unavailable') {
            return <button type="button" disabled>{action.label}</button>
          }
          return null
        })()}
      </div>
    </article>)}</div></section>)}</div>}
    {!loading && !error && visibleCount === 0 && <p className="rental-empty">No equipment found. Try changing your search or filters.</p>}
    {selected && <div className="rental-request-backdrop"><form className="rental-request-dialog" onSubmit={requestListing}><button className="rental-dialog-close" type="button" onClick={() => setSelected(null)} aria-label="Close">×</button><span className="rental-kicker">RENTAL REQUEST</span><h2>{selected.name}</h2><p>{selected.can_book ? 'A booking request will be created only after stock is rechecked.' : 'This type has no verified available stock or price. Your submission remains an inquiry and will not create a booking.'}</p><label>Start date<input required type="date" min={today} value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label><label>End date<input required type="date" min={startDate || today} value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label><label>Delivery address (optional)<textarea value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} /></label><button type="submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit request'}</button></form></div>}
  </section>
}
