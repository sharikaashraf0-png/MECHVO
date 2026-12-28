import { useEffect, useRef, useState } from 'react'
import {
  deleteEquipmentDocument,
  equipmentDocumentTypes,
  fetchEquipmentDocumentFile,
  listAdminEquipmentDocuments,
  updateEquipmentDocument,
  uploadEquipmentDocument,
} from '../../api/equipmentDocuments.js'
import { validateDocumentUpload } from '../documents/documentUtils.js'
import './AdminEquipmentDocuments.css'

const privateOnlyTypes = new Set(['purchase_invoice', 'ownership_document'])
const sizeLabel = (bytes) => `${Math.max(1, Math.round(bytes / 1024))} KB`

export default function AdminEquipmentDocuments({ equipmentId }) {
  const [documents, setDocuments] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [file, setFile] = useState(null)
  const [documentType, setDocumentType] = useState('insurance_certificate')
  const [visibility, setVisibility] = useState('private')
  const [isDemo, setIsDemo] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [progress, setProgress] = useState(0)
  const [actionId, setActionId] = useState(null)
  const [preview, setPreview] = useState(null)
  const previewUrl = useRef(null)
  const fileInput = useRef(null)

  useEffect(() => {
    let active = true
    listAdminEquipmentDocuments(equipmentId)
      .then((items) => { if (active) setDocuments(items) })
      .catch((requestError) => { if (active) setError(requestError.message || 'Equipment documents could not be loaded.') })
      .finally(() => { if (active) setLoading(false) })
    return () => {
      active = false
      if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    }
  }, [equipmentId])

  function closePreview() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    setPreview(null)
  }

  async function upload() {
    const validation = validateDocumentUpload(file)
    if (validation) { setError(validation); return }
    setUploading(true)
    setProgress(0)
    setError('')
    try {
      const created = await uploadEquipmentDocument(equipmentId, {
        documentType: documentType,
        customerVisibility: visibility,
        file,
        isDemo,
      }, setProgress)
      setDocuments((current) => [created, ...current])
      setFile(null)
      if (fileInput.current) fileInput.current.value = ''
      setIsDemo(false)
    } catch (requestError) {
      setError(requestError.message || 'Equipment document could not be uploaded.')
    } finally {
      setUploading(false)
    }
  }

  async function changeVisibility(document, customerVisibility) {
    setActionId(document.id)
    setError('')
    try {
      const updated = await updateEquipmentDocument(document.id, { customer_visibility: customerVisibility })
      setDocuments((current) => current.map((item) => item.id === updated.id ? updated : item))
    } catch (requestError) {
      setError(requestError.message || 'Document visibility could not be updated.')
    } finally {
      setActionId(null)
    }
  }

  async function remove(document) {
    if (!window.confirm(`Delete ${document.original_filename}?`)) return
    setActionId(document.id)
    setError('')
    try {
      await deleteEquipmentDocument(document.id)
      setDocuments((current) => current.filter((item) => item.id !== document.id))
    } catch (requestError) {
      setError(requestError.message || 'Document could not be deleted.')
    } finally {
      setActionId(null)
    }
  }

  async function openFile(document, disposition) {
    setActionId(document.id)
    setError('')
    try {
      const result = await fetchEquipmentDocumentFile(document.id, { audience: 'admin', disposition })
      const url = URL.createObjectURL(result.blob)
      if (disposition === 'preview') {
        closePreview()
        previewUrl.current = url
        setPreview({ document, url, contentType: result.contentType })
      } else {
        const link = window.document.createElement('a')
        link.href = url
        link.download = document.original_filename
        window.document.body.appendChild(link)
        link.click()
        link.remove()
        window.setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (requestError) {
      setError(requestError.message || 'Document file could not be opened.')
    } finally {
      setActionId(null)
    }
  }

  return <section className="admin-equipment-documents" aria-labelledby="equipment-documents-title">
    <header><div><h3 id="equipment-documents-title">Equipment Documents</h3><p>Private by default. Only approved documents appear to customers.</p></div><span>{documents.length}</span></header>
    <div className="equipment-document-upload-form">
      <label>Document type<select value={documentType} onChange={(event) => { const value = event.target.value; setDocumentType(value); if (privateOnlyTypes.has(value)) setVisibility('private') }} disabled={uploading}>{equipmentDocumentTypes.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label>Customer visibility<select value={visibility} onChange={(event) => setVisibility(event.target.value)} disabled={uploading}><option value="private">Private</option><option value="customer_approved" disabled={privateOnlyTypes.has(documentType)}>Approved for Customers</option></select></label>
      <label className="equipment-document-file">Choose document<input ref={fileInput} type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp" onChange={(event) => { setFile(event.target.files?.[0] || null); setError('') }} disabled={uploading} /><small>{file ? `${file.name} · ${sizeLabel(file.size)}` : 'PDF, PNG, JPG, WEBP · 10 MB max'}</small></label>
      <label className="equipment-document-demo"><input type="checkbox" checked={isDemo} onChange={(event) => setIsDemo(event.target.checked)} disabled={uploading} /> Mark as demonstration data</label>
      <button type="button" onClick={upload} disabled={uploading}>{uploading ? `Uploading ${progress}%…` : 'Upload document'}</button>
    </div>
    {uploading && <progress max="100" value={progress} aria-label={`Upload progress ${progress}%`} />}
    {error && <p className="equipment-document-error" role="alert">{error}</p>}
    {loading ? <p role="status">Loading equipment documents…</p> : documents.length === 0 ? <p className="equipment-document-empty">No documents have been uploaded for this unit.</p> : <ul className="equipment-document-list">{documents.map((document) => (
      <li key={document.id}>
        <div className="equipment-document-info"><strong>{document.original_filename}</strong><span>{equipmentDocumentTypes.find((item) => item.value === document.document_type)?.label || document.document_type}{document.is_demo && <b>DEMO DATA</b>}</span></div>
        <label className="equipment-document-visibility">Visibility<select value={document.customer_visibility} disabled={actionId === document.id || privateOnlyTypes.has(document.document_type)} onChange={(event) => changeVisibility(document, event.target.value)}><option value="private">Private</option><option value="customer_approved">Approved for Customers</option></select></label>
        <div className="equipment-document-actions"><button type="button" disabled={actionId === document.id} onClick={() => openFile(document, 'preview')}>View</button><button type="button" disabled={actionId === document.id} onClick={() => openFile(document, 'download')}>Download</button><button type="button" className="is-delete" disabled={actionId === document.id} onClick={() => remove(document)}>Delete</button></div>
      </li>
    ))}</ul>}
    {preview && <div className="equipment-document-preview-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) closePreview() }}><section role="dialog" aria-modal="true" aria-label={`Preview ${preview.document.original_filename}`}><header><strong>{preview.document.original_filename}</strong><button type="button" onClick={closePreview} aria-label="Close preview">×</button></header>{preview.contentType.startsWith('image/') ? <img src={preview.url} alt={preview.document.original_filename} /> : <iframe src={preview.url} title={`Preview ${preview.document.original_filename}`} sandbox />}</section></div>}
  </section>
}
