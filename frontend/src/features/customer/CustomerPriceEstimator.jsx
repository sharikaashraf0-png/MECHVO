import { useEffect, useRef, useState } from 'react'
import { listRentalListings } from '../../api/rentalListings.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { getRentalListingImage } from '../../api/rentalListingImages.js'
import { formatRentalAmount, formatRentalDailyRate } from './rentalListingPrice.js'
import {
  calculateEstimatorTotal,
  findEstimatorListing,
  getEstimatorAvailability,
  hasValidDailyRate,
  loadEstimatorListings,
  searchEstimatorListings,
  validateRentalDuration,
} from './customerPriceEstimatorUtils.js'
import './CustomerPriceEstimator.css'

export default function CustomerPriceEstimator() {
  const [listings, setListings] = useState([])
  const [listingId, setListingId] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeResultIndex, setActiveResultIndex] = useState(-1)
  const [rentalDuration, setRentalDuration] = useState('1')
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [reloadCount, setReloadCount] = useState(0)
  const listingIdRef = useRef(listingId)

  useEffect(() => {
    let active = true

    async function fetchListings() {
      setLoading(true)
      setLoadError('')
      try {
        const result = await loadEstimatorListings(listRentalListings, listingIdRef.current)
        if (!active) return
        listingIdRef.current = result.listingId
        setListings(result.listings)
        setListingId(result.listingId)
      } catch (error) {
        if (active) setLoadError(error instanceof Error ? error.message : 'Rental listings could not be loaded.')
      } finally {
        if (active) setLoading(false)
      }
    }

    fetchListings()
    return () => { active = false }
  }, [reloadCount])

  const selectedListing = findEstimatorListing(listings, listingId)
  const matchingListings = searchEstimatorListings(listings, searchTerm)
  const showSearchResults = searchOpen && Boolean(searchTerm.trim())
  const availability = getEstimatorAvailability(selectedListing)
  const durationError = validateRentalDuration(rentalDuration)
  const rentalDays = durationError ? null : Number(rentalDuration)
  const hasPrice = selectedListing && hasValidDailyRate(selectedListing.daily_rate)
  const estimatedTotal = hasPrice && rentalDays
    ? calculateEstimatorTotal(selectedListing.daily_rate, rentalDays)
    : null
  const listingSearchUrl = selectedListing
    ? `/customer/equipment?${new URLSearchParams({ search: selectedListing.name }).toString()}`
    : '/customer/equipment'

  function selectListing(listing) {
    const nextId = String(listing.id)
    listingIdRef.current = nextId
    setListingId(nextId)
    setSearchTerm('')
    setSearchOpen(false)
    setActiveResultIndex(-1)
  }

  function handleSearchKeyDown(event) {
    if (event.key === 'Escape') {
      setSearchOpen(false)
      setActiveResultIndex(-1)
      return
    }
    if (!showSearchResults || matchingListings.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setActiveResultIndex((index) => Math.min(index + 1, matchingListings.length - 1))
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setActiveResultIndex((index) => Math.max(index - 1, 0))
    } else if (event.key === 'Enter' && activeResultIndex >= 0) {
      event.preventDefault()
      selectListing(matchingListings[activeResultIndex])
    }
  }

  function clearSearch() {
    setSearchTerm('')
    setSearchOpen(false)
    setActiveResultIndex(-1)
  }

  return (
    <section className="customer-price-estimator" aria-labelledby="price-estimator-title">
      <div className="price-estimator-breadcrumb"><span>Customer</span><span>/</span><span>Rental Tools</span><span>/</span><strong>Price Estimator</strong></div>
      <header className="price-estimator-header">
        <div>
          <span className="price-estimator-live-tag"><i />Current rental listing rates</span>
          <h1 id="price-estimator-title">Smart Rental Price Estimator</h1>
          <p>Estimate rental cost using MECHVO’s current rental listing rate. This is a simple rate-based calculation, not an AI/ML prediction.</p>
        </div>
        <div className="price-estimator-header-icon"><span className="material-symbols-outlined" aria-hidden="true">calculate</span></div>
      </header>

      <div className="price-estimator-layout">
        <section className="price-estimator-input-panel" aria-labelledby="estimator-input-title">
          <div className="price-estimator-panel-heading">
            <div><span className="price-estimator-accent" /><h2 id="estimator-input-title">Estimate Details</h2></div>
          </div>

          {loading && <p className="estimator-state" role="status">Loading rental listings…</p>}
          {!loading && loadError && (
            <div className="estimator-state estimator-state-error" role="alert">
              <p>{loadError}</p>
              <button type="button" onClick={() => setReloadCount((count) => count + 1)}>Retry</button>
            </div>
          )}
          {!loading && !loadError && listings.length === 0 && (
            <p className="estimator-state" role="status">No rental listings are currently available to estimate.</p>
          )}
          {!loading && !loadError && listings.length > 0 && (
            <>
              <div className="estimator-field estimator-search-field">
                <label htmlFor="estimator-listing-search">Equipment listing</label>
                <div className="estimator-search-control">
                  <input
                    id="estimator-listing-search"
                    type="search"
                    role="combobox"
                    placeholder="Search equipment by name..."
                    value={searchTerm}
                    aria-autocomplete="list"
                    aria-haspopup="listbox"
                    aria-controls={showSearchResults ? 'estimator-listing-results' : undefined}
                    aria-expanded={showSearchResults}
                    aria-activedescendant={showSearchResults && activeResultIndex >= 0
                      ? `estimator-listing-option-${matchingListings[activeResultIndex]?.id}`
                      : undefined}
                    onChange={(event) => {
                      setSearchTerm(event.target.value)
                      setSearchOpen(Boolean(event.target.value.trim()))
                      setActiveResultIndex(-1)
                    }}
                    onFocus={() => { if (searchTerm.trim()) setSearchOpen(true) }}
                    onBlur={() => { setSearchOpen(false); setActiveResultIndex(-1) }}
                    onKeyDown={handleSearchKeyDown}
                  />
                  {searchTerm && <button className="estimator-search-clear" type="button" onClick={clearSearch} aria-label="Clear equipment search">Clear</button>}
                </div>
                {showSearchResults && matchingListings.length > 0 && (
                  <ul className="estimator-search-results" id="estimator-listing-results" role="listbox" aria-label="Matching equipment listings">
                    {matchingListings.map((listing, index) => {
                      const status = getEstimatorAvailability(listing)
                      return (
                        <li
                          id={`estimator-listing-option-${listing.id}`}
                          key={listing.id}
                          role="option"
                          aria-selected={String(listing.id) === listingId}
                          className={index === activeResultIndex ? 'is-active' : ''}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => selectListing(listing)}
                        >
                          <strong>{listing.name}</strong>
                          <span>{formatRentalDailyRate(listing.daily_rate)}</span>
                          <small className={`estimator-search-status is-${status.tone}`}>{status.label}</small>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {showSearchResults && matchingListings.length === 0 && (
                  <p className="estimator-search-empty" role="status">No equipment found. Try another name.</p>
                )}
                {!searchTerm && selectedListing && <p className="estimator-selected-listing">Selected: <strong>{selectedListing.name}</strong></p>}
                {listingId && !selectedListing && <p className="estimator-validation" role="alert">This listing is no longer in the current rental listings. Search for another listing.</p>}
              </div>
              {listingId && !selectedListing && <p className="estimator-validation" role="alert">This listing is no longer in the current rental listings. Select another listing.</p>}
              <label className="estimator-field estimator-duration-field" htmlFor="estimator-duration">Rental duration (days)
                <input
                  id="estimator-duration"
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  value={rentalDuration}
                  onChange={(event) => setRentalDuration(event.target.value)}
                  aria-invalid={Boolean(durationError)}
                  aria-describedby={durationError ? 'estimator-duration-error' : undefined}
                />
              </label>
              {durationError && <p id="estimator-duration-error" className="estimator-validation" role="alert">{durationError}</p>}
              <div className="estimator-calculation-note">
                <span className="material-symbols-outlined" aria-hidden="true">info</span>
                <p>Estimated rental cost = listed daily rate × rental days.</p>
              </div>
            </>
          )}
        </section>

        <aside className="price-estimator-result" aria-live="polite" aria-label="Estimated rental price">
          {loading
            ? <p className="estimator-state" role="status">Loading rental listing rates…</p>
            : loadError
              ? <p className="estimator-state estimator-state-error" role="status">Estimate unavailable until rental listings load.</p>
              : !listings.length
                ? <p className="estimator-state" role="status">An estimate is unavailable because there are no rental listings.</p>
                : !selectedListing
                  ? <p className="estimator-state" role="status">Select a current rental listing to see an estimate.</p>
                  : (
                    <>
                      <div className="estimator-result-topline">
                        <span><i />Rate-based estimate</span>
                        <span className="estimator-confidence">Estimate only</span>
                      </div>
                      <div className="estimator-equipment-card">
                        <EquipmentImage src={getRentalListingImage(selectedListing)} alt={selectedListing.name} />
                        <div>
                          <span>{selectedListing.category || 'Equipment'}{selectedListing.equipment_size ? ` · ${selectedListing.equipment_size}` : ''}</span>
                          <h2>{selectedListing.name}</h2>
                          <p className={`estimator-availability is-${availability.tone}`}>{availability.label}</p>
                        </div>
                      </div>
                      <div className="estimator-daily-rate">
                        <div><span>Daily rental price</span><strong>{formatRentalDailyRate(selectedListing.daily_rate)}</strong></div>
                        <span>{rentalDays ? `${rentalDays} rental ${rentalDays === 1 ? 'day' : 'days'}` : 'Enter rental days'}</span>
                      </div>
                      <h3 className="estimator-breakdown-title">Estimated Cost</h3>
                      <div className="estimator-breakdown-row">
                        <span>Daily rate × rental days</span>
                        <strong>{estimatedTotal === null ? '—' : formatRentalAmount(estimatedTotal)}</strong>
                      </div>
                      <div className="estimator-total-row">
                        <span>Estimated Total</span>
                        <strong>{estimatedTotal === null ? '—' : formatRentalAmount(estimatedTotal)}</strong>
                      </div>
                      {!hasPrice && <p className="estimator-state" role="status">This listing has no daily rate yet, so a cost estimate cannot be calculated.</p>}
                      <p className="estimator-disclaimer">This estimate uses the listed daily rate only. Availability and the final amount are subject to MECHVO’s booking confirmation; this estimate does not confirm a booking.</p>
                      <a className="estimator-continue" href={listingSearchUrl}>
                        <span className="material-symbols-outlined" aria-hidden="true">event_available</span>
                        View booking or enquiry options
                        <span className="material-symbols-outlined estimator-arrow" aria-hidden="true">arrow_forward</span>
                      </a>
                    </>
                  )}
        </aside>
      </div>
    </section>
  )
}
