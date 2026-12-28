import { useEffect, useMemo, useState } from 'react'
import {
  createEquipment,
  createEquipmentBatch,
  deleteEquipment,
  getEquipment,
  listEquipment,
  toEquipmentPayload,
  toEquipmentUnitUpdatePayload,
  toEquipmentView,
  updateEquipment,
} from '../../api/equipment.js'
import { linkRentalListingUnit, listAdminRentalListings } from '../../api/rentalListings.js'
import {
  EQUIPMENT_SIZES,
} from '../../api/equipmentCatalog.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import AdminEquipmentDocuments from './AdminEquipmentDocuments.jsx'
import { filterAdminEquipment, getAdminEquipmentCategories, getAdminEquipmentCounts, loadAdminEquipment } from './adminEquipmentUtils.js'
import './AdminEquipment.css'

const emptyForm = {
  ownerId: '', brand: '', model: '', description: '', location: '', availability: 'Available', quantity: '1',
}

function equipmentFormValue(item) {
  return {
    ownerId: String(item.ownerId || ''),
    brand: item.brand || '', model: item.model || '', description: item.description || '',
    location: item.location || '',
    availability: item.availability || 'Available', quantity: '1',
  }
}

function EquipmentForm({ initialValue, rentalListings, onCancel, onSave }) {
  const [form, setForm] = useState(() => initialValue ? equipmentFormValue(initialValue) : emptyForm)
  const linkedListing = rentalListings.find((listing) => listing.physical_units?.some((unit) => Number(unit.id) === Number(initialValue?.id)))
  const [selectedRentalListingId, setSelectedRentalListingId] = useState(() => String(linkedListing?.id || ''))
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')
  const selectedListing = rentalListings.find((listing) => String(listing.id) === selectedRentalListingId)
  const matchingListings = initialValue
    ? rentalListings.filter((listing) => (
      listing.name === initialValue.name
      && listing.category === initialValue.category
      && (listing.equipment_size || '') === (initialValue.equipmentSize || '')
      && !rentalListings.some((row) => row.id !== listing.id
        && row.physical_units?.some((unit) => Number(unit.id) === Number(initialValue.id)))
    ))
    : rentalListings

  function update(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
  }

  async function submit(event) {
    event.preventDefault()
    if (!selectedListing) {
      setFormError('Select a rental listing before saving this physical unit.')
      return
    }
    if (!initialValue && Number(selectedListing.daily_rate) <= 0) {
      setFormError('Set a customer-facing daily price in Rental Listings before adding physical units.')
      return
    }
    const parsedQuantity = Number(form.quantity)
    if (!initialValue && (!Number.isInteger(parsedQuantity) || parsedQuantity < 1)) {
      setFormError('Quantity must be a positive whole number.')
      return
    }
    setSaving(true)
    setFormError('')
    const unitForm = {
      ...form,
      rentalListingId: selectedListing.id,
      name: selectedListing.name,
      category: selectedListing.category,
      equipmentSize: selectedListing.equipment_size || '',
      dailyPrice: String(selectedListing.daily_rate || ''),
      imageUrl: selectedListing.image_url || '',
    }
    try { await onSave(unitForm, initialValue ? 1 : parsedQuantity) } catch (error) {
      setFormError(error.message || 'Equipment could not be saved.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="admin-equipment-form" onSubmit={submit}>
      <div className="admin-equipment-form-heading">
        <div>
          <span className="admin-kicker">Fleet record · Individual physical unit</span>
          <h2>{initialValue ? 'Edit Equipment' : 'Add Equipment'}</h2>
          <p>Each record represents one physical unit linked to a customer rental listing.</p>
        </div>
        <button type="button" className="admin-equipment-close" onClick={onCancel} aria-label="Close equipment form">×</button>
      </div>

      <section className="admin-form-section" aria-labelledby="admin-basic-details-title">
        <header className="admin-form-section-heading">
          <span>01</span>
          <div><h3 id="admin-basic-details-title">Basic Details</h3><p>Identify the equipment record and account.</p></div>
        </header>
        <div className="admin-form-section-grid">
          <label className="admin-form-field">
            Linked rental listing *
            <select value={selectedRentalListingId} onChange={(event) => setSelectedRentalListingId(event.target.value)} required disabled={Boolean(linkedListing)}>
              <option value="">Select a rental listing</option>
              {matchingListings.map((listing) => <option key={listing.id} value={listing.id}>{listing.name} · {listing.category} · {listing.equipment_size || 'Size not set'}</option>)}
            </select>
            <small>{linkedListing ? 'This unit is already linked; its listing association is preserved.' : 'The listing supplies the customer-facing name, category, size, price and approved photo.'}</small>
          </label>
          {!initialValue ? (
            <label className="admin-form-field">
              Equipment account ID *
              <input name="ownerId" type="number" min="1" value={form.ownerId} onChange={update} required />
              <small>Use an active customer or admin account ID.</small>
            </label>
          ) : (
            <label className="admin-form-field">
              Equipment ID
              <input value={'EQ-' + initialValue.id} readOnly />
              <small>Represents one physical unit.</small>
            </label>
          )}
          {!initialValue && (
            <label className="admin-form-field">
              Quantity to add *
              <input name="quantity" type="number" min="1" step="1" value={form.quantity} onChange={update} required />
              <small>Creates this many separate physical equipment records.</small>
            </label>
          )}
        </div>
      </section>

      <section className="admin-form-section" aria-labelledby="admin-equipment-details-title">
        <header className="admin-form-section-heading">
          <span>02</span>
          <div><h3 id="admin-equipment-details-title">Equipment Details</h3><p>Listing information is read-only; add details for this physical unit.</p></div>
        </header>
        <div className="admin-form-section-grid">
          {selectedListing && <div className="admin-form-listing-readonly" aria-label="Read-only rental listing information"><EquipmentImage src={selectedListing.image_url} alt={`${selectedListing.name} approved customer photo`} /><strong>{selectedListing.name}</strong><span>{selectedListing.category} · {selectedListing.equipment_size || 'Size not set'}</span><span>Daily rate: {selectedListing.daily_rate ? `$${Number(selectedListing.daily_rate).toFixed(2)}` : 'Not set'}</span><span>Booking {selectedListing.is_active ? 'enabled' : 'disabled'}</span></div>}
          <label className="admin-form-field">
            Brand
            <input name="brand" value={form.brand} onChange={update} maxLength={100} />
          </label>
          <label className="admin-form-field">
            Model
            <input name="model" value={form.model} onChange={update} maxLength={100} />
          </label>
          <label className="admin-form-field admin-form-field-wide">
            Unit-specific notes
            <textarea name="description" rows="4" value={form.description} onChange={update} />
          </label>
        </div>
      </section>

      <section className="admin-form-section" aria-labelledby="admin-rental-details-title">
        <header className="admin-form-section-heading">
          <span>03</span>
          <div><h3 id="admin-rental-details-title">Physical Unit Details</h3><p>Set this unit’s availability and location.</p></div>
        </header>
        <div className="admin-form-section-grid">
          <label className="admin-form-field">
            Availability
            <select name="availability" value={form.availability} onChange={update}>
              <option>Available</option>
              <option>Rented</option>
              <option>Under Maintenance</option>
              <option>Unavailable</option>
            </select>
          </label>
          <label className="admin-form-field">
            Location
            <input name="location" value={form.location} onChange={update} maxLength={255} placeholder="e.g. North Yard" />
          </label>
        </div>
      </section>

      {initialValue && <AdminEquipmentDocuments equipmentId={initialValue.id} />}

      {formError && <p className="admin-form-error" role="alert">{formError}</p>}
      <p className="admin-form-warning" role="note">Physical condition is not stored by the current Equipment API. Listing price and photo are managed under Admin Rental Listings.</p>
      <div className="admin-equipment-form-actions">
        <button type="button" onClick={onCancel}>Cancel</button>
        <button type="submit" disabled={saving}>{saving ? 'Saving…' : initialValue ? 'Save Equipment Changes' : 'Add Equipment'}</button>
      </div>
    </form>
  )
}

function EquipmentCard({ item, onEdit, onDelete, onView }) {
  const statusClass = item.availability === 'Available' ? 'available' : item.availability === 'Rented' ? 'rented' : 'maintenance'
  const money = (value) => Number.isFinite(Number(value)) && value !== null && value !== '' ? `$${Number(value).toLocaleString()}` : 'Not provided'
  return <article className="admin-equipment-card">
    <div className="admin-equipment-photo">
      <EquipmentImage src={item.imageUrl || item.image} alt={item.name} loading="eager" decoding="async" />
      <span className={`admin-equipment-state state-${statusClass}`}>{item.availability}</span>
      <strong>EQ-{item.id}</strong>
    </div>
    <div className="admin-equipment-card-content">
      <div className="admin-equipment-card-heading"><div><h2>{item.name}</h2><p>{item.category}</p></div>{item.equipmentSize && <span className="admin-equipment-size">{item.equipmentSize}</span>}</div>
      <div className="admin-equipment-card-facts">
        <span><small>Daily rental</small><strong>{money(item.price)}</strong></span>
        <span><small>Location</small><strong className="admin-equipment-location">{item.location || 'Not provided'}</strong></span>
      </div>
      <div className="admin-equipment-card-actions">
        <button type="button" onClick={() => onView(item)}><span className="material-symbols-outlined" aria-hidden="true">visibility</span>Details</button>
        <button type="button" onClick={() => onEdit(item)}><span className="material-symbols-outlined" aria-hidden="true">edit</span>Edit</button>
        <button type="button" className="admin-equipment-delete-action" onClick={() => onDelete(item)}><span className="material-symbols-outlined" aria-hidden="true">delete</span>Delete</button>
      </div>
    </div>
  </article>
}

function EquipmentDetails({ item, onClose, loading, error, onRetry }) {
  if (!item && !loading && !error) return null
  return <div className="admin-equipment-details-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}><section className="admin-equipment-details" role="dialog" aria-modal="true" aria-labelledby="admin-equipment-detail-title"><header><div><span className="admin-kicker">DATABASE EQUIPMENT RECORD · 1 PHYSICAL UNIT</span><h2 id="admin-equipment-detail-title">{item ? `EQ-${item.id}` : 'Equipment details'}</h2></div><button type="button" onClick={onClose} aria-label="Close details">×</button></header>{loading && <p role="status">Loading equipment details…</p>}{error && <div className="admin-equipment-message is-error" role="alert"><span>{error}</span><button type="button" onClick={onRetry}>Retry</button></div>}{item && <><EquipmentImage src={item.image} alt={item.name} /><dl><div><dt>Name</dt><dd>{item.name}</dd></div><div><dt>Category</dt><dd>{item.category}</dd></div><div><dt>Equipment size</dt><dd>{item.equipmentSize || 'Not specified'}</dd></div><div><dt>Brand / model</dt><dd>{[item.brand, item.model].filter(Boolean).join(' ') || 'Not provided'}</dd></div><div><dt>Owner account ID</dt><dd>{item.ownerId}</dd></div><div><dt>Daily rate</dt><dd>${Number(item.price).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</dd></div><div><dt>Availability</dt><dd>{item.availability}</dd></div><div><dt>Location</dt><dd>{item.location || 'Not provided'}</dd></div><div><dt>Image URL</dt><dd>{item.imageUrl || 'Placeholder (/equipment-placeholder.svg)'}</dd></div><div className="admin-equipment-details-wide"><dt>Description</dt><dd>{item.description || 'Not provided'}</dd></div><div><dt>Created</dt><dd>{item.createdAt ? new Date(item.createdAt).toLocaleString() : 'Not provided'}</dd></div></dl></>}</section></div>
}

export default function AdminEquipment() {
  const [equipment, setEquipment] = useState([])
  const [loading, setLoading] = useState(true)
  const [equipmentApiError, setEquipmentApiError] = useState('')
  const [rentalListings, setRentalListings] = useState(null)
  const [rentalListingsError, setRentalListingsError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All Categories')
  const [sizeFilter, setSizeFilter] = useState('All Sizes')
  const [availability, setAvailability] = useState('All Statuses')
  const [editing, setEditing] = useState(null)
  const [formOpen, setFormOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [messageType, setMessageType] = useState('success')
  const [details, setDetails] = useState(null)
  const [detailsId, setDetailsId] = useState(null)
  const [detailsLoading, setDetailsLoading] = useState(false)
  const [detailsError, setDetailsError] = useState('')

  async function loadEquipment() {
    setLoading(true)
    setEquipmentApiError('')
    try {
      setEquipment(await loadAdminEquipment(listEquipment))
      return true
    } catch (error) {
      setEquipmentApiError(error.message || 'Equipment could not be loaded.')
      return false
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let current = true
    loadAdminEquipment(listEquipment).then((records) => { if (current) setEquipment(records) })
      .catch((error) => { if (current) setEquipmentApiError(error.message || 'Equipment could not be loaded.') })
      .finally(() => { if (current) setLoading(false) })
    listAdminRentalListings().then((records) => {
      if (current) setRentalListings(Array.isArray(records) ? records : [])
    }).catch((error) => {
      if (current) setRentalListingsError(error.message || 'Rental listing totals could not be loaded.')
    })
    return () => { current = false }
  }, [loadAttempt])

  const filteredEquipment = useMemo(
    () => filterAdminEquipment(equipment, { search, category, size: sizeFilter, availability }),
    [availability, category, equipment, search, sizeFilter],
  )
  const categories = useMemo(() => getAdminEquipmentCategories(equipment), [equipment])
  const counts = useMemo(() => getAdminEquipmentCounts(equipment), [equipment])
  const allListings = rentalListings || []
  const listingSizeCounts = Object.fromEntries(EQUIPMENT_SIZES.map((item) => [
    item,
    allListings.filter((listing) => listing.equipment_size === item).length,
  ]))

  async function showDetails(item) {
    setDetails(item)
    setDetailsId(item.id)
    setDetailsError('')
    setDetailsLoading(true)
    try {
      const record = await getEquipment(item.id)
      setDetails(toEquipmentView(record, { useCatalogImageFallback: false }))
    } catch (error) {
      setDetailsError(error.message || 'Equipment details could not be loaded.')
    } finally {
      setDetailsLoading(false)
    }
  }

  function retryDetails() {
    const item = equipment.find((record) => record.id === detailsId)
    if (item) showDetails(item)
  }

  function retryEquipment() {
    setLoading(true)
    setEquipmentApiError('')
    setLoadAttempt((attempt) => attempt + 1)
  }

  async function saveItem(form, quantity = 1) {
    setMessage('')
    let savedUnits = []
    try {
      if (editing) {
        await updateEquipment(editing.id, toEquipmentUnitUpdatePayload(form))
        savedUnits = [editing]
      } else {
        const payload = toEquipmentPayload(form, form.ownerId)
        savedUnits = quantity > 1
          ? await createEquipmentBatch(payload, quantity)
          : [await createEquipment(payload)]
      }
      for (const unit of savedUnits) {
        const alreadyLinked = rentalListings.some((listing) => listing.physical_units?.some((item) => Number(item.id) === Number(unit.id)))
        if (!alreadyLinked) await linkRentalListingUnit(form.rentalListingId, unit.id)
      }
      const refreshed = await loadEquipment()
      const refreshedListings = await listAdminRentalListings()
      setRentalListings(Array.isArray(refreshedListings) ? refreshedListings : [])
      setMessage(refreshed
        ? (editing ? 'Equipment changes saved to the backend.' : `${quantity} physical ${quantity === 1 ? 'unit' : 'units'} added and linked to the selected rental listing.`)
        : 'Equipment was saved, but the inventory could not be refreshed.')
      setMessageType(refreshed ? 'success' : 'error')
      setEditing(null)
      setFormOpen(false)
    } catch (error) {
      if (savedUnits.length) {
        await loadEquipment()
        setMessage(`The equipment record was saved, but its rental listing link could not be confirmed: ${error.message || 'Please check Admin Rental Listings before retrying.'} The existing unit was kept.`)
        setMessageType('error')
        setEditing(null)
        setFormOpen(false)
        return
      }
      setMessage(error.message || 'Equipment could not be saved.')
      setMessageType('error')
      throw error
    }
  }

  async function removeItem(item) {
    const confirmed = window.confirm(`Delete ${item.name} (equipment ID ${item.id}) from the backend? This cannot be undone here.`)
    if (!confirmed) return
    setMessage('')
    try {
      await deleteEquipment(item.id)
      const refreshed = await loadEquipment()
      setMessage(refreshed
        ? 'Equipment was deleted from the backend.'
        : 'Equipment was deleted, but the inventory could not be refreshed.')
      setMessageType(refreshed ? 'success' : 'error')
    } catch (error) {
      setMessage(error.message || 'Equipment could not be deleted.')
      setMessageType('error')
    }
  }

  function beginAdd() {
    setEditing(null)
    setFormOpen(true)
  }

  function beginEdit(item) {
    setEditing(item)
    setFormOpen(true)
  }

  return <section className="admin-equipment-page" aria-labelledby="admin-equipment-title">
    <header className="admin-equipment-page-heading"><div><p className="admin-equipment-eyebrow">MECHVO FLEET</p><h1 id="admin-equipment-title">Equipment Management</h1><p>Manage your physical fleet, availability and rental details.</p></div><button type="button" className="admin-add-equipment-button" onClick={beginAdd}><span className="material-symbols-outlined" aria-hidden="true">add</span>Add Equipment</button></header>

    <section className="admin-equipment-summary" aria-label="Equipment totals">
      <article className="admin-equipment-total"><span>Total Physical Equipment</span><strong>{counts.total.toLocaleString()}</strong></article>
      <div className="admin-equipment-size-counts" aria-label="Equipment counts by size">{EQUIPMENT_SIZES.map((item) => <div key={item}><span>{item}</span><strong>{rentalListings === null ? '—' : listingSizeCounts[item].toLocaleString()}</strong></div>)}</div>
    </section>
    {rentalListingsError && <p className="admin-equipment-message is-error" role="status">Rental listing totals unavailable: {rentalListingsError} Open <a href="/admin/rental-listings">Rental Listings</a> after the listing schema is installed.</p>}

    <section className="admin-equipment-toolbar" aria-label="Search and filter equipment"><label className="admin-equipment-search"><span className="material-symbols-outlined" aria-hidden="true">search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search by name, equipment ID, category, brand, model, or location..." aria-label="Search equipment" /></label><label><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option>All Categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label><label><span className="sr-only">Filter by size</span><select value={sizeFilter} onChange={(event) => setSizeFilter(event.target.value)}><option>All Sizes</option>{EQUIPMENT_SIZES.map((item) => <option key={item}>{item}</option>)}</select></label><label><span className="sr-only">Filter by availability</span><select value={availability} onChange={(event) => setAvailability(event.target.value)}><option>All Statuses</option><option>Available</option><option>Rented</option><option>Under Maintenance</option><option>Unavailable</option></select></label><button type="button" onClick={() => { setSearch(''); setCategory('All Categories'); setSizeFilter('All Sizes'); setAvailability('All Statuses') }}>Reset filters</button></section>

    {message && <p className={`admin-equipment-message is-${messageType}`} role={messageType === 'error' ? 'alert' : 'status'}>{message}<button type="button" onClick={() => setMessage('')} aria-label="Dismiss message">×</button></p>}
    {equipmentApiError && <p className="admin-equipment-message is-error" role="alert">{equipmentApiError}<button type="button" onClick={retryEquipment}>Retry</button></p>}
    {loading && <p role="status">Loading equipment from the backend…</p>}
    {formOpen && <EquipmentForm key={editing?.id || 'new-equipment'} initialValue={editing} rentalListings={allListings} onCancel={() => { setFormOpen(false); setEditing(null) }} onSave={saveItem} />}

    <div className="admin-equipment-list-heading"><div><h2>Physical fleet</h2><p>{filteredEquipment.length} of {equipment.length} units</p></div></div>
    {!loading && !equipmentApiError && (filteredEquipment.length ? <div className="admin-equipment-grid">{filteredEquipment.map((item) => <EquipmentCard key={item.id} item={item} onEdit={beginEdit} onDelete={removeItem} onView={showDetails} />)}</div> : <div className="admin-equipment-empty"><span className="material-symbols-outlined" aria-hidden="true">{equipment.length ? 'search_off' : 'precision_manufacturing'}</span><h2>{equipment.length ? 'No equipment matches' : 'No equipment records yet'}</h2><p>{equipment.length ? 'Try another search or clear the filters.' : 'Add a record to the authenticated MECHVO equipment inventory.'}</p></div>)}

    {(details || detailsLoading || detailsError) && <EquipmentDetails item={details} loading={detailsLoading} error={detailsError} onClose={() => { setDetails(null); setDetailsId(null); setDetailsError('') }} onRetry={retryDetails} />}
  </section>
}
