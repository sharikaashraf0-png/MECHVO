import { useEffect, useState } from 'react'
import { getEquipment, toEquipmentView } from '../../api/equipment.js'
import EquipmentImage from '../../components/EquipmentImage.jsx'
import { VerifiedEquipmentDocuments } from './RentalListingDetails.jsx'
import './EquipmentDetails.css'

export default function EquipmentDetails({ equipmentId }) {
  const [equipment, setEquipment] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  async function loadEquipment() {
    setLoading(true)
    setError('')
    try {
      const record = await getEquipment(equipmentId)
      setEquipment(toEquipmentView(record, { useCatalogImageFallback: false }))
    } catch (requestError) {
      setError({ id: String(equipmentId), message: requestError.message || 'Equipment details could not be loaded.' })
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let current = true
    getEquipment(equipmentId).then((record) => { if (current) setEquipment(toEquipmentView(record, { useCatalogImageFallback: false })) })
      .catch((requestError) => { if (current) setError({ id: String(equipmentId), message: requestError.message || 'Equipment details could not be loaded.' }) })
      .finally(() => { if (current) setLoading(false) })
    return () => { current = false }
  }, [equipmentId])

  if (error?.id === String(equipmentId)) return <section className="equipment-detail-not-found" role="alert"><p className="equipment-detail-kicker">Equipment details</p><h1>Could not load equipment</h1><p>{error.message}</p><button type="button" onClick={loadEquipment}>Try again</button><p><a href="/customer/equipment">← Back to Equipment</a></p></section>
  if (loading || (String(equipment?.id ?? '') !== String(equipmentId) && error?.id !== String(equipmentId))) return <section className="equipment-detail-not-found" role="status"><p className="equipment-detail-kicker">Equipment details</p><h1>Loading equipment…</h1></section>
  if (!equipment) return <section className="equipment-detail-not-found"><p className="equipment-detail-kicker">Equipment details</p><h1>Equipment not found</h1><p>That equipment item could not be found.</p><a href="/customer/equipment">← Back to Equipment</a></section>

  const requestHref = equipment.rentalListingId != null
    ? `/customer/book-equipment?listingId=${encodeURIComponent(equipment.rentalListingId)}`
    : '/customer/equipment'
  const statusClass = equipment.availability === 'Available' ? 'detail-availability is-ready' : 'detail-availability'

  return <article className="equipment-details-page">
    <a className="details-back-link" href="/customer/equipment"><span aria-hidden="true">←</span> Back to Available Equipment</a>
    <header className="details-title-row"><div><div className="details-title-meta"><span>{equipment.category}</span>{equipment.equipmentSize && <span>Size: {equipment.equipmentSize}</span>}<span>Equipment ID: {equipment.code}</span></div><h1>{equipment.name}</h1></div><span className={statusClass}><span className="status-dot" />{equipment.availability}</span></header>
    {equipment.rentalListingId != null && <VerifiedEquipmentDocuments key={equipment.id} listingId={equipment.rentalListingId} equipmentId={equipment.id} />}
    <div className="details-main-grid">
      <div className="details-main-column">
        <section className="details-gallery" aria-label="Equipment photo"><div className="details-main-image"><EquipmentImage src={equipment.image} alt={equipment.name} /><span className="details-image-caption">{equipment.image ? 'Equipment photo' : 'Equipment photo not supplied'}</span></div></section>
        <section className="details-section details-about" aria-labelledby="about-machine-title"><h2 id="about-machine-title">About This Equipment</h2><p>{equipment.description || 'No description has been provided for this equipment record.'}</p><div className="details-highlights"><span>{equipment.brand || 'Brand not provided'}</span>{equipment.model && <span>{equipment.model}</span>}{equipment.equipmentSize && <span>{equipment.equipmentSize} equipment</span>}{equipment.location && <span>{equipment.location}</span>}</div></section>
        <section className="details-section" aria-labelledby="technical-specs-title"><div className="details-section-heading"><h2 id="technical-specs-title">Technical Specifications</h2><span>{equipment.code}</span></div><p>Technical specifications are not included in the current equipment API record.</p></section>
        <section className="details-included" aria-labelledby="included-title"><h2 id="included-title"><span className="material-symbols-outlined" aria-hidden="true">info</span>Rental Information</h2><ul><li><span className="material-symbols-outlined" aria-hidden="true">check_circle</span><span><strong>Availability shown from the equipment record</strong><small>Please confirm delivery, service and rental terms with MECHVO.</small></span></li><li><span className="material-symbols-outlined" aria-hidden="true">check_circle</span><span><strong>Daily rate</strong><small>The price below is the daily rate stored in the backend.</small></span></li></ul></section>
      </div>
      <aside className="details-booking-card" aria-label="Rental price and booking"><p className="details-plan-label">Rental Price</p><div className="details-rate-card"><span>Daily</span><strong>${equipment.price.toLocaleString('en-US')}</strong><small>per day</small></div><div className="details-booking-summary"><span className="details-summary-label">Equipment</span><strong>{equipment.name}</strong>{equipment.equipmentSize && <><span className="details-summary-label">Size</span><strong>{equipment.equipmentSize}</strong></>}<span className="details-summary-label">Unit</span><strong>1 physical unit ({equipment.code})</strong><span className="details-summary-label">Availability</span><strong>{equipment.availability}</strong></div><a className="details-book-button" href={requestHref}>Request Equipment <span aria-hidden="true">→</span></a><p className="details-booking-note">Rental dates and final terms are confirmed during booking.</p></aside>
    </div>
    <div className="details-mobile-booking"><span><strong>${equipment.price.toLocaleString('en-US')}</strong><small>/ day</small></span><a href={requestHref}>Request Equipment <span aria-hidden="true">→</span></a></div>
  </article>
}
