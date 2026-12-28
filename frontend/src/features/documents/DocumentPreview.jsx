import './DocumentPreview.css'

export default function DocumentPreview({ document, fileUrl, contentType, onClose }) {
  if (!document) return null

  const isImage = contentType.startsWith('image/')

  return (
    <div className="document-preview-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="document-preview-dialog" role="dialog" aria-modal="true" aria-labelledby="document-preview-title">
        <header><div><span>{document.document_type.replaceAll('_', ' ')}</span><h2 id="document-preview-title">{document.original_filename}</h2><small>Booking BK-{document.booking_id} · {document.equipment_name}</small></div><button type="button" onClick={onClose} aria-label="Close document preview">×</button></header>
        <div className="document-preview-content">
          {isImage
            ? <img src={fileUrl} alt={document.original_filename} />
            : <iframe src={fileUrl} title={`Preview of ${document.original_filename}`} sandbox />}
        </div>
        <footer><span>Private document preview</span><a href={fileUrl} download={document.original_filename}>Download file</a></footer>
      </section>
    </div>
  )
}
