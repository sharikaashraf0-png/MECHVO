import { useEffect, useRef, useState } from 'react'
import { fetchDocumentFile, listCustomerDocuments } from '../../api/documents.js'
import DocumentPreview from '../documents/DocumentPreview.jsx'
import { documentTypeLabel, formatDocumentDate } from '../documents/documentUtils.js'
import { filterCustomerBookingDocuments } from './customerBookingDocuments.js'
import './CustomerBookingDocuments.css'

export default function CustomerBookingDocuments({ bookingId, rentalRequestId }) {
  const isRentalRequest = bookingId == null && rentalRequestId != null
  const recordLabel = isRentalRequest ? `RR-${rentalRequestId}` : `BK-${bookingId}`
  const [documentState, setDocumentState] = useState({ key: null, documents: [], error: '' })
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [actionError, setActionError] = useState('')
  const [actionId, setActionId] = useState(null)
  const [preview, setPreview] = useState(null)
  const previewUrlRef = useRef(null)
  const loadKey = `${bookingId ?? ''}:${rentalRequestId ?? ''}:${loadAttempt}`
  const loading = documentState.key !== loadKey
  const documents = loading ? [] : documentState.documents
  const error = loading ? '' : documentState.error

  useEffect(() => {
    let active = true
    const requestKey = `${bookingId ?? ''}:${rentalRequestId ?? ''}:${loadAttempt}`
    listCustomerDocuments()
      .then((records) => {
        const matchingDocuments = filterCustomerBookingDocuments(
          records,
          bookingId,
          rentalRequestId,
        )
        if (active) setDocumentState({ key: requestKey, documents: matchingDocuments, error: '' })
      })
      .catch((loadError) => {
        if (active) {
          setDocumentState({
            key: requestKey,
            documents: [],
            error: loadError.message || 'Booking documents could not be loaded.',
          })
        }
      })
    return () => {
      active = false
    }
  }, [bookingId, rentalRequestId, loadAttempt])

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
  }, [])

  function closePreview() {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
    previewUrlRef.current = null
    setPreview(null)
  }

  async function previewDocument(document) {
    setActionId(document.id)
    setActionError('')
    closePreview()
    try {
      const result = await fetchDocumentFile(document.id, { disposition: 'preview' })
      const url = URL.createObjectURL(result.blob)
      previewUrlRef.current = url
      setPreview({ document, url, contentType: result.contentType })
    } catch (requestError) {
      setActionError(requestError.message || 'The document preview could not be loaded.')
    } finally {
      setActionId(null)
    }
  }

  async function downloadDocument(document) {
    setActionId(document.id)
    setActionError('')
    try {
      const result = await fetchDocumentFile(document.id, { disposition: 'download' })
      const url = URL.createObjectURL(result.blob)
      const link = window.document.createElement('a')
      link.href = url
      link.download = document.original_filename
      window.document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 1000)
    } catch (requestError) {
      setActionError(requestError.message || 'The document could not be downloaded.')
    } finally {
      setActionId(null)
    }
  }

  return (
    <section className="customer-booking-documents" aria-labelledby="customer-booking-documents-title">
      <header>
        <div>
          <span>PRIVATE {isRentalRequest ? 'RENTAL REQUEST' : 'BOOKING'} FILES · {recordLabel}</span>
          <h2 id="customer-booking-documents-title">Documents</h2>
        </div>
        <strong>{documents.length}</strong>
      </header>
      {actionError && <p className="customer-booking-documents-error" role="alert">{actionError}</p>}
      {loading ? (
        <p className="customer-booking-documents-state" role="status">Loading documents…</p>
      ) : error ? (
        <div className="customer-booking-documents-state is-error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={() => setLoadAttempt((current) => current + 1)}>Retry</button>
        </div>
      ) : documents.length === 0 ? (
        <p className="customer-booking-documents-state">No documents are linked to this {isRentalRequest ? 'rental request' : 'booking'}.</p>
      ) : (
        <ul>
          {documents.map((document) => (
            <li key={document.id}>
              <div>
                <strong>{document.original_filename}</strong>
                <span>{documentTypeLabel(document.document_type)} · {document.document_status.replaceAll('_', ' ')}</span>
                <small>{formatDocumentDate(document.created_at)}</small>
              </div>
              <div className="customer-booking-document-actions">
                <button type="button" disabled={actionId === document.id} onClick={() => previewDocument(document)}>View</button>
                <button type="button" disabled={actionId === document.id} onClick={() => downloadDocument(document)}>Download</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <DocumentPreview
        document={preview?.document}
        fileUrl={preview?.url}
        contentType={preview?.contentType || ''}
        onClose={closePreview}
      />
    </section>
  )
}
