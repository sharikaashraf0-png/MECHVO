import { useEffect, useMemo, useState } from 'react'
import { listEquipment } from '../../api/equipment.js'
import { EQUIPMENT_SIZES } from '../../api/equipmentCatalog.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import {
  filterCustomerEquipment,
  getCustomerEquipmentCategories,
  loadCustomerEquipment,
} from './availableEquipmentUtils.js'
import './AvailableEquipment.css'

const priceOptions = [
  { value: 'all', label: 'All Prices' },
  { value: 'under-400', label: 'Under $400/day' },
  { value: '400-800', label: '$400 - $800/day' },
  { value: 'over-800', label: '$800+/day' },
  { value: 'sort-asc', label: 'Price: Low to High' },
  { value: 'sort-desc', label: 'Price: High to Low' },
]

function EquipmentCard({ equipment }) {
  const availabilityClass = equipment.availability === 'Available' ? 'equipment-status is-ready' : 'equipment-status'

  return (
    <article className="equipment-card">
      <div className="equipment-image-wrap">
        <EquipmentImage src={equipment.image} alt={equipment.name} loading="lazy" />
        <span className={availabilityClass}><span className="status-dot" />{equipment.availability}</span>
        {equipment.equipmentSize && <span className="telematics-label">{equipment.equipmentSize}</span>}
      </div>

      <div className="equipment-card-body">
        <div className="equipment-card-kicker"><span>{equipment.category}</span><span>{equipment.code}</span></div>
        <h2>{equipment.name}</h2>
        <p className="equipment-description">{equipment.description || 'No description provided.'}</p>

        <div className="equipment-specs">
          {equipment.equipmentSize && (
            <span><span className="material-symbols-outlined" aria-hidden="true">straighten</span>{equipment.equipmentSize} size</span>
          )}
          {equipment.location && (
            <span><span className="material-symbols-outlined" aria-hidden="true">location_on</span>{equipment.location}</span>
          )}
          <span><span className="material-symbols-outlined" aria-hidden="true">inventory_2</span>1 physical unit</span>
        </div>

        <div className="equipment-card-bottom">
          <div className="equipment-price-row">
            <p className="equipment-price"><strong>${equipment.price.toLocaleString('en-US')}</strong><span>/ day</span></p>
            {equipment.brand && <span className="equipment-value-badge">{equipment.brand}</span>}
          </div>
          <div className="equipment-actions">
            <a className="equipment-details-button" href={`/customer/equipment/${equipment.id}`}>View Details</a>
          </div>
        </div>
      </div>
    </article>
  )
}

export default function AvailableEquipment() {
  const [equipmentList, setEquipmentList] = useState([])
  const [loading, setLoading] = useState(true)
  const [apiError, setApiError] = useState('')
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('All Categories')
  const [size, setSize] = useState('All Sizes')
  const [price, setPrice] = useState('all')
  const [availability, setAvailability] = useState('all')

  async function loadEquipment() {
    setLoading(true)
    setApiError('')
    try {
      setEquipmentList(await loadCustomerEquipment(listEquipment))
    } catch (error) {
      setApiError(error.message || 'Equipment could not be loaded.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let current = true
    loadCustomerEquipment(listEquipment).then((records) => { if (current) setEquipmentList(records) })
      .catch((error) => { if (current) setApiError(error.message || 'Equipment could not be loaded.') })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [])

  const filteredEquipment = useMemo(
    () => filterCustomerEquipment(equipmentList, { search, category, size, price, availability }),
    [availability, category, equipmentList, price, search, size],
  )

  const categories = useMemo(
    () => getCustomerEquipmentCategories(equipmentList),
    [equipmentList],
  )

  function resetFilters() {
    setSearch('')
    setCategory('All Categories')
    setSize('All Sizes')
    setPrice('all')
    setAvailability('all')
  }

  return (
    <section className="equipment-page" aria-labelledby="equipment-page-title">
      <header className="equipment-page-header">
        <div>
          <div className="equipment-eyebrow-row"><span className="equipment-eyebrow">Field Equipment Fleet</span><span className="equipment-header-note">Small Tools to Heavy Machinery</span></div>
          <h1 id="equipment-page-title">Available Equipment</h1>
          <p>Browse, filter, and book small construction tools, landscaping gear, generators, and heavy machinery from MECHVO.</p>
        </div>
        <div className="equipment-count"><span className="status-dot" />Showing {filteredEquipment.length} of {equipmentList.length} items</div>
      </header>

      <p className="equipment-header-note">Live equipment records from MECHVO. Photos and specifications appear when supplied by the service.</p>
      {loading && <p role="status" className="equipment-api-status">Loading equipment…</p>}
      {apiError && <div role="alert" className="equipment-api-error"><span>{apiError}</span><button type="button" onClick={loadEquipment}>Retry</button></div>}

      <div className="equipment-filter-panel" aria-label="Equipment filters">
        <div className="equipment-filter-controls">
          <label className="equipment-search">
            <span className="material-symbols-outlined" aria-hidden="true">search</span>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search equipment (e.g. demolition hammer, generator, excavator, crane...)" aria-label="Search equipment" />
          </label>
          <label className="equipment-select-label">
            <span className="sr-only">Filter by price</span>
            <select value={price} onChange={(event) => setPrice(event.target.value)}>
              {priceOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
            </select>
          </label>
          <label className="equipment-select-label">
            <span className="sr-only">Filter by size</span>
            <select value={size} onChange={(event) => setSize(event.target.value)} aria-label="Filter by equipment size">
              <option value="All Sizes">All Sizes</option>
              {EQUIPMENT_SIZES.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          <label className="equipment-select-label">
            <span className="sr-only">Filter by availability</span>
            <select value={availability} onChange={(event) => setAvailability(event.target.value)}>
              <option value="all">All Statuses</option>
              <option value="Available">Available</option>
              <option value="Rented">Rented</option>
              <option value="Under Maintenance">Under Maintenance</option>
              <option value="Unavailable">Unavailable</option>
            </select>
          </label>
          <button className="equipment-reset-button" type="button" onClick={resetFilters}><span className="material-symbols-outlined" aria-hidden="true">restart_alt</span><span>Reset</span></button>
        </div>

        <div className="equipment-category-filter">
          <span className="category-filter-label">Categories:</span>
          <button type="button" className={category === 'All Categories' ? 'category-filter-chip is-active' : 'category-filter-chip'} aria-pressed={category === 'All Categories'} onClick={() => setCategory('All Categories')}>All Categories</button>
          {categories.map((item) => (
            <button key={item} type="button" className={category === item ? 'category-filter-chip is-active' : 'category-filter-chip'} aria-pressed={category === item} onClick={() => setCategory(item)}>{item}</button>
          ))}
        </div>
      </div>

      {!loading && !apiError && filteredEquipment.length > 0 ? (
        <div className="equipment-grid">
          {filteredEquipment.map((equipment) => <EquipmentCard key={equipment.id} equipment={equipment} />)}
        </div>
      ) : !loading && !apiError ? (
        <div className="equipment-empty-state">
          <span className="material-symbols-outlined" aria-hidden="true">search_off</span>
          <h2>No equipment found</h2>
          <p>Try another search or reset your filters.</p>
          <button type="button" onClick={resetFilters}>Reset filters</button>
        </div>
      ) : null}

      <aside className="equipment-quote-banner">
        <div className="quote-icon"><span className="material-symbols-outlined" aria-hidden="true">support_agent</span></div>
        <div className="quote-copy"><h2>Need a custom rental package or certified operator?</h2><p>Our certified site engineers assist with project rigging plans, OSHA operators, and multi-month volume discounts.</p></div>
        <div className="quote-actions"><a href="tel:18005555324">☎ &nbsp;(800) 555-MECH</a><a href="mailto:rentals@mechvo.example">Request Quote <span aria-hidden="true">→</span></a></div>
      </aside>
    </section>
  )
}
