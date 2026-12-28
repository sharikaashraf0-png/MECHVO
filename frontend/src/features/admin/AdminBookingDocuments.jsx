import { useEffect, useRef, useState } from 'react'
import {
  deleteAdminDocument,
  fetchDocumentFile,
  listAdminBookingDocuments,
  listAdminRentalRequestDocuments,
} from '../../api/documents.js'
import DocumentPreview from '../documents/DocumentPreview.jsx'
import {
  adminDocumentTypes,
  documentTypeLabel,
  formatDocumentDate,
  validateDocumentUpload,
} from '../documents/documentUtils.js'
import {
  isCurrentBookingDocumentListRequest,
  removeBookingDocument,
  uploadAndAppendBookingDocument,
} from './adminBookingDocumentsUtils.js'
import './AdminBookingDocuments.css'

const formatFileSize = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`

export default function AdminBookingDocuments({
  bookingId,
  rentalRequestId,
  readOnly = false,
}) {
  const recordLabel = rentalRequestId != null
    ? `rental request RR-${rentalRequestId}`
    : `booking BK-${bookingId}`
  const [documentState, setDocumentState] = useState({ key: null, documents: [], error: '' })
  const [loadAttempt, setLoadAttempt] = useState(0)
  const [actionError, setActionError] = useState('')
  const [notice, setNotice] = useState('')
  const [documentType, setDocumentType] = useState('agreement')
  const [file, setFile] = useState(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [actionId, setActionId] = useState(null)
  const [preview, setPreview] = useState(null)
  const previewUrl = useRef(null)
  const documentListRequestId = useRef(0)
  const loadKey = `${bookingId ?? ''}:${rentalRequestId ?? ''}:${loadAttempt}`
  const loading = documentState.key !== loadKey
  const documents = loading ? [] : documentState.documents
  const error = loading ? '' : documentState.error

  useEffect(() => {
    let active = true
    const requestId = ++documentListRequestId.current
    const requestKey = `${bookingId ?? ''}:${rentalRequestId ?? ''}:${loadAttempt}`
    const request = rentalRequestId != null
      ? listAdminRentalRequestDocuments(rentalRequestId)
      : listAdminBookingDocuments(bookingId)
    request
      .then((records) => {
        if (active && isCurrentBookingDocumentListRequest(requestId, documentListRequestId.current)) {
          setDocumentState({ key: requestKey, documents: records, error: '' })
        }
      })
      .catch((requestError) => {
        if (active && isCurrentBookingDocumentListRequest(requestId, documentListRequestId.current)) {
          setDocumentState({
            key: requestKey,
            documents: [],
            error: requestError.message || 'Booking documents could not be loaded.',
          })
        }
      })
    return () => { active = false }
  }, [bookingId, rentalRequestId, loadAttempt])

  useEffect(() => () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
  }, [])

  function chooseFile(event) {
    setFile(event.target.files?.[0] || null)
    setActionError('')
    setNotice('')
  }

  function setDocuments(update) {
    setDocumentState((current) => ({
      key: loadKey,
      documents: update(current.key === loadKey ? current.documents : []),
      error: '',
    }))
  }

  async function submitUpload(event) {
    event.preventDefault()
    const validationError = validateDocumentUpload(file)
    if (validationError) {
      setActionError(validationError)
      return
    }
    setUploading(true)
    setUploadProgress(0)
    setActionError('')
    setNotice('')
    try {
      const created = await uploadAndAppendBookingDocument({
        bookingId,
        rentalRequestId,
        documentType,
        file,
        onProgress: setUploadProgress,
        requestIdRef: documentListRequestId,
        setDocuments,
      })
      setFile(null)
      setFileInputKey((current) => current + 1)
      setUploadProgress(100)
      setNotice(`${created.original_filename} was uploaded to ${recordLabel}.`)
    } catch (requestError) {
      setActionError(requestError.message || 'The document could not be uploaded.')
    } finally {
      setUploading(false)
    }
  }

  function closePreview() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    setPreview(null)
  }

  async function previewDocument(document) {
    setActionId(document.id)
    setActionError('')
    closePreview()
    try {
      const result = await fetchDocumentFile(document.id, { audience: 'admin', disposition: 'preview' })
      const url = URL.createObjectURL(result.blob)
      previewUrl.current = url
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
      const result = await fetchDocumentFile(document.id, { audience: 'admin', disposition: 'download' })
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

  async function removeDocument(document) {
    if (!window.confirm(`Delete ${document.original_filename} from ${recordLabel}?`)) return
    setActionId(document.id)
    setActionError('')
    setNotice('')
    try {
      await deleteAdminDocument(document.id)
      setDocuments((current) => removeBookingDocument(current, document.id))
      if (preview?.document.id === document.id) closePreview()
      setNotice(`${document.original_filename} was deleted from ${recordLabel}.`)
    } catch (requestError) {
      setActionError(requestError.message || 'The document could not be deleted.')
    } finally {
      setActionId(null)
    }
  }

  return (
    <section className="admin-booking-documents" aria-labelledby="admin-booking-documents-title">
      <header><div><p>{rentalRequestId != null ? 'PRIVATE RENTAL REQUEST FILES' : 'PRIVATE BOOKING FILES'}</p><h3 id="admin-booking-documents-title">Documents</h3><span>Customer: {documents[0]?.customer_name || 'Request customer'} · {rentalRequestId != null ? `RR-${rentalRequestId}` : `BK-${bookingId}`}</span></div><span className="admin-booking-documents-count">{documents.length}</span></header>
      {!readOnly && <form className="admin-booking-document-upload" onSubmit={submitUpload}>
        <label>Document type<select value={documentType} onChange={(event) => setDocumentType(event.target.value)} disabled={uploading}>{adminDocumentTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
        <label className="admin-booking-document-file">Choose file<input key={fileInputKey} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" onChange={chooseFile} disabled={uploading} required /><small>{file ? `${file.name} · ${formatFileSize(file.size)}` : 'PDF, PNG, JPG, WEBP · 10 MB max'}</small></label>
        <button type="submit" disabled={uploading}>{uploading ? `Uploading ${uploadProgress}%…` : 'Upload document'}</button>
      </form>}
      {uploading && <progress className="admin-booking-document-progress" max="100" value={uploadProgress} aria-label={`Upload progress ${uploadProgress}%`} />}
      {error && <div className="admin-booking-document-state" role="alert"><p>{error}</p><button type="button" onClick={() => setLoadAttempt((current) => current + 1)}>Retry</button></div>}
      {actionError && <p className="admin-booking-document-error" role="alert">{actionError}</p>}
      {notice && <p className="admin-booking-document-success" role="status">{notice}</p>}
      {loading ? <p className="admin-booking-document-empty" role="status">Loading documents…</p> : documents.length === 0 ? <p className="admin-booking-document-empty">No documents are linked to this {rentalRequestId != null ? 'rental request' : 'booking'}.</p> : <ul className="admin-booking-document-list">{documents.map((document) => <li key={document.id}>
        <div className="admin-booking-document-meta"><strong>{document.original_filename}</strong><span>{documentTypeLabel(document.document_type)} · {document.document_status.replaceAll('_', ' ')}</span><small>{document.customer_name} · {document.equipment_name} · {formatDocumentDate(document.created_at)}</small></div>
        <div className="admin-booking-document-actions"><button type="button" disabled={actionId === document.id} onClick={() => previewDocument(document)}>View</button><button type="button" disabled={actionId === document.id} onClick={() => downloadDocument(document)}>Download</button>{!readOnly && <button type="button" className="is-delete" disabled={actionId === document.id} onClick={() => removeDocument(document)}>Delete</button>}</div>
      </li>)}</ul>}
      <DocumentPreview document={preview?.document} fileUrl={preview?.url} contentType={preview?.contentType || ''} onClose={closePreview} />
    </section>
  )
}
