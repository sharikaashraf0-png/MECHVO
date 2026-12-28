export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024

export const customerDocumentTypes = [
  { value: 'identity', label: 'Identity document' },
  { value: 'insurance', label: 'Insurance' },
  { value: 'permit', label: 'Permit' },
  { value: 'other', label: 'Other supporting document' },
]

export const adminDocumentTypes = [
  { value: 'agreement', label: 'Rental agreement' },
  { value: 'booking_confirmation', label: 'Booking confirmation' },
  { value: 'quotation', label: 'Quotation' },
  { value: 'invoice', label: 'Invoice' },
  { value: 'delivery', label: 'Delivery document' },
  { value: 'return', label: 'Return document' },
  ...customerDocumentTypes,
]

export const documentFilters = [
  { value: 'all', label: 'All documents' },
  ...adminDocumentTypes,
]

const allowedTypesByExtension = {
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
}

export function getDocumentPageState({ loading, error, documents }) {
  if (loading) return 'loading'
  if (error) return 'error'
  if (documents.length === 0) return 'empty'
  return 'ready'
}

export function validateDocumentUpload(file) {
  if (!file) return 'Choose a document file.'
  const filename = file.name?.trim() || ''
  const hasControlCharacters = Array.from(filename).some((character) => {
    const code = character.charCodeAt(0)
    return code < 32 || code === 127
  })
  if (
    !filename
    || filename.length > 255
    || filename === '.'
    || filename === '..'
    || /[\\/:<>:"|?*]/.test(filename)
    || hasControlCharacters
  ) {
    return 'Use a safe filename of at most 255 characters without path separators or control characters.'
  }
  if (file.size <= 0) return 'The selected file is empty.'
  if (file.size > MAX_DOCUMENT_SIZE_BYTES) return 'Documents must be 10 MB or smaller.'

  const extension = filename.slice(filename.lastIndexOf('.')).toLowerCase()
  const expectedContentType = allowedTypesByExtension[extension]
  if (!expectedContentType) return 'Allowed document files are PDF, PNG, JPG, JPEG, and WEBP.'
  if (file.type !== expectedContentType) {
    return `The file content type must be ${expectedContentType} for this extension.`
  }
  return ''
}

export function canDeleteDocument(document, audience) {
  return audience === 'customer' && document.can_delete === true
}

export function documentTypeLabel(type) {
  return [...adminDocumentTypes].find((item) => item.value === type)?.label || 'Document'
}

export function formatDocumentDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? '—'
    : new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' }).format(date)
}

export function filterDocuments(documents, { type = 'all', search = '' } = {}) {
  const query = search.trim().toLowerCase()
  return documents.filter((document) => {
    const matchesType = type === 'all' || document.document_type === type
    const matchesSearch = !query || [
      document.original_filename,
      String(document.booking_id),
      `BK-${document.booking_id}`,
      document.customer_name,
      document.equipment_name,
      documentTypeLabel(document.document_type),
      document.document_status,
    ].some((value) => String(value || '').toLowerCase().includes(query))
    return matchesType && matchesSearch
  })
}
