import { useEffect, useMemo, useRef, useState } from 'react'
import { listCustomerDocuments, uploadCustomerDocument, deleteCustomerDocument, fetchDocumentFile } from '../../api/documents.js'
import { listBookings } from '../../api/bookings.js'
import DocumentPreview from '../documents/DocumentPreview.jsx'
import {
  canDeleteDocument,
  customerDocumentTypes,
  documentFilters,
  documentTypeLabel,
  filterDocuments,
  formatDocumentDate,
  getDocumentPageState,
  validateDocumentUpload,
} from '../documents/documentUtils.js'
import './CustomerDocuments.css'

const formatFileSize = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`
const documentIcon = (type) => ({
  identity: 'badge',
  insurance: 'verified_user',
  permit: 'policy',
  agreement: 'contract',
  booking_confirmation: 'task_alt',
  quotation: 'request_quote',
  invoice: 'receipt_long',
  delivery: 'local_shipping',
  return: 'assignment_return',
}[type] || 'description')

function DocumentCard({ document, onPreview, onDownload, onDelete, busy }) {
  return (
    <article className="customer-document-card">
      <div className={`customer-document-icon doc-type-${document.document_type}`}><span className="material-symbols-outlined" aria-hidden="true">{documentIcon(document.document_type)}</span></div>
      <div className="customer-document-main">
        <div className="customer-document-title-row"><div><span className="customer-document-type">{documentTypeLabel(document.document_type)}</span><h2>{document.original_filename}</h2></div><span className={`customer-document-status document-status-${document.document_status}`}>{document.document_status.replaceAll('_', ' ')}</span></div>
        <div className="customer-document-number-row"><span>Booking <strong>BK-{document.booking_id}</strong></span><span>{document.is_official ? 'Admin-issued' : 'Customer upload'}</span></div>
        <div className="customer-document-details"><div><span>Equipment</span><strong>{document.equipment_name}</strong></div><div><span>Uploaded</span><strong>{formatDocumentDate(document.created_at)}</strong></div></div>
        <p className="customer-document-summary">{formatFileSize(document.file_size)} · {document.uploader_name}{document.issued_at ? ` · Issued ${formatDocumentDate(document.issued_at)}` : ''}</p>
      </div>
      <div className="customer-document-actions">
        <button type="button" className="document-view-button" disabled={busy} onClick={() => onPreview(document)}><span className="material-symbols-outlined" aria-hidden="true">visibility</span>Preview</button>
        <button type="button" className="document-download-button" disabled={busy} onClick={() => onDownload(document)}><span className="material-symbols-outlined" aria-hidden="true">download</span>Download</button>
        {canDeleteDocument(document, 'customer') && <button type="button" className="document-delete-button" disabled={busy} onClick={() => onDelete(document)}><span className="material-symbols-outlined" aria-hidden="true">delete</span>Delete</button>}
      </div>
    </article>
  )
}

export default function CustomerDocuments() {
  const [documents, setDocuments] = useState([])
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [type, setType] = useState('all')
  const [search, setSearch] = useState('')
  const [bookingId, setBookingId] = useState('')
  const [documentType, setDocumentType] = useState(customerDocumentTypes[0].value)
  const [file, setFile] = useState(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [uploadError, setUploadError] = useState('')
  const [uploadNotice, setUploadNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [fileActionId, setFileActionId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [preview, setPreview] = useState(null)
  const previewUrlRef = useRef(null)

  useEffect(() => {
    let active = true
    Promise.all([listCustomerDocuments(), listBookings()])
      .then(([documentRecords, bookingRecords]) => {
        if (!active) return
        setDocuments(documentRecords)
        setBookings(bookingRecords)
        setBookingId((current) => current || String(bookingRecords[0]?.id || ''))
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Your documents could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [loadAttempt])

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
  }, [])

  const filteredDocuments = useMemo(
    () => filterDocuments(documents, { type, search }),
    [documents, search, type],
  )
  const counts = useMemo(() => documents.reduce((result, document) => {
    result.all += 1
    result[document.document_type] = (result[document.document_type] || 0) + 1
    return result
  }, { all: 0 }), [documents])
  const pageState = getDocumentPageState({ loading, error, documents })

  function retryLoad() {
    setError('')
    setLoading(true)
    setLoadAttempt((current) => current + 1)
  }

  function chooseFile(event) {
    const selectedFile = event.target.files?.[0] || null
    setFile(selectedFile)
    setUploadNotice('')
    setUploadError(validateDocumentUpload(selectedFile))
  }

  async function submitUpload(event) {
    event.preventDefault()
    const validationError = validateDocumentUpload(file)
    if (validationError) {
      setUploadError(validationError)
      return
    }
    if (!bookingId) {
      setUploadError('Choose one of your bookings for this document.')
      return
    }

    setUploading(true)
    setUploadProgress(0)
    setUploadError('')
    setUploadNotice('')
    try {
      const created = await uploadCustomerDocument({
        bookingId,
        documentType,
        file,
      }, setUploadProgress)
      setDocuments((current) => [created, ...current])
      setFile(null)
      setFileInputKey((current) => current + 1)
      setUploadProgress(100)
      setUploadNotice(`${created.original_filename} was uploaded and is awaiting review.`)
    } catch (requestError) {
      setUploadError(requestError.message || 'The document could not be uploaded.')
    } finally {
      setUploading(false)
    }
  }

  async function previewDocument(document) {
    setFileActionId(document.id)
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
      setFileActionId(null)
    }
  }

  function closePreview() {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current)
      previewUrlRef.current = null
    }
    setPreview(null)
  }

  async function downloadDocument(document) {
    setFileActionId(document.id)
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
      setFileActionId(null)
    }
  }

  async function removeDocument(document) {
    if (!window.confirm(`Delete your uploaded document “${document.original_filename}”?`)) return
    setFileActionId(document.id)
    setActionError('')
    try {
      await deleteCustomerDocument(document.id)
      setDocuments((current) => current.filter((item) => item.id !== document.id))
    } catch (requestError) {
      setActionError(requestError.message || 'The document could not be deleted.')
    } finally {
      setFileActionId(null)
    }
  }

  return (
    <section className="customer-documents-page" aria-labelledby="customer-documents-title">
      <div className="customer-documents-breadcrumb"><span>Portal</span><span>/</span><span>Customer Center</span><span>/</span><strong>Documents</strong><span className="customer-documents-sample-badge">Private booking documents</span></div>
      <header className="customer-documents-header"><div><span className="customer-documents-eyebrow">Rental records</span><h1 id="customer-documents-title">Documents</h1><p>Upload supporting files and access documents linked to your bookings.</p></div><div className="customer-documents-total"><span className="material-symbols-outlined" aria-hidden="true">folder_open</span><div><strong>{documents.length}</strong><small>private documents</small></div></div></header>
      <div className="customer-documents-notice"><span className="material-symbols-outlined" aria-hidden="true">lock</span><p>Your documents are private to your account. Only upload files that are needed for a MECHVO booking. Maximum file size: 10 MB.</p></div>

      <form className="customer-document-upload" onSubmit={submitUpload}>
        <div className="customer-document-upload-heading"><div><span className="customer-documents-eyebrow">Supporting records</span><h2>Upload a document</h2></div><span>PDF, PNG, JPG, WEBP · 10 MB max</span></div>
        {bookings.length ? <div className="customer-document-upload-grid">
          <label>Booking *<select value={bookingId} onChange={(event) => setBookingId(event.target.value)} required disabled={uploading}>{bookings.map((booking) => <option key={booking.id} value={booking.id}>BK-{booking.id} · {booking.equipment_name}</option>)}</select></label>
          <label>Document type *<select value={documentType} onChange={(event) => setDocumentType(event.target.value)} disabled={uploading}>{customerDocumentTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="customer-document-file-field">Choose file *<input key={fileInputKey} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" onChange={chooseFile} disabled={uploading} required /><small>{file ? `${file.name} · ${formatFileSize(file.size)}` : 'Do not upload executable or unrelated files.'}</small></label>
          <button type="submit" className="customer-document-upload-button" disabled={uploading || !bookings.length}>{uploading ? `Uploading ${uploadProgress}%…` : 'Upload document'}</button>
        </div> : <p className="customer-document-upload-help">{loading ? 'Loading your bookings…' : error ? 'Bookings could not be loaded.' : 'You need a booking before you can upload a document.'}</p>}
        {uploading && <progress className="customer-document-progress" max="100" value={uploadProgress} aria-label={`Upload progress ${uploadProgress}%`} />}
        {uploadError && <p className="customer-document-error" role="alert">{uploadError}</p>}
        {uploadNotice && <p className="customer-document-success" role="status">{uploadNotice}</p>}
      </form>

      <div className="customer-documents-toolbar"><div className="customer-document-type-tabs" role="tablist" aria-label="Filter documents by type">{documentFilters.map((filter) => <button key={filter.value} type="button" role="tab" aria-selected={type === filter.value} className={type === filter.value ? 'customer-document-type-tab is-active' : 'customer-document-type-tab'} onClick={() => setType(filter.value)}>{filter.label}<span>{filter.value === 'all' ? counts.all || 0 : counts[filter.value] || 0}</span></button>)}</div><label className="customer-document-search"><span className="material-symbols-outlined" aria-hidden="true">search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search filename, booking, equipment, or status..." aria-label="Search documents" /></label></div>

      {actionError && <p className="customer-document-error" role="alert">{actionError}</p>}
      {pageState === 'loading' && <p className="customer-documents-state" role="status">Loading your documents…</p>}
      {pageState === 'error' && <div className="customer-documents-state customer-documents-state-error" role="alert"><p>{error}</p><button type="button" onClick={retryLoad}>Retry</button></div>}
      {pageState === 'empty' && <div className="customer-documents-empty"><span className="material-symbols-outlined" aria-hidden="true">folder_open</span><h2>No documents yet</h2><p>Documents for your bookings will appear here after upload or Admin issue.</p></div>}
      {pageState === 'ready' && <div className="customer-documents-results" aria-live="polite">{filteredDocuments.length ? filteredDocuments.map((document) => <DocumentCard document={document} onPreview={previewDocument} onDownload={downloadDocument} onDelete={removeDocument} busy={fileActionId === document.id} key={document.id} />) : <div className="customer-documents-empty"><span className="material-symbols-outlined" aria-hidden="true">search_off</span><h2>No documents found</h2><p>Try another document type or search term.</p></div>}</div>}
      <p className="customer-documents-footnote">Files are stored privately by MECHVO. Official documents issued by Admin cannot be deleted from this page.</p>
      <DocumentPreview document={preview?.document} fileUrl={preview?.url} contentType={preview?.contentType || ''} onClose={closePreview} />
    </section>
  )
}
