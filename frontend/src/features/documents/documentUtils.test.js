import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canDeleteDocument,
  filterDocuments,
  getDocumentPageState,
  validateDocumentUpload,
} from './documentUtils.js'

const documents = [
  {
    id: 1,
    booking_id: 14,
    customer_name: 'Fictional Customer A',
    equipment_name: 'Sample Crane',
    document_type: 'insurance',
    document_status: 'uploaded',
    original_filename: 'insurance.pdf',
    can_delete: true,
  },
  {
    id: 2,
    booking_id: 29,
    customer_name: 'Fictional Customer B',
    equipment_name: 'Sample Loader',
    document_type: 'agreement',
    document_status: 'issued',
    original_filename: 'agreement.pdf',
    can_delete: false,
  },
]

test('represents loading, error, empty, and ready document page states', () => {
  assert.equal(getDocumentPageState({ loading: true, error: '', documents: [] }), 'loading')
  assert.equal(getDocumentPageState({ loading: false, error: 'API error', documents: [] }), 'error')
  assert.equal(getDocumentPageState({ loading: false, error: '', documents: [] }), 'empty')
  assert.equal(getDocumentPageState({ loading: false, error: '', documents }), 'ready')
})

test('validates upload filename, size, extension, and MIME type', () => {
  assert.equal(validateDocumentUpload({ name: 'permit.pdf', type: 'application/pdf', size: 12 }), '')
  assert.match(validateDocumentUpload({ name: '..\\private.pdf', type: 'application/pdf', size: 12 }), /safe filename/)
  assert.match(validateDocumentUpload({ name: 'bad\u0000name.pdf', type: 'application/pdf', size: 12 }), /safe filename/)
  assert.match(validateDocumentUpload({ name: 'script.exe', type: 'application/octet-stream', size: 12 }), /Allowed document files/)
  assert.match(validateDocumentUpload({ name: 'permit.pdf', type: 'text/plain', size: 12 }), /content type/)
  assert.match(validateDocumentUpload({ name: 'large.pdf', type: 'application/pdf', size: 10 * 1024 * 1024 + 1 }), /10 MB/)
})

test('filters documents for either portal and exposes deletion only when the API permits it', () => {
  assert.deepEqual(filterDocuments(documents, { type: 'all', search: 'BK-29' }).map((item) => item.id), [2])
  assert.deepEqual(filterDocuments(documents, { type: 'agreement' }).map((item) => item.id), [2])
  assert.equal(canDeleteDocument(documents[0], 'customer'), true)
  assert.equal(canDeleteDocument(documents[1], 'customer'), false)
  assert.equal(canDeleteDocument(documents[0], 'admin'), false)
})
