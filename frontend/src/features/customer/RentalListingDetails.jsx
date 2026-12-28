import { useEffect, useRef, useState } from 'react'
import { listRentalListings } from '../../api/rentalListings.js'
import { equipmentDocumentTypes, fetchEquipmentDocumentFile, filterEquipmentDocumentsForUnit, listApprovedEquipmentDocuments } from '../../api/equipmentDocuments.js'
import { getRentalListingImage } from '../../api/rentalListingImages.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import {
  getRentalListingAction,
  getRentalListingBookingHref,
} from './bookingRequestUtils.js'
import {
  formatRentalListingDetailPrice,
  getRentalListingAvailability,
  getRentalListingSizeLabel,
} from './rentalListingDetailsUtils.js'
import './RentalListingDetails.css'

export function VerifiedEquipmentDocuments({ listingId, equipmentId }) {
  return (
    <VerifiedEquipmentDocumentsContent
      key={JSON.stringify([listingId, equipmentId])}
      listingId={listingId}
      equipmentId={equipmentId}
    />
  )
}

function VerifiedEquipmentDocumentsContent({ listingId, equipmentId }) {
  const [items, setItems] = useState([])
  const [error, setError] = useState('')
  const [preview, setPreview] = useState(null)
  const previewUrl = useRef(null)

  useEffect(() => {
    let active = true
    if (listingId == null || equipmentId == null) {
      return () => { active = false }
    }
    listApprovedEquipmentDocuments(listingId)
      .then((records) => {
        if (active && Array.isArray(records)) {
          setItems(filterEquipmentDocumentsForUnit(records, equipmentId))
        }
      })
      .catch((requestError) => { if (active) setError(requestError.message || 'Approved documents could not be loaded.') })
    return () => {
      active = false
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    }
  }, [listingId, equipmentId])

  function closePreview() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    setPreview(null)
  }

  async function fileAction(item, disposition) {
    setError('')
    try {
      const file = await fetchEquipmentDocumentFile(item.id, { audience: 'customer', disposition })
      const url = URL.createObjectURL(file.blob)
      if (disposition === 'preview') {
        closePreview()
        previewUrl.current = url
        setPreview({ item, url, contentType: file.contentType })
      } else {
        const anchor = window.document.createElement('a')
        anchor.href = url
        anchor.download = item.original_filename
        window.document.body.appendChild(anchor)
        anchor.click()
        anchor.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (requestError) {
      setError(requestError.message || 'The approved document could not be opened.')
    }
  }

  if (equipmentId == null || (!items.length && !preview)) return null
  return <section className="verified-equipment-documents" aria-labelledby="verified-equipment-documents-title">
    <header><div><span className="material-symbols-outlined" aria-hidden="true">verified_user</span><h2 id="verified-equipment-documents-title">Verified Equipment Documents</h2></div><p>Documents approved by MECHVO Admin</p></header>
    {error && <p className="verified-equipment-documents-error" role="status">{error}</p>}
    <ul>{items.map((item) => <li key={item.id}><div><strong>{item.original_filename}</strong><span>{equipmentDocumentTypes.find((type) => type.value === item.document_type)?.label || 'Equipment document'}{item.is_demo && <b>SAMPLE · PROJECT DEMONSTRATION ONLY</b>}</span></div><button type="button" onClick={() => fileAction(item, 'preview')}>View</button><button type="button" onClick={() => fileAction(item, 'download')}>Download</button></li>)}</ul>
    {preview && <div className="verified-equipment-document-preview" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePreview() }}><section role="dialog" aria-modal="true" aria-label={`Preview ${preview.item.original_filename}`}><header><strong>{preview.item.original_filename}</strong><button type="button" onClick={closePreview} aria-label="Close preview">×</button></header>{preview.contentType.startsWith('image/') ? <img src={preview.url} alt={preview.item.original_filename} /> : <iframe src={preview.url} title={`Preview ${preview.item.original_filename}`} sandbox />}</section></div>}
  </section>
}

export default function RentalListingDetails({ listingId }) {
  const [request, setRequest] = useState({ listingId: '', status: 'loading', listing: null, error: '' })
  const [loadAttempt, setLoadAttempt] = useState(0)
  const requestedListingId = String(listingId)

  useEffect(() => {
    let active = true

    listRentalListings()
      .then((records) => {
        if (!Array.isArray(records)) throw new Error('Rental listings returned an invalid response.')
        const listing = records.find((record) => String(record.id) === requestedListingId) || null
        if (active) setRequest({ listingId: requestedListingId, status: 'success', listing, error: '' })
      })
      .catch((error) => {
        if (active) setRequest({
          listingId: requestedListingId,
          status: 'error',
          listing: null,
          error: error.message || 'Equipment details could not be loaded.',
        })
      })

    return () => { active = false }
  }, [requestedListingId, loadAttempt])

  if (request.status === 'loading' || request.listingId !== requestedListingId) {
    return <section className="rental-listing-detail-state" role="status"><p>Loading equipment details…</p></section>
  }

  if (request.status === 'error') {
    return (
      <section className="rental-listing-detail-state" role="alert">
        <h1>Equipment details unavailable</h1>
        <p>{request.error}</p>
        <button type="button" onClick={() => {
          setRequest({ listingId: requestedListingId, status: 'loading', listing: null, error: '' })
          setLoadAttempt((attempt) => attempt + 1)
        }}>Try again</button>
        <a href="/customer/equipment">Back to Equipment</a>
      </section>
    )
  }

  const listing = request.listing
  if (!listing) {
    return (
      <section className="rental-listing-detail-state">
        <h1>Equipment not found</h1>
        <p>This equipment listing is not available.</p>
        <a href="/customer/equipment">Back to Equipment</a>
      </section>
    )
  }

  const description = typeof listing.description === 'string' ? listing.description.trim() : ''
  const availability = getRentalListingAvailability(listing)
  const action = getRentalListingAction(listing)
  const canBook = action.type === 'request'
  const sizeLabel = getRentalListingSizeLabel(listing.equipment_size)

  return (
    <article className="rental-listing-details-page">
      <a className="rental-details-back" href="/customer/equipment"><span aria-hidden="true">←</span> Back to Equipment</a>

      <div className="rental-details-layout">
        <div className="rental-details-main">
          <div className="rental-details-photo">
            <EquipmentImage src={getRentalListingImage(listing)} alt={listing.name} decoding="async" />
          </div>

          <section className="rental-details-information" aria-label="Equipment information">
            <div className="rental-details-tags">
              <span>{listing.category || 'Category not provided'}</span>
              <span>{sizeLabel}</span>
            </div>
            <h1>{listing.name}</h1>
            <section className="rental-details-description"><h2>Description</h2>{description
              ? <p>{description}</p>
              : <p className="rental-details-description-missing">An equipment-specific description is not available for this listing.</p>}</section>
            <section className="rental-details-availability" aria-labelledby="rental-details-availability-title">
              <span className={`material-symbols-outlined${canBook ? ' is-available' : ''}`} aria-hidden="true">{canBook ? 'check_circle' : 'info'}</span>
              <div><h2 id="rental-details-availability-title">{availability.label}</h2><p>{availability.detail}</p></div>
            </section>
            <section className="rental-details-documents-note" aria-labelledby="rental-details-documents-title">
              <h2 id="rental-details-documents-title">Equipment Documents</h2>
              <p>Unit-specific documents are shown after a physical unit is assigned to your booking.</p>
            </section>
          </section>
        </div>

        <aside className="rental-details-booking" aria-label="Rental price and booking">
          <span className="rental-details-kicker">Daily rental price</span>
          <strong className="rental-details-price">{formatRentalListingDetailPrice(listing.daily_rate)}</strong>
          <span className="rental-details-price-unit">per day</span>
          <dl>
            <div><dt>Category</dt><dd>{listing.category || 'Category not provided'}</dd></div>
            <div><dt>Size</dt><dd>{sizeLabel}</dd></div>
            <div><dt>Availability</dt><dd>{availability.label}</dd></div>
          </dl>
          {canBook
            ? <a className="rental-details-book-button" href={getRentalListingBookingHref(listing.id)}>Request Equipment <span aria-hidden="true">→</span></a>
            : <button className="rental-details-book-button" type="button" disabled>Request Equipment</button>}
          {!canBook && <p className="rental-details-book-note">A request can be submitted when this listing has verified stock and a rental price.</p>}
        </aside>
      </div>
    </article>
  )
}
