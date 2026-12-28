import { useEffect, useMemo, useRef, useState } from 'react'
import { listBookings } from '../../api/bookings.js'
import {
  fetchDocumentFile,
  listAdminDocuments,
  updateAdminDocument,
  uploadAdminDocument,
} from '../../api/documents.js'
import DocumentPreview from '../documents/DocumentPreview.jsx'
import {
  adminDocumentTypes,
  documentFilters,
  documentTypeLabel,
  filterDocuments,
  formatDocumentDate,
  getDocumentPageState,
  validateDocumentUpload,
} from '../documents/documentUtils.js'
import './AdminDocuments.css'

const formatFileSize = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`

function statusesFor(document) {
  return document.is_official
    ? ['issued', 'archived']
    : ['uploaded', 'under_review', 'approved', 'rejected', 'archived']
}

export default function AdminDocuments() {
  const [documents, setDocuments] = useState([])
  const [bookings, setBookings] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [type, setType] = useState('all')
  const [search, setSearch] = useState('')
  const [bookingId, setBookingId] = useState('')
  const [documentType, setDocumentType] = useState('agreement')
  const [file, setFile] = useState(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [uploadError, setUploadError] = useState('')
  const [uploadNotice, setUploadNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [fileActionId, setFileActionId] = useState(null)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [drafts, setDrafts] = useState({})
  const [preview, setPreview] = useState(null)
  const [previewLoadingId, setPreviewLoadingId] = useState(null)
  const [previewError, setPreviewError] = useState('')
  const previewUrlRef = useRef(null)

  useEffect(() => {
    let active = true
    Promise.all([listAdminDocuments(), listBookings()])
      .then(([documentRecords, bookingRecords]) => {
        if (!active) return
        setDocuments(documentRecords)
        setBookings(bookingRecords)
        setBookingId((current) => current || String(bookingRecords[0]?.id || ''))
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Documents could not be loaded.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [loadAttempt])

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

  useEffect(() => () => {
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current)
  }, [])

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
      setUploadError('Choose a booking for this official document.')
      return
    }

    setUploading(true)
    setUploadProgress(0)
    setUploadError('')
    setUploadNotice('')
    try {
      const created = await uploadAdminDocument({
        bookingId,
        documentType,
        file,
      }, setUploadProgress)
      setDocuments((current) => [created, ...current])
      setFile(null)
      setFileInputKey((current) => current + 1)
      setUploadProgress(100)
      setUploadNotice(`${created.original_filename} was issued and linked to BK-${created.booking_id}.`)
    } catch (requestError) {
      setUploadError(requestError.message || 'The official document could not be uploaded.')
    } finally {
      setUploading(false)
    }
  }

  function draftFor(document) {
    return drafts[document.id] || {
      document_type: document.document_type,
      document_status: document.document_status,
    }
  }

  function updateDraft(document, field, value) {
    setDrafts((current) => ({
      ...current,
      [document.id]: { ...draftFor(document), [field]: value },
    }))
    setActionError('')
  }

  async function saveMetadata(event, document) {
    event.preventDefault()
    const draft = draftFor(document)
    if (
      draft.document_type === document.document_type
      && draft.document_status === document.document_status
    ) return

    setFileActionId(document.id)
    setActionError('')
    setNotice('')
    try {
      const updated = await updateAdminDocument(document.id, draft)
      setDocuments((current) => current.map((item) => item.id === updated.id ? updated : item))
      setDrafts((current) => {
        const next = { ...current }
        delete next[document.id]
        return next
      })
      setNotice(`${updated.original_filename} metadata was updated.`)
    } catch (requestError) {
      setActionError(requestError.message || 'The document update could not be saved.')
    } finally {
      setFileActionId(null)
    }
  }

  async function previewDocument(document) {
    setPreviewLoadingId(document.id)
    setPreviewError('')
    closePreview()
    try {
      const result = await fetchDocumentFile(document.id, {
        audience: 'admin',
        disposition: 'preview',
      })
      const url = URL.createObjectURL(result.blob)
      previewUrlRef.current = url
      setPreview({ document, url, contentType: result.contentType })
    } catch (requestError) {
      setPreviewError(requestError.message || 'The document preview could not be loaded.')
    } finally {
      setPreviewLoadingId(null)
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
      const result = await fetchDocumentFile(document.id, {
        audience: 'admin',
        disposition: 'download',
      })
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

  return (
    <main className="admin-documents-page">
      <header className="admin-documents-heading"><div><p className="admin-documents-eyebrow">CUSTOMER FILES / DOCUMENT CONTROL</p><h1>Documents</h1><p>Review customer uploads and issue official booking documents.</p></div><span className="admin-documents-count">{documents.length} documents</span></header>
      {notice && <p className="admin-document-success" role="status">{notice}</p>}

      <form className="admin-document-upload" onSubmit={submitUpload}>
        <div className="admin-document-upload-heading"><div><span className="admin-documents-eyebrow">Official record</span><h2>Issue a document</h2></div><span>Private · 10 MB maximum</span></div>
        {bookings.length ? <div className="admin-document-upload-grid">
          <label>Booking *<select value={bookingId} onChange={(event) => setBookingId(event.target.value)} required disabled={uploading}>{bookings.map((booking) => <option key={booking.id} value={booking.id}>BK-{booking.id} · {booking.customer_name} · {booking.equipment_name}</option>)}</select></label>
          <label>Document type *<select value={documentType} onChange={(event) => setDocumentType(event.target.value)} disabled={uploading}>{adminDocumentTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          <label className="admin-document-file-field">Choose file *<input key={fileInputKey} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" onChange={chooseFile} disabled={uploading} required /><small>{file ? `${file.name} · ${formatFileSize(file.size)}` : 'PDF, PNG, JPG, WEBP'}</small></label>
          <button type="submit" disabled={uploading || !bookings.length}>{uploading ? `Uploading ${uploadProgress}%…` : 'Upload and issue'}</button>
        </div> : <p className="admin-document-upload-help">{loading ? 'Loading bookings…' : error ? 'Bookings could not be loaded.' : 'No bookings are available for document issue.'}</p>}
        {uploading && <progress max="100" value={uploadProgress} aria-label={`Upload progress ${uploadProgress}%`} />}
        {uploadError && <p className="admin-document-error" role="alert">{uploadError}</p>}
        {uploadNotice && <p className="admin-document-success" role="status">{uploadNotice}</p>}
      </form>

      <section className="admin-document-list-panel" aria-labelledby="admin-documents-list-title">
        <header><div><span className="admin-documents-eyebrow">PRIVATE STORAGE</span><h2 id="admin-documents-list-title">Customer documents</h2></div><label className="admin-document-search"><span className="material-symbols-outlined" aria-hidden="true">search</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search customer, booking, filename, or status" aria-label="Search documents" /></label></header>
        <div className="admin-document-toolbar"><div className="admin-document-tabs" role="tablist" aria-label="Filter documents by type">{documentFilters.map((filter) => <button key={filter.value} type="button" role="tab" aria-selected={type === filter.value} className={type === filter.value ? 'is-active' : ''} onClick={() => setType(filter.value)}>{filter.label}<span>{counts[filter.value] || 0}</span></button>)}</div><span>{loading ? 'Loading…' : `${filteredDocuments.length} shown`}</span></div>
        {actionError && <p className="admin-document-error" role="alert">{actionError}</p>}
        {previewError && <p className="admin-document-error" role="alert">{previewError}</p>}
        {pageState === 'loading' && <p className="admin-document-state" role="status">Loading documents…</p>}
        {pageState === 'error' && <div className="admin-document-state admin-document-state-error" role="alert"><p>{error}</p><button type="button" onClick={retryLoad}>Retry</button></div>}
        {pageState === 'empty' && <p className="admin-document-state">No customer documents have been uploaded or issued.</p>}
        {pageState === 'ready' && <div className="admin-document-cards">{filteredDocuments.length ? filteredDocuments.map((document) => {
          const draft = draftFor(document)
          const changed = draft.document_type !== document.document_type || draft.document_status !== document.document_status
          return <article className="admin-document-card" key={document.id}>
            <header><div><span className="admin-document-type">{documentTypeLabel(document.document_type)} · BK-{document.booking_id}</span><h3>{document.original_filename}</h3><small>{document.customer_name} · {document.equipment_name}</small></div><span className={`admin-document-status document-status-${document.document_status}`}>{document.document_status.replaceAll('_', ' ')}</span></header>
            <div className="admin-document-facts"><span>Uploaded {formatDocumentDate(document.created_at)}</span><span>{formatFileSize(document.file_size)}</span><span>{document.is_official ? `Issued ${formatDocumentDate(document.issued_at)}` : `Uploaded by ${document.uploader_name}`}</span></div>
            <div className="admin-document-file-actions"><button type="button" disabled={previewLoadingId === document.id} onClick={() => previewDocument(document)}>{previewLoadingId === document.id ? 'Loading preview…' : 'Preview'}</button><button type="button" disabled={fileActionId === document.id} onClick={() => downloadDocument(document)}>Download</button></div>
            <form className="admin-document-edit" onSubmit={(event) => saveMetadata(event, document)}>
              <label>Type<select value={draft.document_type} onChange={(event) => updateDraft(document, 'document_type', event.target.value)}>{adminDocumentTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
              <label>Status<select value={draft.document_status} onChange={(event) => updateDraft(document, 'document_status', event.target.value)}>{statusesFor(document).map((item) => <option key={item} value={item}>{item.replaceAll('_', ' ')}</option>)}</select></label>
              <button type="submit" disabled={!changed || fileActionId === document.id}>{fileActionId === document.id ? 'Saving…' : 'Save changes'}</button>
            </form>
          </article>
        }) : <p className="admin-document-state">No documents match these filters.</p>}</div>}
      </section>
      <p className="admin-documents-footnote">File contents are stored outside the public frontend directory. Only authenticated, authorized document routes serve them.</p>
      <DocumentPreview document={preview?.document} fileUrl={preview?.url} contentType={preview?.contentType || ''} onClose={closePreview} />
    </main>
  )
}
